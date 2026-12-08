import fs from 'fs';
import path from 'path';
import { UPLOAD_DIR } from '../middleware/upload.js';
import { recognizeImage } from '../services/ocr.js';
import { parseOrderLines } from '../services/orderParser.js';
import { extractSlipWithCustomOcr } from '../services/customOcrService.js';

const FILENAME_RE = /^[0-9a-f-]{36}\.(jpg|png|webp)$/;

const MIME_BY_EXT = {
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

function normalizeCustomLine(item, index) {
  const parts = [
    item.pieceOrBundle,
    item.dimensions,
    item.productDescription,
    item.orderedQty,
    item.dispatchedQty,
    item.type,
    item.density,
  ]
    .filter((v) => v !== undefined && v !== null && String(v).trim() !== '')
    .join(' | ');

  return {
    id: `custom-${index + 1}`,
    rawLine: parts,
    ...item,
  };
}

async function runCustomOnFile(filePath, filename) {
  const ext = path.extname(filename).toLowerCase();
  const buffer = fs.readFileSync(filePath);
  const custom = await extractSlipWithCustomOcr({
    buffer,
    originalname: filename,
    mimetype: MIME_BY_EXT[ext] || 'application/octet-stream',
  });

  const rows = (custom.items || []).map((item, idx) => ({
    ...normalizeCustomLine(item, idx),
    imageFilename: filename,
  }));

  return {
    provider: 'custom',
    engine: custom.engine || 'PaddleOCR + OpenCV + RapidFuzz',
    confidence: typeof custom.meta?.confidence === 'number'
      ? Math.round(custom.meta.confidence)
      : null,
    rows,
    unmatched: Array.isArray(custom.meta?.unmatched) ? custom.meta.unmatched : [],
    rawText: custom.rawText || '',
  };
}

export async function processImages(req, res) {
  try {
    const { filenames } = req.body;

    if (!Array.isArray(filenames) || filenames.length === 0) {
      return res
        .status(400)
        .json({ message: 'Send the list of uploaded image file names' });
    }
    if (filenames.length > 10) {
      return res
        .status(400)
        .json({ message: 'You can process up to 10 images at a time' });
    }
    if (!filenames.every((f) => typeof f === 'string' && FILENAME_RE.test(f))) {
      return res.status(400).json({ message: 'Invalid image file name' });
    }

    const provider = req.ocrConfig?.provider || 'gemini';
    const fallbackToGemini =
      String(process.env.OCR_FALLBACK_TO_GEMINI || 'false').toLowerCase() === 'true';

    const results = [];
    for (const filename of filenames) {
      const filePath = path.join(UPLOAD_DIR, filename);
      if (!fs.existsSync(filePath)) {
        results.push({ filename, error: 'Image not found. Upload it again' });
        continue;
      }
      try {
        if (provider === 'custom') {
          try {
            const customRes = await runCustomOnFile(filePath, filename);
            results.push({
              filename,
              ...customRes,
            });
            continue;
          } catch (customErr) {
            if (!fallbackToGemini) {
              throw customErr;
            }
          }
        }

        const ocr = await recognizeImage(filePath);
        const { rows, unmatched } = parseOrderLines(ocr.lines);
        results.push({
          filename,
          provider: 'gemini',
          confidence:
            typeof ocr.confidence === 'number' ? Math.round(ocr.confidence) : null,
          rows: rows.map((r) => ({ ...r, imageFilename: filename })),
          unmatched,
          rawText: ocr.text,
        });
      } catch (error) {
        results.push({ filename, error: `OCR failed: ${error.message}` });
      }
    }

    res.json({ provider, results });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
}