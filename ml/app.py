import os
import re
from difflib import SequenceMatcher
from typing import Any, Dict, List, Optional

os.environ.setdefault("FLAGS_use_mkldnn", "0")
os.environ.setdefault("PADDLE_PDX_ENABLE_MKLDNN", "False")
os.environ.setdefault("PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK", "True")
os.environ.setdefault("KMP_DUPLICATE_LIB_OK", "TRUE")

import joblib
from fastapi import FastAPI, File, HTTPException, UploadFile
from pydantic import BaseModel, Field

from slip_parser import parse_lines_to_items

try:
    import cv2  # type: ignore
    import numpy as np  # type: ignore

    HAS_CV2 = True
except ImportError:
    cv2 = None
    np = None
    HAS_CV2 = False

try:
    from paddleocr import PaddleOCR  # type: ignore

    HAS_PADDLE = True
except ImportError:
    PaddleOCR = None
    HAS_PADDLE = False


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
    if not os.path.isdir(MODELS_DIR):
        return models

    for field in FIELDS:
        model_path = os.path.join(MODELS_DIR, f"{field}_model.joblib")
        if os.path.exists(model_path):
            try:
                models[field] = joblib.load(model_path)
                print(f"Loaded model: {field}")
            except Exception as error:
                print(f"Could not load {field} model: {error}")

    return models


MODELS = load_models()

_paddle_engine = None


def get_paddle_engine():
    global _paddle_engine
    if not HAS_PADDLE or PaddleOCR is None:
        return None
    if _paddle_engine is None:
        lang = os.getenv("PADDLE_LANG", "en")
        for kwargs in (
            {
                "use_textline_orientation": True,
                "lang": lang,
                "enable_mkldnn": False,
            },
            {"use_textline_orientation": True, "lang": lang},
            {"use_angle_cls": True, "lang": lang, "enable_mkldnn": False},
            {"use_angle_cls": True, "lang": lang},
            {"lang": lang, "enable_mkldnn": False},
            {"lang": lang},
            {},
        ):
            try:
                _paddle_engine = PaddleOCR(**kwargs)
                break
            except (TypeError, ValueError):
                continue
    return _paddle_engine


def preprocess_slip_for_ocr(image_bytes: bytes):
    if not HAS_CV2 or cv2 is None or np is None:
        return image_bytes

    arr = np.frombuffer(image_bytes, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Unable to decode uploaded image bytes.")

    h, w = img.shape[:2]
    if max(h, w) < 1400:
        scale = 1400.0 / max(h, w)
        img = cv2.resize(
            img,
            (int(w * scale), int(h * scale)),
            interpolation=cv2.INTER_CUBIC,
        )

    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    denoised = cv2.bilateralFilter(gray, d=7, sigmaColor=55, sigmaSpace=55)
    clahe = cv2.createCLAHE(clipLimit=2.2, tileGridSize=(8, 8))
    enhanced = clahe.apply(denoised)
    return cv2.cvtColor(enhanced, cv2.COLOR_GRAY2BGR)


def _extract_from_v3_result(res_item, lines: List[str], scores: List[float]):
    data = None
    if isinstance(res_item, dict):
        data = res_item.get("res", res_item)
    elif hasattr(res_item, "json"):
        j = res_item.json
        data = j.get("res", j) if isinstance(j, dict) else None
    elif hasattr(res_item, "__dict__"):
        data = vars(res_item)

    if not isinstance(data, dict):
        return

    rec_texts = data.get("rec_texts") or data.get("texts") or []
    rec_scores = data.get("rec_scores") or data.get("scores") or []

    for idx, txt in enumerate(rec_texts):
        cleaned = str(txt or "").strip()
        if cleaned:
            lines.append(cleaned)
            if idx < len(rec_scores):
                try:
                    scores.append(float(rec_scores[idx]))
                except (TypeError, ValueError):
                    pass


def run_ocr_lines(image_bytes: bytes) -> tuple[List[str], Optional[float], str]:
    engine = get_paddle_engine()
    if engine is None:
        return [], None, "Parser-Only (PaddleOCR not installed)"

    processed = preprocess_slip_for_ocr(image_bytes)
    lines: List[str] = []
    scores: List[float] = []

    if hasattr(engine, "predict"):
        try:
            pred_out = engine.predict(processed)
            for item in pred_out or []:
                _extract_from_v3_result(item, lines, scores)
        except Exception as exc:
            print(f"PaddleOCR predict() fallback to ocr(): {exc}")

    if not lines and hasattr(engine, "ocr"):
        try:
            ocr_out = engine.ocr(processed)
        except TypeError:
            ocr_out = engine.ocr(processed, cls=False)

        for page in ocr_out or []:
            if isinstance(page, list):
                for det in page:
                    if (
                        isinstance(det, (list, tuple))
                        and len(det) >= 2
                        and isinstance(det[1], (list, tuple))
                        and len(det[1]) >= 1
                    ):
                        txt = str(det[1][0] or "").strip()
                        if txt:
                            lines.append(txt)
                            if len(det[1]) >= 2:
                                try:
                                    scores.append(float(det[1][1] or 0.0))
                                except (TypeError, ValueError):
                                    pass
            else:
                _extract_from_v3_result(page, lines, scores)

    avg_conf = round((sum(scores) / len(scores)) * 100.0, 1) if scores else None
    return lines, avg_conf, "PaddleOCR + OpenCV + RapidFuzz"


def is_informative(value):
    if value is None:
        return False
    return str(value).strip().lower() not in UNKNOWN_VALUES


def norm(value):
    return re.sub(r"[^a-z0-9]+", " ", str(value or "").lower()).strip()


def norm_compact(value):
    return re.sub(r"[^a-z0-9]+", "", str(value or "").lower())


def values_equal(a, b):
    return norm_compact(a) == norm_compact(b)


def values_equal_for_field(field, a, b):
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

    sequence_score = SequenceMatcher(None, na, nb).ratio()

    tokens_a = set(na.split())
    tokens_b = set(nb.split())

    jaccard_score = len(tokens_a & tokens_b) / max(len(tokens_a | tokens_b), 1)

    return 0.65 * sequence_score + 0.35 * jaccard_score


def current_values(row: RowInput):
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
    same_vendor=False,
):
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

        score = similarity(current_value, candidate_value)
        scores.append(score)
        weights.append(CONTEXT_WEIGHTS[field])
        matched_fields.append(field)

    if not scores:
        return 0.0

    if len(scores) == 1:
        if matched_fields[0] == "size" and scores[0] == 1.0:
            weighted_score = 1.0
        else:
            return 0.0
    else:
        weighted_score = sum(
            score * weight for score, weight in zip(scores, weights)
        ) / sum(weights)

    if same_vendor:
        weighted_score = min(1.0, weighted_score + 0.02)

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


