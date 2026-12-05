
import os
import re
from difflib import SequenceMatcher
from typing import Optional

import joblib
from fastapi import FastAPI
from pydantic import BaseModel, Field


app = FastAPI(title="Order Management ML Service")

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MODELS_DIR = os.path.join(BASE_DIR, "models")

FIELDS = [
    "description",
    "size",
    "density",
    "quantity",
    "unit",
    "category",
]

PRIMARY_CONTEXT_FIELDS = [
    "description",
    "size",
    "density",
]

CONTEXT_WEIGHTS = {
    "description": 0.50,
    "size": 0.35,
    "density": 0.15,
}

MODEL_CONFIDENCE_THRESHOLD = 0.65
CORRECTION_MATCH_THRESHOLD = 0.78
HISTORY_MATCH_THRESHOLD = 0.80

UNKNOWN_VALUES = {
    "",
    "unclear",
    "unknown",
    "n/a",
    "na",
    "none",
    "null",
    "-",
}


class RowInput(BaseModel):
    description: str = ""
    size: str = ""
    density: str = ""
    quantity: Optional[float] = 1
    unit: str = ""
    category: str = ""


class CorrectRequest(BaseModel):
    vendorId: str = ""
    rows: list[RowInput] = Field(default_factory=list)
    corrections: list[dict] = Field(default_factory=list)
    recentOrders: list[dict] = Field(default_factory=list)


def load_models():
    models = {}

    for field in FIELDS:
        model_path = os.path.join(
            MODELS_DIR,
            f"{field}_model.joblib"
        )

        if os.path.exists(model_path):
            try:
                models[field] = joblib.load(model_path)
                print(f"Loaded model: {field}")
            except Exception as error:
                print(f"Could not load {field} model: {error}")

    return models


MODELS = load_models()


def is_informative(value):
    if value is None:
        return False

    return str(value).strip().lower() not in UNKNOWN_VALUES


def norm(value):
    return re.sub(
        r"[^a-z0-9]+",
        " ",
        str(value or "").lower()
    ).strip()


def norm_compact(value):
    return re.sub(
        r"[^a-z0-9]+",
        "",
        str(value or "").lower()
    )


def values_equal(a, b):
    return norm_compact(a) == norm_compact(b)


def values_equal_for_field(field, a, b):
    """
    Compare values according to the field.

    Descriptions are display names, so capitalization,
    spaces and punctuation matter.

    Other fields retain the existing normalized comparison.
    """

    if field == "description":
        return str(a or "").strip() == str(b or "").strip()

    return values_equal(a, b)


def similarity(a, b):
    if not is_informative(a) or not is_informative(b):
        return 0.0

    na = norm(a)
    nb = norm(b)

    if na == nb:
        return 1.0

    ca = norm_compact(a)
    cb = norm_compact(b)

    if ca and ca == cb:
        return 1.0

    sequence_score = SequenceMatcher(
        None,
        na,
        nb
    ).ratio()

    tokens_a = set(na.split())
    tokens_b = set(nb.split())

    jaccard_score = (
        len(tokens_a & tokens_b)
        / max(len(tokens_a | tokens_b), 1)
    )

    return 0.65 * sequence_score + 0.35 * jaccard_score


def current_values(row):
    return {
        "description": row.description,
        "size": row.size,
        "density": row.density,
        "quantity": row.quantity,
        "unit": row.unit,
        "category": row.category,
    }


def calculate_context_score(
    current,
    candidate,
    excluded_field=None,
    same_vendor=False
):
    """
    Compare products using identifying fields.

    Normally requires two independent fields.
    Allows one exact size match when other fields
    are unavailable or excluded.
    """

    raw = candidate.get("raw") or {}

    scores = []
    weights = []
    matched_fields = []

    for field in PRIMARY_CONTEXT_FIELDS:

        if field == excluded_field:
            continue

        current_value = current.get(field)
        candidate_value = raw.get(field)

        if not is_informative(current_value):
            continue

        if not is_informative(candidate_value):
            continue

        score = similarity(
            current_value,
            candidate_value
        )

        scores.append(score)
        weights.append(CONTEXT_WEIGHTS[field])
        matched_fields.append(field)

    if not scores:
        return 0.0

    # Allow an exact size match when other identifying
    # fields are unavailable or unreliable.
    if len(scores) == 1:
        if matched_fields[0] == "size" and scores[0] == 1.0:
            weighted_score = 1.0
        else:
            return 0.0
    else:
        weighted_score = sum(
            score * weight
            for score, weight in zip(scores, weights)
        ) / sum(weights)

    if same_vendor:
        weighted_score = min(
            1.0,
            weighted_score + 0.02
        )

    return round(weighted_score, 3)


