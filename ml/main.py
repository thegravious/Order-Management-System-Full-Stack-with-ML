import json
import math
import re
from typing import Any, Dict, List, Optional
from fastapi import FastAPI, File, Form, UploadFile
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

app = FastAPI(title="OMS ML Matching Service")


def safe_str(value: Any, default: str = "") -> str:
    if value is None or isinstance(value, (dict, list, tuple, set)):
        return default
    return str(value)


def normalize_text(value: Any) -> str:
    text = safe_str(value).lower()
    text = re.sub(r"\b0*(\d+)\s*[pd]\b", r"\1", text)
    text = re.sub(r"[^a-z0-9]+", " ", text).strip()
    return text


def normalize_density(value: Any) -> str:
    raw = re.sub(r"[^0-9]", "", safe_str(value))
    return raw.lstrip("0") or ("0" if raw else "")


def normalize_size(value: Any) -> str:
    return re.sub(r"[^a-z0-9.]+", "", safe_str(value).lower())


def parse_positive_quantity(value: Any) -> Any:
    if value is None or isinstance(value, bool) or isinstance(value, (dict, list, tuple, set)):
        return None
    raw = safe_str(value).strip()
    if not raw:
        return None
    try:
        num = float(raw)
        if math.isfinite(num) and num > 0:
            return int(num) if num.is_integer() else num
    except (TypeError, ValueError):
        pass
    return None


def parse_threshold(value: Any, default: float = 0.3) -> float:
    if value is None or isinstance(value, bool):
        return default
    try:
        num = float(value)
        if math.isfinite(num):
            return max(0.0, min(1.0, num))
    except (TypeError, ValueError):
        pass
    return default


def coerce_row_dict(row: Any) -> Dict[str, Any]:
    if isinstance(row, dict):
        return dict(row)
    return {"description": safe_str(row).strip()}


def get_description(item: Dict[str, Any]) -> str:
    for key in ("description", "productDescription", "name"):
        val = safe_str(item.get(key)).strip()
        if val:
            return val
    return ""


def get_size(item: Dict[str, Any]) -> str:
    for key in ("size", "dimensions"):
        val = safe_str(item.get(key)).strip()
        if val:
            return val
    return ""


def parse_lines_to_rows(lines: List[str]) -> List[Dict[str, Any]]:
    rows: List[Dict[str, Any]] = []
    for raw_line in lines:
        cleaned = safe_str(raw_line).strip()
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
    if not isinstance(payload, dict):
        return []

    raw_candidates: List[Dict[str, Any]] = []

    for key in ("candidates", "rates"):
        items = payload.get(key)
        if isinstance(items, list):
            for c in items:
                if isinstance(c, dict):
                    raw_candidates.append(dict(c))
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
                        "description": get_description(corr),
                        "size": get_size(corr),
                        "density": safe_str(corr.get("density")).strip(),
                        "quantity": parse_positive_quantity(
                            corr.get("quantity") or corr.get("orderedQty") or corr.get("qty")
                        ),
                        "unit": safe_str(corr.get("unit")).strip(),
                        "category": safe_str(corr.get("category")).strip(),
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
                        "description": get_description(prod),
                        "size": get_size(prod),
                        "density": safe_str(prod.get("density")).strip(),
                        "quantity": parse_positive_quantity(
                            prod.get("quantity") or prod.get("orderedQty") or prod.get("qty")
                        ),
                        "unit": safe_str(prod.get("unit")).strip(),
                        "category": safe_str(prod.get("category")).strip(),
                        "source": "order",
                    }
                )

    seen = set()
    unique_candidates: List[Dict[str, Any]] = []
    for cand in raw_candidates:
        desc = get_description(cand)
        if not desc:
            continue
        norm_desc = normalize_text(desc)
        if not norm_desc:
            continue
        size = get_size(cand)
        density = normalize_density(cand.get("density"))
        qty = parse_positive_quantity(
            cand.get("quantity") or cand.get("orderedQty") or cand.get("qty")
        )
        key = (norm_desc, normalize_size(size), density)
        if key in seen:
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
    return normalize_text(get_description(row))


def build_unmatched_row(row_dict: Dict[str, Any]) -> Dict[str, Any]:
    return {
        **row_dict,
        "matched": False,
        "matchScore": 0.0,
        "matchedCandidate": None,
        "corrected": dict(row_dict),
    }


@app.get("/")
def root() -> Dict[str, str]:
    return {"status": "ok"}


@app.get("/health")
def health() -> Dict[str, str]:
    return {"status": "ok"}