def build_candidates(req: CorrectRequest):
    candidates = []

    for correction in req.corrections:
        raw = correction.get("raw") or {}
        corrected = correction.get("corrected") or {}
        verified_fields = [
            field
            for field in (correction.get("verifiedFields") or [])
            if field in FIELDS
        ]

        if not verified_fields:
            continue

        candidates.append(
            {
                "vendorId": str(correction.get("vendorId") or "").strip().upper(),
                "raw": raw,
                "corrected": corrected,
                "verifiedFields": verified_fields,
                "source": "verified_correction",
            }
        )

    for order in req.recentOrders:
        vendor_id = str(order.get("vendorId") or "").strip().upper()

        for product in order.get("products") or []:
            historical_values = {
                "description": product.get("description", ""),
                "size": product.get("size", ""),
                "density": product.get("density", ""),
                "quantity": product.get("quantity"),
                "unit": product.get("unit", ""),
                "category": product.get("category", ""),
            }

            candidates.append(
                {
                    "vendorId": vendor_id,
                    "raw": historical_values,
                    "corrected": historical_values,
                    "verifiedFields": [],
                    "source": "history",
                }
            )

    return candidates


def find_verified_suggestions(current, vendor_id, candidates):
    suggestions = {}
    confidence = {}
    sources = {}

    normalized_vendor = str(vendor_id or "").strip().upper()

    for field in FIELDS:
        matching_candidates = []

        for candidate in candidates:
            if candidate["source"] != "verified_correction":
                continue

            if field not in candidate["verifiedFields"]:
                continue

            corrected = candidate.get("corrected") or {}
            raw = candidate.get("raw") or {}

            corrected_value = normalize_prediction(field, corrected.get(field))
            raw_value = raw.get(field)

            if corrected_value is None:
                continue

            if values_equal_for_field(field, raw_value, corrected_value):
                continue

            same_vendor = bool(
                normalized_vendor and candidate["vendorId"] == normalized_vendor
            )

            score = calculate_context_score(
                current,
                candidate,
                excluded_field=field,
                same_vendor=same_vendor,
            )

            if score < CORRECTION_MATCH_THRESHOLD:
                continue

            matching_candidates.append(
                {
                    "value": corrected_value,
                    "score": score,
                }
            )

        if not matching_candidates:
            continue

        matching_candidates.sort(key=lambda item: item["score"], reverse=True)
        best = matching_candidates[0]

        ambiguous = False
        for other in matching_candidates[1:]:
            if other["score"] >= best["score"] - 0.03 and not values_equal_for_field(
                field,
                other["value"],
                best["value"],
            ):
                ambiguous = True
                break

        if ambiguous:
            continue

        if values_equal_for_field(field, current.get(field), best["value"]):
            continue

        suggestions[field] = best["value"]
        confidence[field] = best["score"]
        sources[field] = "verified_correction"

    return suggestions, confidence, sources