def normalize_prediction(field, value):
    if value is None:
        return None

    if field == "quantity":
        try:
            number = float(value)
            return int(number) if number.is_integer() else number
        except (TypeError, ValueError):
            return None

    result = str(value).strip()

    if not is_informative(result):
        return None

    return result


def predict_model(field, text):
    model = MODELS.get(field)

    if model is None or not text.strip():
        return None, 0.0

    try:
        prediction = model.predict([text])[0]

        probabilities = model.predict_proba([text])[0]

        confidence = float(max(probabilities))

        return prediction, round(confidence, 3)

    except Exception as error:
        print(f"Prediction failed for {field}: {error}")
        return None, 0.0


def build_candidates(req):
    candidates = []

    # Verified corrections.
    for correction in req.corrections:

        raw = correction.get("raw") or {}
        corrected = correction.get("corrected") or {}

        verified_fields = correction.get("verifiedFields") or []

        verified_fields = [
            field for field in verified_fields
            if field in FIELDS
        ]

        if not verified_fields:
            continue

        candidates.append({
            "vendorId": str(
                correction.get("vendorId") or ""
            ).strip().upper(),

            "raw": raw,
            "corrected": corrected,
            "verifiedFields": verified_fields,
            "source": "verified_correction",
        })

    # Historical orders are lookup references only.
    for order in req.recentOrders:

        vendor_id = str(
            order.get("vendorId") or ""
        ).strip().upper()

        for product in order.get("products") or []:

            historical_values = {
                "description": product.get("description", ""),
                "size": product.get("size", ""),
                "density": product.get("density", ""),
                "quantity": product.get("quantity"),
                "unit": product.get("unit", ""),
                "category": product.get("category", ""),
            }

            candidates.append({
                "vendorId": vendor_id,
                "raw": historical_values,
                "corrected": historical_values,
                "verifiedFields": [],
                "source": "history",
            })

    return candidates


def find_verified_suggestions(
    current,
    vendor_id,
    candidates
):
    suggestions = {}
    confidence = {}
    sources = {}

    normalized_vendor = str(
        vendor_id or ""
    ).strip().upper()

    for field in FIELDS:

        matching_candidates = []

        for candidate in candidates:

            if candidate["source"] != "verified_correction":
                continue

            # Only suggest fields explicitly verified by the user.
            if field not in candidate["verifiedFields"]:
                continue

            corrected = candidate.get("corrected") or {}
            raw = candidate.get("raw") or {}

            corrected_value = normalize_prediction(
                field,
                corrected.get(field)
            )

            raw_value = raw.get(field)

            if corrected_value is None:
                continue

            # Description formatting changes must not be ignored.
            if values_equal_for_field(
                field,
                raw_value,
                corrected_value
            ):
                continue

            same_vendor = bool(
                normalized_vendor
                and candidate["vendorId"] == normalized_vendor
            )

            # Evaluate this field independently.
            score = calculate_context_score(
                current,
                candidate,
                excluded_field=field,
                same_vendor=same_vendor
            )

            if score < CORRECTION_MATCH_THRESHOLD:
                continue

            matching_candidates.append({
                "value": corrected_value,
                "score": score,
            })

        if not matching_candidates:
            continue

        matching_candidates.sort(
            key=lambda item: item["score"],
            reverse=True
        )

        best = matching_candidates[0]

        # Avoid suggestions when equally good matches disagree.
        ambiguous = False

        for other in matching_candidates[1:]:

            if (
                other["score"] >= best["score"] - 0.03
                and not values_equal_for_field(
                    field,
                    other["value"],
                    best["value"]
                )
            ):
                ambiguous = True
                break

        if ambiguous:
            continue

        # Do not suggest a value already present in the OCR row.
        if values_equal_for_field(
            field,
            current.get(field),
            best["value"]
        ):
            continue

        suggestions[field] = best["value"]
        confidence[field] = best["score"]
        sources[field] = "verified_correction"

    return suggestions, confidence, sources


