import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import sharp from 'sharp';
import { GoogleGenAI } from '@google/genai';
import { uploadsDir } from './uploadRoutes.js';

const router = Router();

const PRIMARY_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_MODEL = 'gemini-3.8-flash';

function getAiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server');
  }
  return new GoogleGenAI({ apiKey });
}

function resolveSafeUploadPath(filename) {
  const cleanName = path.basename(String(filename || '')).trim();
  if (!cleanName || cleanName === '.' || cleanName === '..') {
    return null;
  }
  const fullPath = path.resolve(uploadsDir, cleanName);
  const resolvedRoot = path.resolve(uploadsDir);
  if (!fullPath.startsWith(resolvedRoot + path.sep)) {
    return null;
  }
  return fullPath;
}

async function prepareImagePart(filePath) {
  const buffer = await sharp(filePath)
    .rotate()
    .resize({ width: 2048, withoutEnlargement: true })
    .jpeg({ quality: 90 })
    .toBuffer();

  return {
    inlineData: {
      data: buffer.toString('base64'),
      mimeType: 'image/jpeg',
    },
  };
}


const OCR_PROMPT = `
You are an expert OCR system specialized in reading handwritten Indian mattress, foam, and bedding product order slips.

Your task is to carefully examine the uploaded order-slip image and extract every product line exactly as written.

### 1. UNDERSTAND THE ORDER LAYOUT

Handwritten orders may not follow a conventional table structure.

- A product description or density may be written on the far left side.
- Multiple dimensions may be written horizontally across the same row.
- Ordered quantities are often written directly underneath their corresponding dimensions.
- A single product description may apply to several dimensions written across the page.
- Information may be underlined, crossed out, overwritten, or written at different heights.
- Read the entire page before deciding which information belongs together.

Do not assume that each horizontal line represents one complete product entry.

### 2. PRODUCT DESCRIPTION AND DENSITY

- Identify the product description separately from its dimensions and quantity.
- Density may be written as 32, 032, 32D, 32P, etc.
- Normalize these forms to 032 in the Density field.
- Do not include the vendor's name in the product description.
- If a product description applies to multiple dimensions, repeat it for each corresponding entry.
- Do not invent missing product descriptions or densities.

### 3. DIMENSIONS

- Preserve the dimensions exactly as written.
- Recognize dimensions such as 90x91x125m, 72x70x125m, 90½x91½x125m, etc.
- Do not calculate, round, or modify measurements.
- Treat handwritten m or M after a measurement as MM only when the handwriting clearly indicates millimetres.
- The inch symbol (") indicates inches and must not be interpreted as a separate measurement.
- A ditto mark, quotation mark used as a repetition symbol, or long dash may indicate the same information as the preceding entry. Interpret it using its position and context.
- Never confuse a repetition mark with an actual measurement unit.

### 4. ORDERED QUANTITY

- Quantities are usually handwritten directly below their respective dimensions.
- Carefully associate each quantity with the dimension immediately above it.
- Recognize handwritten 1, 2, 3, 4, etc.
- Do not mistake dimension digits for quantities.
- Do not assume that every entry has quantity 1.
- If a quantity is unclear, mark it as UNCLEAR rather than guessing.

### 5. UNIT IDENTIFICATION

Identify whether the order is PIECE or BUNDLE.

- Pcs, Pc, Piece = PIECE.
- Bd, Bundle = BUNDLE.
- Use the surrounding handwriting and order context to distinguish them.
- Never assume PIECE when the unit is not visible.
- If the unit cannot be identified, write UNCLEAR.

### 6. DUPLICATE ENTRIES

- Keep every separately written order entry.
- Do not merge similar dimensions.
- Do not consolidate quantities.
- Do not remove repeated descriptions or measurements.

### 7. OUTPUT FORMAT

Return the extracted information in the following format:

Description | Size | Density | Ordered Quantity | Unit

Example:

Foam BSO | 90x91x125m | 032 | 1 | PIECE
Foam BSO | 90½x91½x125m | 032 | 1 | PIECE
Foam BSO | 72x70x125m | 032 | 3 | PIECE

### 8. ACCURACY RULES

- Examine the complete image before extracting.
- Follow the physical positioning of handwriting.
- Do not use assumptions to fill missing information.
- Do not invent descriptions, dimensions, density, quantity, or units.
- If handwriting is ambiguous, preserve the readable portion and mark only the uncertain field as UNCLEAR.
- Never silently correct the handwriting.
- Do not include vendor names, dates, headings, or unrelated handwritten notes as product entries.

### 9. FINAL RESPONSE

Return only the extracted entries in the specified format.

No explanations, no introductory text, no summaries, and no Markdown code blocks.
`;


function parseOcrJson(text, filename, modelUsed) {
  const cleaned = String(text || '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsed = {};
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        parsed = JSON.parse(match[0]);
      } catch {
        parsed = {};
      }
    }
  }

  const rawText = typeof parsed.rawText === 'string' ? parsed.rawText : cleaned;
  const rows = Array.isArray(parsed.rows)
    ? parsed.rows.map((item) => ({
        description: String(item?.description || '').trim(),
        size: String(item?.size || '').trim(),
        density: String(item?.density || '').replace(/p$/i, '').trim(),
        quantity: Number(item?.quantity) || 1,
        unit: String(item?.unit || 'Piece').trim(),
        rawLine: String(item?.rawLine || '').trim(),
        ocr: {
          sourceFilename: filename,
          rawLine: String(item?.rawLine || '').trim(),
          modelUsed,
        },
      }))
    : [];

  const unmatched = Array.isArray(parsed.unmatched) ? parsed.unmatched : [];

  return { filename, rawText, rows, unmatched, modelUsed };
}

async function runSingleSlipOcr(ai, filename) {
  const filePath = resolveSafeUploadPath(filename);
  if (!filePath || !fs.existsSync(filePath)) {
    return {
      filename,
      rawText: '',
      rows: [],
      unmatched: [`File not found: ${filename}`],
      modelUsed: '',
    };
  }

  const imagePart = await prepareImagePart(filePath);
  const contents = [imagePart, OCR_PROMPT];

  try {
    const response = await ai.models.generateContent({
      model: PRIMARY_MODEL,
      contents,
    });
    return parseOcrJson(response.text, filename, PRIMARY_MODEL);
  } catch {
    const fallbackResponse = await ai.models.generateContent({
      model: FALLBACK_MODEL,
      contents,
    });
    return parseOcrJson(fallbackResponse.text, filename, FALLBACK_MODEL);
  }
}

async function handleOcrProcess(req, res) {
  try {
    const filenames = Array.isArray(req.body?.filenames)
      ? req.body.filenames.slice(0, 10)
      : [];

    if (filenames.length === 0) {
      return res.status(400).json({ message: 'No filenames provided for OCR' });
    }

    const ai = getAiClient();
    const results = [];

    for (const filename of filenames) {
      const slipResult = await runSingleSlipOcr(ai, filename);
      results.push(slipResult);
    }

    const rows = results.flatMap((r) => r.rows || []);
    const unmatched = results.flatMap((r) => r.unmatched || []);
    const rawText = results
      .map((r, idx) =>
        r.rawText ? `--- Slip ${idx + 1} (${r.filename}) ---\n${r.rawText}` : ''
      )
      .filter(Boolean)
      .join('\n\n');

    return res.json({
      results,
      rows,
      unmatched,
      rawText,
    });
  } catch (err) {
    return res.status(500).json({ message: err.message || 'OCR processing failed' });
  }
}

router.post('/process', handleOcrProcess);
router.post('/', handleOcrProcess);

export default router;