def find_historical_suggestions(current, vendor_id, candidates):
    suggestions = {}
    confidence = {}
    sources = {}

    normalized_vendor = str(vendor_id or "").strip().upper()

    best_candidate = None
    best_score = 0.0

    for candidate in candidates:
        if candidate["source"] != "history":
            continue

        same_vendor = bool(
            normalized_vendor and candidate["vendorId"] == normalized_vendor
        )

        score = calculate_context_score(
            current,
            candidate,
            same_vendor=same_vendor,
        )

        if score > best_score:
            best_score = score
            best_candidate = candidate

    if best_candidate is None or best_score < HISTORY_MATCH_THRESHOLD:
        return suggestions, confidence, sources

    historical = best_candidate.get("corrected") or {}

    for field in [
        "description",
        "size",
        "density",
        "unit",
        "category",
    ]:
        value = normalize_prediction(field, historical.get(field))
        if value is None:
            continue

        if values_equal_for_field(field, current.get(field), value):
            continue

        suggestions[field] = value
        confidence[field] = best_score
        sources[field] = "historical_lookup"

    return suggestions, confidence, sources


def make_prediction(row: RowInput, vendor_id: str, candidates: list[dict]):
    current = current_values(row)

    suggestions = {}
    field_confidence = {}
    field_source = {}

    verified_suggestions, verified_confidence, verified_sources = (
        find_verified_suggestions(current, vendor_id, candidates)
    )
    suggestions.update(verified_suggestions)
    field_confidence.update(verified_confidence)
    field_source.update(verified_sources)

    history_suggestions, history_confidence, history_sources = (
        find_historical_suggestions(current, vendor_id, candidates)
    )
    for field, value in history_suggestions.items():
        if field in suggestions:
            continue
        suggestions[field] = value
        field_confidence[field] = history_confidence[field]
        field_source[field] = history_sources[field]

    text = " ".join(
        [
            str(vendor_id or ""),
            str(current["description"] or ""),
            str(current["size"] or ""),
            str(current["density"] or ""),
            str(current["quantity"] or ""),
            str(current["unit"] or ""),
            str(current["category"] or ""),
        ]
    ).strip()

    for field in FIELDS:
        if field in suggestions:
            continue

        predicted_value, model_confidence = predict_model(field, text)
        if predicted_value is None or model_confidence < MODEL_CONFIDENCE_THRESHOLD:
            continue

        value = normalize_prediction(field, predicted_value)
        if value is None:
            continue

        if values_equal_for_field(field, current.get(field), value):
            continue

        suggestions[field] = value
        field_confidence[field] = model_confidence
        field_source[field] = "trained_model"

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
    match_confidence = max(field_confidence.values(), default=0.0)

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
        "paddleAvailable": HAS_PADDLE,
        "opencvAvailable": HAS_CV2,
    }


@app.post("/extract-slip")
async def extract_slip(image: UploadFile = File(...)):
    if not image:
        print("[/extract-slip 400] Slip image is required.")
        raise HTTPException(status_code=400, detail="Slip image is required.")

    content = await image.read()
    if not content:
        print(f"[/extract-slip 400] Uploaded image is empty (filename={image.filename}, content_type={image.content_type})")
        raise HTTPException(status_code=400, detail="Uploaded image is empty.")

    try:
        lines, avg_conf, engine_label = run_ocr_lines(content)
    except ValueError as ve:
        print(f"[/extract-slip 400] {ve} (filename={image.filename}, bytes={len(content)})")
        raise HTTPException(status_code=400, detail=str(ve)) from ve
    except Exception as exc:
        print(f"[/extract-slip 500] OCR extraction error: {exc}")
        raise HTTPException(
            status_code=500, detail=f"OCR extraction error: {exc}"
        ) from exc

    items: List[Dict[str, Any]] = parse_lines_to_items(lines)

    return {
        "provider": "custom",
        "engine": engine_label,
        "items": items,
        "rawText": "\n".join(lines),
        "meta": {
            "lineCount": len(lines),
            "confidence": avg_conf,
            "loadedModels": list(MODELS.keys()),
        },
    }


@app.post("/correct")
def correct_rows(req: CorrectRequest):
    candidates = build_candidates(req)
    predictions = [
        make_prediction(row, req.vendorId, candidates) for row in req.rows
    ]

    return {
        "predictions": predictions,
        "modelsAvailable": list(MODELS.keys()),
        "verifiedCorrectionReferences": sum(
            1 for candidate in candidates if candidate["source"] == "verified_correction"
        ),
        "historicalReferences": sum(
            1 for candidate in candidates if candidate["source"] == "history"
        ),
        "confidenceType": "similarity_score_not_probability",
    }