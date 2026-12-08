import fs from "node:fs/promises";

const DEFAULT_PYTHON_OCR_URL = "http://localhost:8001/extract-slip";

function normalizeItem(rawItem = {}) {
  const unitRaw = String(
    rawItem.pieceOrBundle ??
      rawItem.unitType ??
      rawItem.unit ??
      "Bundle"
  ).trim();

  const pieceOrBundle = /piece|pcs|pc/i.test(unitRaw) ? "Piece" : "Bundle";

  const dimensions = String(
    rawItem.dimensions ?? rawItem.size ?? ""
  )
    .replace(/\s*\*\s*/g, "X")
    .replace(/\s*x\s*/g, "X")
    .replace(/"/g, "")
    .replace(/\s+mm\b/gi, "MM")
    .trim();

  const productDescription = String(
    rawItem.productDescription ??
      rawItem.description ??
      rawItem.itemName ??
      ""
  ).trim();

  const orderedQtyNum = Number(
    rawItem.orderedQty ?? rawItem.quantity ?? rawItem.qty ?? 0
  );
  const orderedQty = Number.isFinite(orderedQtyNum) && orderedQtyNum >= 0
    ? orderedQtyNum
    : 0;

  const dispatchedQtyNum = Number(rawItem.dispatchedQty ?? 0);
  const dispatchedQty = Number.isFinite(dispatchedQtyNum) && dispatchedQtyNum >= 0
    ? dispatchedQtyNum
    : 0;

  const type = String(rawItem.type ?? rawItem.category ?? "Foam").trim();

  const density = String(rawItem.density ?? "")
    .replace(/p$/i, "")
    .trim();

  return {
    pieceOrBundle,
    dimensions,
    productDescription,
    orderedQty,
    dispatchedQty,
    type,
    density,
  };
}

async function resolveFileBuffer(file) {
  if (Buffer.isBuffer(file.buffer) && file.buffer.length > 0) {
    return file.buffer;
  }

  if (file.path) {
    return fs.readFile(file.path);
  }

  const err = new Error("Uploaded file is missing both buffer and path.");
  err.statusCode = 400;
  throw err;
}

/**
 * Sends an uploaded slip file (multer memoryStorage or diskStorage) to the Python FastAPI OCR service.
 */
export async function extractSlipWithCustomOcr(file) {
  if (!file) {
    const err = new Error("Slip image file is required for Custom ML OCR.");
    err.statusCode = 400;
    throw err;
  }

  const url = process.env.PYTHON_OCR_URL || DEFAULT_PYTHON_OCR_URL;
  const timeoutMs = Number(process.env.PYTHON_OCR_TIMEOUT_MS || 60000);
  const fileBuffer = await resolveFileBuffer(file);

  const formData = new FormData();
  const blob = new Blob([fileBuffer], {
    type: file.mimetype || "application/octet-stream",
  });
  formData.append("image", blob, file.originalname || "slip.png");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: "POST",
      body: formData,
      signal: controller.signal,
    });

    const payload = await response.json().catch(() => ({}));

    if (!response.ok) {
      const err = new Error(
        payload?.detail || payload?.message || `Custom OCR failed (${response.status})`
      );
      err.statusCode = response.status;
      throw err;
    }

    const rawItems = Array.isArray(payload?.items)
      ? payload.items
      : Array.isArray(payload?.data?.items)
        ? payload.data.items
        : [];

    return {
      provider: "custom",
      engine: "PaddleOCR + OpenCV + RapidFuzz",
      items: rawItems.map(normalizeItem),
      rawText: payload?.rawText ?? payload?.raw_text ?? "",
      meta: payload?.meta ?? null,
    };
  } catch (err) {
    if (err?.name === "AbortError") {
      const timeoutErr = new Error("Custom ML OCR service timed out.");
      timeoutErr.statusCode = 504;
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}