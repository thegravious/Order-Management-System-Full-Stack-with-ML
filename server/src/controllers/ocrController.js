import fs from 'fs';
import path from 'path';
import { UPLOAD_DIR } from '../middleware/upload.js';
import { recognizeImage } from '../services/ocr.js';
import { parseOrderLines } from '../services/orderParser.js';

const FILENAME_RE = /^[0-9a-f-]{36}\.(jpg|png|webp)$/;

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

    const results = [];
    for (const filename of filenames) {
      const filePath = path.join(UPLOAD_DIR, filename);
      if (!fs.existsSync(filePath)) {
        results.push({ filename, error: 'Image not found. Upload it again' });
        continue;
      }
      try {
        const ocr = await recognizeImage(filePath);
        const { rows, unmatched } = parseOrderLines(ocr.lines);
        results.push({
          filename,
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

    res.json({ results });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
}