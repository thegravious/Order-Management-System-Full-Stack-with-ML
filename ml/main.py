import json
import re
from typing import Any, Dict, List
from fastapi import FastAPI, File, Form, UploadFile
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

app = FastAPI(title="OMS ML Matching Service")


def normalize_text(value: Any) -> str:
    text = str(value or "").lower()
    text = re.sub(r"\b0*(\d+)\s*[pd]\b", r"\1", text)
    text = re.sub(r"[^a-z0-9]+", " ", text).strip()
    return text


def normalize_density(value: Any) -> str:
    raw = re.sub(r"[^0-9]", "", str(value or ""))
    return raw.lstrip("0") or ("0" if raw else "")


def normalize_size(value: Any) -> str:
    return re.sub(r"[^a-z0-9.]+", "", str(value or "").lower())


def parse_positive_quantity(value: Any) -> Any:
    if value is None or value == "":
        return None
    try:
        num = float(value)
        if num > 0:
            return int(num) if num.is_integer() else num
    except (TypeError, ValueError):
        pass
    return None


def parse_lines_to_rows(lines: List[str]) -> List[Dict[str, Any]]:
    rows: List[Dict[str, Any]] = []
    for raw_line in lines:
        cleaned = str(raw_line or "").strip()
        if len(re.findall(r"[A-Za-z0-9]", cleaned)) < 2:
            continue
        qty_match = re.search(
            r"\b(?:qty|q)?\s*[:=\-x×]?\s*(\d{1,4})\b", cleaned, re.IGNORECASE
        )
        density_match = re.search(r"\b(28|32|40|50|60)\s*[pPdD]?\b", cleaned)
        size_match = re.search(
            r"\b(\d+(?:\.\d+)?)\s*[xX×*]\s*(\d+(?:\.\d+)?)\b", cleaned
        )
        rows.append(
            {
                "description": cleaned,
                "size": f"{size_match.group(1)}X{size_match.group(2)}" if size_match else "",
                "density": normalize_density(density_match.group(1)) if density_match else "",
                "quantity": qty_match.group(1) if qty_match else "",
                "unit": "",
            }
        )
    return rows


def extract_candidates(payload: Dict[str, Any]) -> List[Dict[str, Any]]:
    raw_candidates: List[Dict[str, Any]] = []

    for key in ("candidates", "rates"):
        items = payload.get(key)
        if isinstance(items, list):
            for c in items:
                if isinstance(c, dict):
                    raw_candidates.append(c)
                elif isinstance(c, str) and c.strip():
                    raw_candidates.append({"description": c.strip()})

    corrections = payload.get("corrections")
    if isinstance(corrections, list):
        for item in corrections:
            if not isinstance(item, dict):
                continue
            corr = item.get("corrected") if isinstance(item.get("corrected"), dict) else item
            if isinstance(corr, dict):
                raw_candidates.append(
                    {
                        "description": corr.get("description") or corr.get("productDescription") or "",
                        "size": corr.get("size") or corr.get("dimensions") or "",
                        "density": corr.get("density") or "",
                        "quantity": parse_positive_quantity(
                            corr.get("quantity") or corr.get("orderedQty") or corr.get("qty")
                        ),
                        "unit": corr.get("unit") or "",
                        "category": corr.get("category") or "",
                        "source": "correction",
                    }
                )

    recent_orders = payload.get("recentOrders")
    if isinstance(recent_orders, list):
        for order in recent_orders:
            if not isinstance(order, dict) or order.get("isDeleted"):
                continue
            products = order.get("products")
            if not isinstance(products, list):
                continue
            for prod in products:
                if not isinstance(prod, dict):
                    continue
                raw_candidates.append(
                    {
                        "description": prod.get("description")
                        or prod.get("productDescription")
                        or prod.get("name")
                        or "",
                        "size": prod.get("size") or prod.get("dimensions") or "",
                        "density": prod.get("density") or "",
                        "quantity": parse_positive_quantity(
                            prod.get("quantity") or prod.get("orderedQty") or prod.get("qty")
                        ),
                        "unit": prod.get("unit") or "",
                        "category": prod.get("category") or "",
                        "source": "order",
                    }
                )

    seen = set()
    unique_candidates: List[Dict[str, Any]] = []
    for cand in raw_candidates:
        desc = str(
            cand.get("description") or cand.get("productDescription") or cand.get("name") or ""
        ).strip()
        size = str(cand.get("size") or cand.get("dimensions") or "").strip()
        density = normalize_density(cand.get("density"))
        qty = parse_positive_quantity(
            cand.get("quantity") or cand.get("orderedQty") or cand.get("qty")
        )
        key = (
            normalize_text(desc),
            normalize_size(size),
            density,
        )
        if not any(key) or key in seen:
            continue
        seen.add(key)
        unique_candidates.append(
            {
                **cand,
                "description": desc,
                "size": size,
                "density": density,
                "quantity": qty,
            }
        )

    return unique_candidates


