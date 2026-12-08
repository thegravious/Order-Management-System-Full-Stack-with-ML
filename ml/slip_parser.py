import re
from typing import Any, Dict, List

try:
    from rapidfuzz import fuzz, process  # type: ignore

    HAS_RAPIDFUZZ = True
except ImportError:
    from difflib import SequenceMatcher

    fuzz = None
    process = None
    HAS_RAPIDFUZZ = False


TYPE_CANDIDATES = [
    "Foam",
    "Mattress",
    "Pillow",
    "Cover",
    "Quilted Fabric",
]

DENSITY_TOKENS = [
    "23", "28", "32", "35", "40", "50",
    "023", "028", "032", "035", "040", "050",
    "23P", "28P", "32P", "35P", "40P", "50P",
]

DIM_PATTERN = re.compile(
    r"(\d+(?:\.\d+)?\s*(?:½|1/2)?\s*(?:[xX×*]|by)\s*\d+(?:\.\d+)?\s*(?:½|1/2)?(?:\s*(?:[xX×*]|by)\s*\d+(?:\.\d+)?\s*(?:½|1/2)?)?\s*(?:mm|MM|inch|in|\")?)"
)


def _fuzzy_best(query: str, choices: List[str], threshold_pct: float) -> str | None:
    q = (query or "").strip()
    if not q:
        return None

    if HAS_RAPIDFUZZ and process is not None and fuzz is not None:
        match = process.extractOne(q, choices, scorer=fuzz.WRatio)
        if match and match[1] >= threshold_pct:
            return str(match[0])
        return None

    best_choice = None
    best_ratio = 0.0
    ql = q.lower()
    for c in choices:
        ratio = SequenceMatcher(None, ql, c.lower()).ratio() * 100.0
        if ratio > best_ratio:
            best_ratio = ratio
            best_choice = c
    if best_choice and best_ratio >= threshold_pct:
        return best_choice
    return None


def normalize_dimensions(raw_dim: str) -> str:
    s = (raw_dim or "").strip()
    s = re.sub(r"\s*(?:[xX×*]|\bby\b)\s*", "X", s)
    s = s.replace('"', "").replace("“", "").replace("”", "")
    s = re.sub(r"\s+mm\b", "MM", s, flags=re.IGNORECASE)
    s = re.sub(r"\s+", "", s)
    return s.strip()


def normalize_density(raw_density: str) -> str:
    s = (raw_density or "").strip()
    s = re.sub(r"[pPdD]$", "", s).strip()
    if re.fullmatch(r"0?\d{2}", s):
        return s.lstrip("0") or s
    return s


def detect_piece_or_bundle(text: str) -> str:
    lower = (text or "").lower()
    if re.search(r"\b(pcs?|piece|pieces)\b", lower):
        return "Piece"
    if re.search(r"\b(bd|bds|bundle|bundles)\b", lower):
        return "Bundle"
    return "Bundle"


def detect_type(text: str) -> str:
    lower = (text or "").lower()
    if "mattress" in lower:
        return "Mattress"
    if "pillow" in lower:
        return "Pillow"
    if "cover" in lower:
        return "Cover"
    if "quilt" in lower or "fabric" in lower:
        return "Quilted Fabric"
    if "foam" in lower:
        return "Foam"

    matched = _fuzzy_best(text, TYPE_CANDIDATES, threshold_pct=80.0)
    return matched or "Foam"


def detect_density(text: str) -> str:
    m = re.search(r"\b(0?\d{2})\s*[dDpP]\b", text or "")
    if m:
        return normalize_density(m.group(1))

    for token in re.findall(r"\b\d{2,3}\b", text or ""):
        if token in {
            "23", "28", "32", "35", "40", "50",
            "023", "028", "032", "035", "040", "050",
        }:
            return normalize_density(token)

    matched = _fuzzy_best(text or "", DENSITY_TOKENS, threshold_pct=88.0)
    if matched:
        return normalize_density(matched)

    return ""


def parse_lines_to_items(lines: List[str]) -> List[Dict[str, Any]]:
    items: List[Dict[str, Any]] = []
    current_desc = ""
    current_type = "Foam"
    current_density = ""

    for raw in lines:
        line = (raw or "").strip()
        if not line:
            continue

        line_type = detect_type(line)
        line_density = detect_density(line)
        dim_match = DIM_PATTERN.search(line)

        if line_density:
            current_density = line_density
        if line_type:
            current_type = line_type

        if dim_match:
            dims = normalize_dimensions(dim_match.group(1))
            remainder = (line[: dim_match.start()] + " " + line[dim_match.end() :]).strip()

            # Remove explicit density tokens and unit words before reading quantity
            without_density_and_units = re.sub(
                r"\b(?:0?\d{2}[pPdD]?|pcs?|pc|piece|pieces|bd|bds|bundle|bundles|mm)\b",
                " ",
                remainder,
                flags=re.IGNORECASE,
            )

            qty: int | float = 1
            qty_matches = re.findall(r"\b(\d+(?:\.\d+)?)\b", without_density_and_units)
            if qty_matches:
                try:
                    num = float(qty_matches[-1])
                    qty = int(num) if num.is_integer() else num
                except ValueError:
                    qty = 1

            cleaned_desc = re.sub(r"\b\d+(?:\.\d+)?\b", "", without_density_and_units)
            cleaned_desc = re.sub(r"\s+", " ", cleaned_desc).strip(" -|/,")

            if cleaned_desc:
                current_desc = cleaned_desc

            description = current_desc or line_type
            piece_or_bundle = detect_piece_or_bundle(line)

            items.append(
                {
                    "pieceOrBundle": piece_or_bundle,
                    "dimensions": dims,
                    "productDescription": description,
                    "orderedQty": qty,
                    "dispatchedQty": 0,
                    "type": line_type or current_type,
                    "density": line_density or current_density,
                }
            )
        else:
            cleaned = re.sub(r"\s+", " ", line).strip()
            if len(cleaned) >= 2 and not re.fullmatch(r"[\d\W]+", cleaned):
                current_desc = cleaned

    return items