@app.post("/extract-slip")
async def extract_slip(
    file: Optional[UploadFile] = File(default=None),
    raw_text: str = Form(default=""),
    lines_json: str = Form(default=""),
) -> Dict[str, Any]:
    if file is not None:
        try:
            _ = await file.read()
        except Exception:
            pass

    lines: List[str] = []
    if lines_json:
        try:
            parsed_lines = json.loads(lines_json)
            if isinstance(parsed_lines, list):
                lines = [safe_str(x).strip() for x in parsed_lines if safe_str(x).strip()]
        except Exception:
            pass

    if not lines and raw_text:
        lines = [ln.strip() for ln in re.split(r"[\r\n]+", safe_str(raw_text)) if ln.strip()]

    rows = parse_lines_to_rows(lines)
    filename = safe_str(getattr(file, "filename", ""))
    return {
        "engine": "FastAPI + scikit-learn TF-IDF",
        "lines": lines,
        "rows": rows,
        "meta": {
            "unmatched": [] if rows else [filename or "slip"],
            "filename": filename,
        },
    }


@app.post("/correct")
async def correct_rows(payload: Dict[str, Any]) -> Dict[str, Any]:
    safe_payload = payload if isinstance(payload, dict) else {}
    raw_rows = safe_payload.get("rows")
    if not isinstance(raw_rows, list):
        raw_rows = safe_payload.get("items")
    if not isinstance(raw_rows, list):
        raw_rows = []

    candidates = extract_candidates(safe_payload)
    threshold = parse_threshold(safe_payload.get("threshold"), default=0.3)

    if not raw_rows:
        return {"rows": [], "predictions": [], "candidateCount": len(candidates)}

    row_dicts = [coerce_row_dict(r) for r in raw_rows]
    queries = [row_to_text(r) for r in row_dicts]
    cand_texts = [row_to_text(c) for c in candidates]

    valid_cand_indices = [i for i, txt in enumerate(cand_texts) if txt]
    valid_cand_texts = [cand_texts[i] for i in valid_cand_indices]

    updated_rows: List[Dict[str, Any]] = []
    predictions: List[Dict[str, Any]] = []

    if any(queries) and valid_cand_texts:
        try:
            vectorizer = TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 4))
            matrix = vectorizer.fit_transform(queries + valid_cand_texts)
            q_mat = matrix[: len(queries)]
            c_mat = matrix[len(queries) :]
            sim_matrix = cosine_similarity(q_mat, c_mat)
        except ValueError:
            sim_matrix = None

        for idx, row_dict in enumerate(row_dicts):
            query_text = queries[idx]
            if sim_matrix is None or not query_text:
                updated_rows.append(build_unmatched_row(row_dict))
                predictions.append(
                    {"index": idx, "matched": False, "score": 0.0, "candidate": None}
                )
                continue

            scores = sim_matrix[idx]
            best_pos = int(np.argmax(scores))
            best_score = float(scores[best_pos])
            if not math.isfinite(best_score) or best_score <= 0.0:
                updated_rows.append(build_unmatched_row(row_dict))
                predictions.append(
                    {"index": idx, "matched": False, "score": 0.0, "candidate": None}
                )
                continue

            best_cand = candidates[valid_cand_indices[best_pos]]

            row_desc = get_description(row_dict)
            row_size = normalize_size(get_size(row_dict))
            row_density = normalize_density(row_dict.get("density"))

            cand_desc = get_description(best_cand)
            cand_size = normalize_size(get_size(best_cand))
            cand_density = normalize_density(best_cand.get("density"))

            adjusted_score = best_score
            if row_density and cand_density and row_density == cand_density:
                adjusted_score = min(1.0, adjusted_score + 0.08)
            if row_size and cand_size and row_size == cand_size:
                adjusted_score = min(1.0, adjusted_score + 0.08)

            matched = adjusted_score >= threshold
            chosen = best_cand if matched else None

            corrected_obj: Dict[str, Any] = {
                **row_dict,
                "description": cand_desc if (chosen and cand_desc) else row_desc,
            }

            score_pct = round(adjusted_score * 100, 2)
            updated_rows.append(
                {
                    **row_dict,
                    "matched": matched,
                    "matchScore": score_pct,
                    "matchedCandidate": chosen,
                    "corrected": corrected_obj,
                }
            )
            predictions.append(
                {
                    "index": idx,
                    "matched": matched,
                    "score": score_pct,
                    "candidate": chosen,
                }
            )
    else:
        for idx, row_dict in enumerate(row_dicts):
            updated_rows.append(build_unmatched_row(row_dict))
            predictions.append(
                {"index": idx, "matched": False, "score": 0.0, "candidate": None}
            )

    return {
        "rows": updated_rows,
        "predictions": predictions,
        "candidateCount": len(candidates),
    }