def row_to_text(row: Dict[str, Any]) -> str:
    return normalize_text(
        str(row.get("description") or row.get("productDescription") or row.get("name") or "")
    )


@app.get("/health")
def health() -> Dict[str, str]:
    return {"status": "ok"}


@app.post("/extract-slip")
async def extract_slip(
    file: UploadFile = File(...),
    raw_text: str = Form(default=""),
    lines_json: str = Form(default=""),
) -> Dict[str, Any]:
    _ = await file.read()
    lines: List[str] = []

    if lines_json:
        try:
            parsed_lines = json.loads(lines_json)
            if isinstance(parsed_lines, list):
                lines = [str(x).strip() for x in parsed_lines if str(x).strip()]
        except Exception:
            pass

    if not lines and raw_text:
        lines = [ln.strip() for ln in re.split(r"[\r\n]+", raw_text) if ln.strip()]

    rows = parse_lines_to_rows(lines)
    return {
        "engine": "FastAPI + scikit-learn TF-IDF",
        "lines": lines,
        "rows": rows,
        "meta": {
            "unmatched": [] if rows else [file.filename or "slip"],
            "filename": file.filename or "",
        },
    }


@app.post("/correct")
async def correct_rows(payload: Dict[str, Any]) -> Dict[str, Any]:
    rows = payload.get("rows") or payload.get("items") or []
    candidates = extract_candidates(payload)
    threshold = float(payload.get("threshold", 0.3))

    if not rows:
        return {"rows": [], "predictions": []}

    queries = [row_to_text(r if isinstance(r, dict) else {"description": r}) for r in rows]
    cand_texts = [row_to_text(c) for c in candidates]

    updated_rows: List[Dict[str, Any]] = []
    predictions: List[Dict[str, Any]] = []

    if any(queries) and cand_texts:
        vectorizer = TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 4))
        matrix = vectorizer.fit_transform(queries + cand_texts)
        q_mat = matrix[: len(queries)]
        c_mat = matrix[len(queries) :]
        sim_matrix = cosine_similarity(q_mat, c_mat)

        for idx, row in enumerate(rows):
            row_dict = row if isinstance(row, dict) else {"description": str(row)}
            scores = sim_matrix[idx]
            best_idx = int(np.argmax(scores))
            best_score = float(scores[best_idx])
            best_cand = candidates[best_idx]

            row_desc = str(
                row_dict.get("description") or row_dict.get("productDescription") or ""
            ).strip()
            row_size = str(row_dict.get("size") or row_dict.get("dimensions") or "").strip()
            row_density = normalize_density(row_dict.get("density"))
            row_unit = str(row_dict.get("unit") or "").strip()
            row_qty = parse_positive_quantity(
                row_dict.get("quantity") or row_dict.get("orderedQty") or row_dict.get("qty")
            )

            cand_desc = str(best_cand.get("description") or "").strip()
            cand_size = str(best_cand.get("size") or best_cand.get("dimensions") or "").strip()
            cand_density = normalize_density(best_cand.get("density"))
            cand_unit = str(best_cand.get("unit") or "").strip()
            cand_qty = parse_positive_quantity(best_cand.get("quantity"))

            adjusted_score = best_score
            if row_density and cand_density and row_density == cand_density:
                adjusted_score = min(1.0, adjusted_score + 0.08)
            if row_size and cand_size and normalize_size(row_size) == normalize_size(cand_size):
                adjusted_score = min(1.0, adjusted_score + 0.08)

            matched = adjusted_score >= threshold
            chosen = best_cand if matched else None

            resolved_qty = row_qty if row_qty is not None else (cand_qty if chosen else None)

            corrected_obj: Dict[str, Any] = {
                "description": (cand_desc if chosen and cand_desc else row_desc),
                "size": (row_size or (cand_size if chosen else "")),
                "density": (row_density or (cand_density if chosen else "")),
                "unit": (row_unit or (cand_unit if chosen else "")),
            }
            if resolved_qty is not None:
                corrected_obj["quantity"] = resolved_qty

            updated_row = {
                **row_dict,
                "matched": matched,
                "matchScore": round(adjusted_score * 100, 2),
                "matchedCandidate": chosen,
                "corrected": corrected_obj,
            }
            updated_rows.append(updated_row)
            predictions.append(
                {
                    "index": idx,
                    "matched": matched,
                    "score": round(adjusted_score * 100, 2),
                    "candidate": chosen,
                }
            )
    else:
        for idx, row in enumerate(rows):
            row_dict = row if isinstance(row, dict) else {"description": str(row)}
            updated_rows.append(
                {
                    **row_dict,
                    "matched": False,
                    "matchScore": 0.0,
                    "matchedCandidate": None,
                }
            )
            predictions.append(
                {
                    "index": idx,
                    "matched": False,
                    "score": 0.0,
                    "candidate": None,
                }
            )

    return {
        "rows": updated_rows,
        "predictions": predictions,
        "candidateCount": len(candidates),
    }