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


def parse_lines_to_rows(lines: List[str]) -> List[Dict[str, Any]]:
    rows: List[Dict[str, Any]] = []
    for raw_line in lines:
        cleaned = str(raw_line or "").strip()
        if len(re.findall(r"[A-Za-z0-9]", cleaned)) < 2:
            continue
        qty_match = re.search(r"\b(?:qty|q)?\s*[:=\-x×]?\s*(\d{1,4})\b", cleaned, re.IGNORECASE)
        density_match = re.search(r"\b(28|32|40|50|60)\s*[pPdD]?\b", cleaned)
        size_match = re.search(r"\b(\d+(?:\.\d+)?)\s*[xX×*]\s*(\d+(?:\.\d+)?)\b", cleaned)
        rows.append(
            {
                "description": cleaned,
                "size": f"{size_match.group(1)}X{size_match.group(2)}" if size_match else "",
                "density": density_match.group(1) if density_match else "",
                "quantity": qty_match.group(1) if qty_match else "",
                "unit": "",
            }
        )
    return rows


def candidate_to_text(cand: Any) -> str:
    if isinstance(cand, dict):
        return normalize_text(
            " ".join(
                [
                    str(cand.get("description") or cand.get("productDescription") or cand.get("name") or ""),
                    str(cand.get("size") or cand.get("dimensions") or ""),
                    str(cand.get("density") or ""),
                ]
            )
        )
    return normalize_text(cand)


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
    candidates = payload.get("candidates") or payload.get("rates") or payload.get("corrections") or []
    threshold = float(payload.get("threshold", 0.5))

    if not rows:
        return {"rows": []}

    queries = [
        normalize_text(
            " ".join(
                [
                    str(row.get("description") or row.get("productDescription") or ""),
                    str(row.get("size") or row.get("dimensions") or ""),
                    str(row.get("density") or ""),
                ]
            )
        )
        for row in rows
    ]
    cand_texts = [candidate_to_text(c) for c in candidates]

    updated_rows: List[Dict[str, Any]] = []
    if any(queries) and any(cand_texts):
        vectorizer = TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 4))
        matrix = vectorizer.fit_transform(queries + cand_texts)
        q_mat = matrix[: len(queries)]
        c_mat = matrix[len(queries) :]
        sim_matrix = cosine_similarity(q_mat, c_mat)

        for idx, row in enumerate(rows):
            scores = sim_matrix[idx]
            best_idx = int(np.argmax(scores))
            best_score = float(scores[best_idx])
            matched = best_score >= threshold
            updated_rows.append(
                {
                    **row,
                    "matched": matched,
                    "matchScore": round(best_score * 100, 2),
                    "matchedCandidate": candidates[best_idx] if matched else None,
                }
            )
    else:
        for row in rows:
            updated_rows.append(
                {
                    **row,
                    "matched": False,
                    "matchScore": 0.0,
                    "matchedCandidate": None,
                }
            )

    return {"rows": updated_rows}