def find_historical_suggestions(
    current,
    vendor_id,
    candidates
):
    suggestions = {}
    confidence = {}
    sources = {}

    normalized_vendor = str(
        vendor_id or ""
    ).strip().upper()

    best_candidate = None
    best_score = 0.0

    for candidate in candidates:

        if candidate["source"] != "history":
            continue

        same_vendor = bool(
            normalized_vendor
            and candidate["vendorId"] == normalized_vendor
        )

        score = calculate_context_score(
            current,
            candidate,
            same_vendor=same_vendor
        )

        if score > best_score:
            best_score = score
            best_candidate = candidate

    if (
        best_candidate is None
        or best_score < HISTORY_MATCH_THRESHOLD
    ):
        return suggestions, confidence, sources

    historical = best_candidate.get("corrected") or {}

    # Quantity is never copied from another historical order.
    for field in [
        "description",
        "size",
        "density",
        "unit",
        "category",
    ]:

        value = normalize_prediction(
            field,
            historical.get(field)
        )

        if value is None:
            continue

        if values_equal_for_field(
            field,
            current.get(field),
            value
        ):
            continue

        suggestions[field] = value
        confidence[field] = best_score
        sources[field] = "historical_lookup"

    return suggestions, confidence, sources


def make_prediction(row, vendor_id, candidates):

    current = current_values(row)

    suggestions = {}
    field_confidence = {}
    field_source = {}

    # 1. Find field-specific verified corrections.
    (
        verified_suggestions,
        verified_confidence,
        verified_sources
    ) = find_verified_suggestions(
        current,
        vendor_id,
        candidates
    )

    suggestions.update(verified_suggestions)
    field_confidence.update(verified_confidence)
    field_source.update(verified_sources)

    # 2. Historical lookup fills only fields without verified suggestions.
    (
        history_suggestions,
        history_confidence,
        history_sources
    ) = find_historical_suggestions(
        current,
        vendor_id,
        candidates
    )

    for field, value in history_suggestions.items():

        if field in suggestions:
            continue

        suggestions[field] = value
        field_confidence[field] = history_confidence[field]
        field_source[field] = history_sources[field]

    # 3. Supervised models.
    text = " ".join([
        str(vendor_id or ""),
        str(current["description"] or ""),
        str(current["size"] or ""),
        str(current["density"] or ""),
        str(current["quantity"] or ""),
        str(current["unit"] or ""),
        str(current["category"] or ""),
    ]).strip()

    for field in FIELDS:

        if field in suggestions:
            continue

        predicted_value, model_confidence = predict_model(
            field,
            text
        )

        if (
            predicted_value is None
            or model_confidence < MODEL_CONFIDENCE_THRESHOLD
        ):
            continue

        value = normalize_prediction(
            field,
            predicted_value
        )

        if value is None:
            continue

        if values_equal_for_field(
            field,
            current.get(field),
            value
        ):
            continue

        suggestions[field] = value
        field_confidence[field] = model_confidence
        field_source[field] = "trained_model"

    # Suggestions remain separate from the original OCR values.
    final_values = dict(current)

    for field, value in suggestions.items():
        final_values[field] = value

    sources_used = set(field_source.values())

    if "verified_correction" in sources_used:
        source = "verified_correction"
    elif "historical_lookup" in sources_used:
        source = "history"
    elif "trained_model" in sources_used:
        source = "trained_model"
    else:
        source = "no_match"

    matched = bool(suggestions)

    match_confidence = max(
        field_confidence.values(),
        default=0.0
    )

    return {
        "matched": matched,
        "source": source,
        "confidence": round(match_confidence, 3),

        "description": final_values["description"],
        "size": final_values["size"],
        "density": final_values["density"],
        "quantity": final_values["quantity"],
        "unit": final_values["unit"],
        "category": final_values["category"],

        "suggestions": suggestions,
        "fieldConfidence": field_confidence,
        "fieldSource": field_source,

        "requiresApproval": True,
    }


@app.get("/health")
def health():
    return {
        "status": "ok",
        "loadedModels": list(MODELS.keys()),
    }


@app.post("/correct")
def correct_rows(req: CorrectRequest):

    candidates = build_candidates(req)

    predictions = []

    for row in req.rows:

        predictions.append(
            make_prediction(
                row,
                req.vendorId,
                candidates
            )
        )

    return {
        "predictions": predictions,
        "modelsAvailable": list(MODELS.keys()),

        "verifiedCorrectionReferences": sum(
            1 for candidate in candidates
            if candidate["source"] == "verified_correction"
        ),

        "historicalReferences": sum(
            1 for candidate in candidates
            if candidate["source"] == "history"
        ),

        "confidenceType": "similarity_score_not_probability",
    }
