import os
import re
from difflib import SequenceMatcher
import joblib
from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI()

MODELS_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "models")
cat_model = joblib.load(os.path.join(MODELS_DIR, "category_model.joblib"))
unit_model = joblib.load(os.path.join(MODELS_DIR, "unit_model.joblib"))


class RowInput(BaseModel):
    description: str = ""
    size: str = ""
    density: str = ""
    quantity: float = 1
    unit: str = "Piece"


class CorrectRequest(BaseModel):
    vendorId: str = ""
    rows: list[RowInput] = []
    corrections: list[dict] = []
    recentOrders: list[dict] = []


def norm(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", str(text or "").lower()).strip()


def norm_compact(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", str(text or "").lower())


def similarity(a: str, b: str) -> float:
    na, nb = norm(a), norm(b)
    if not na or not nb:
        return 0.0
    if na == nb:
        return 1.0
    seq = SequenceMatcher(None, na, nb).ratio()
    ta, tb = set(na.split()), set(nb.split())
    jaccard = len(ta & tb) / max(len(ta | tb), 1)
    return 0.65 * seq + 0.35 * jaccard


def row_similarity(ocr_row: RowInput, cand_raw: dict, same_vendor: bool) -> float:
    desc_sim = similarity(ocr_row.description, cand_raw.get("description", ""))
    size_match = (
        1.0
        if norm_compact(ocr_row.size) and norm_compact(ocr_row.size) == norm_compact(cand_raw.get("size", ""))
        else similarity(ocr_row.size, cand_raw.get("size", ""))
    )
    dens_match = (
        1.0
        if norm_compact(ocr_row.density) and norm_compact(ocr_row.density) == norm_compact(cand_raw.get("density", ""))
        else 0.0
    )

    score = 0.65 * desc_sim + 0.20 * size_match + 0.15 * dens_match
    if same_vendor:
        score = min(1.0, score + 0.08)
    return round(score, 3)


def predict_classifier(model, text: str):
    if isinstance(model, str):
        return model, 1.0
    pred = model.predict([text])[0]
    prob = float(model.predict_proba([text]).max())
    return str(pred), round(prob, 3)


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/correct")
def correct_rows(req: CorrectRequest):
    predictions = []
    req_vendor = str(req.vendorId or "").strip().upper()

    # Build candidate pool from explicit corrections + historical order lines
    candidates = []
    for c in req.corrections:
        raw = c.get("raw") or {}
        corr = c.get("corrected") or {}
        if corr.get("description") or corr.get("size"):
            candidates.append({
                "vendorId": str(c.get("vendorId") or "").strip().upper(),
                "raw": raw,
                "corrected": corr,
                "source": "correction",
            })

    for order in req.recentOrders:
        ov = str(order.get("vendorId") or "").strip().upper()
        for prod in order.get("products") or []:
            if prod.get("description"):
                candidates.append({
                    "vendorId": ov,
                    "raw": prod,
                    "corrected": prod,
                    "source": "history",
                })

    for row in req.rows:
        best = None
        best_score = 0.0

        for cand in candidates:
            same_vendor = bool(req_vendor and cand["vendorId"] == req_vendor)
            score = row_similarity(row, cand["raw"], same_vendor)
            # Prioritize explicit user corrections slightly over general history
            if cand["source"] == "correction":
                score = min(1.0, score + 0.05)

            if score > best_score:
                best_score = score
                best = cand

        text_feat = f"{req.vendorId} {row.description} {row.size} {row.density}".strip()
        clf_cat, clf_cat_conf = predict_classifier(cat_model, text_feat)
        clf_unit, clf_unit_conf = predict_classifier(unit_model, text_feat)

        if best and best_score >= 0.72:
            corr = best["corrected"]
            predictions.append({
                "matched": True,
                "source": best["source"],
                "confidence": best_score,
                "description": corr.get("description") or row.description,
                "size": corr.get("size") or row.size,
                "density": corr.get("density") or row.density,
                "quantity": row.quantity,  # Keep current slip's quantity
                "unit": corr.get("unit") or (clf_unit if clf_unit_conf >= 0.65 else row.unit),
                "category": corr.get("category") or (clf_cat if clf_cat_conf >= 0.65 else "Foam"),
            })
        else:
            predictions.append({
                "matched": False,
                "source": "classifier",
                "confidence": best_score,
                "description": row.description,
                "size": row.size,
                "density": row.density,
                "quantity": row.quantity,
                "unit": clf_unit if clf_unit_conf >= 0.65 else row.unit,
                "category": clf_cat if clf_cat_conf >= 0.65 else "Foam",
            })

    return {"predictions": predictions}