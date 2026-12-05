
import { Router } from 'express';
import sharp from 'sharp';
import { GoogleGenAI } from '@google/genai';
import { getImageBufferFromGridFS } from '../services/gridfsService.js';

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

// Prepare GridFS image for Gemini.
async function prepareImagePart(imageBuffer) {
  if (!Buffer.isBuffer(imageBuffer) || imageBuffer.length === 0) {
    throw new Error('Invalid or empty image buffer');
  }

  const processedImage = await sharp(imageBuffer)
    .rotate()
    .resize({
      width: 2000,
      height: 2000,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .jpeg({ quality: 85 })
    .toBuffer();

  return {
    inlineData: {
      mimeType: 'image/jpeg',
      data: processedImage.toString('base64'),
    },
  };
}

const OCR_PROMPT = `
You are an expert OCR system specialized in reading handwritten Indian mattress, foam, and bedding product order slips.

Extract every separately written product entry from the complete image.

IMPORTANT READING RULES:

1. Understand the complete page layout before extracting.
2. A description or density may apply to multiple dimensions.
3. Quantities may be written below their corresponding dimensions.
4. Use handwriting position and context to associate descriptions, dimensions and quantities.
5. Preserve every separately written entry. Never merge duplicates.
6. Do not include vendor names, dates, headings or unrelated notes.
7. Do not invent missing information.

PRODUCT DESCRIPTION AND DENSITY:

- Extract product description separately from density.
- Density values such as 32, 032, 32D, 32P should be normalized to 032.
- Do not include density in the description.
- Do not invent a missing description or density.

DIMENSIONS:

- Preserve measurements as written.
- Recognize dimensions such as 90x91x125m, 72x70x125m and 90½x91½x125m.
- Do not calculate, round or modify measurements.
- Interpret ditto marks using their position and context.

QUANTITY:

- Associate each quantity with its corresponding dimension.
- Do not confuse dimension digits with quantities.
- If unclear, use "UNCLEAR".

UNIT:

- Pc, Pcs, Piece = PIECE.
- Bd, Bundle = BUNDLE.
- Never assume a unit if it is not visible.
- If unclear, use "UNCLEAR".

DUPLICATES:

- Keep every separately written entry.
- Do not merge similar dimensions.
- Do not consolidate quantities.

OUTPUT:

Return valid JSON only, using this exact structure:

{
  "rawText": "Complete readable text from the slip",
  "rows": [
    {
      "description": "32P Foam",
      "size": "90x91x125m",
      "density": "32",
      "quantity": 1,
      "unit": "PIECE",
      "rawLine": "Original handwritten entry"
    }
  ],
  "unmatched": []
}

Additional rules:

- Every product entry must have its own object.
- Quantity must be a number when readable.
- Use "UNCLEAR" for uncertain fields.
- Do not silently correct handwriting.
- If no product entries are visible, return an empty rows array.
- Return no Markdown or explanations.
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

  const rawText =
    typeof parsed.rawText === 'string' ? parsed.rawText : cleaned;

  const rows = Array.isArray(parsed.rows)
    ? parsed.rows.map((item) => ({
        description: String(item?.description || '').trim(),
        size: String(item?.size || '').trim(),
        density: String(item?.density || '').replace(/p$/i, '').trim(),
        quantity:
          typeof item?.quantity === 'number'
            ? item.quantity
            : String(item?.quantity || '').trim(),
        unit: String(item?.unit || 'UNCLEAR').trim(),
        rawLine: String(item?.rawLine || '').trim(),
        ocr: {
          sourceFilename: filename,
          rawLine: String(item?.rawLine || '').trim(),
          modelUsed,
        },
      }))
    : [];

  const unmatched = Array.isArray(parsed.unmatched)
    ? parsed.unmatched
    : [];

  return {
    filename,
    rawText,
    rows,
    unmatched,
    modelUsed,
  };
}

async function runSingleSlipOcr(ai, filename) {
  try {
    const imageBuffer = await getImageBufferFromGridFS(filename);
    const imagePart = await prepareImagePart(imageBuffer);

    const contents = [imagePart, OCR_PROMPT];

    try {
      const response = await ai.models.generateContent({
        model: PRIMARY_MODEL,
        contents,
      });

      return parseOcrJson(response.text, filename, PRIMARY_MODEL);
    } catch (primaryError) {
      console.error('Primary OCR model failed:', primaryError.message);

      const fallbackResponse = await ai.models.generateContent({
        model: FALLBACK_MODEL,
        contents,
      });

      return parseOcrJson(
        fallbackResponse.text,
        filename,
        FALLBACK_MODEL
      );
    }
  } catch (error) {
    console.error(`OCR failed for ${filename}:`, error);

    return {
      filename,
      rawText: '',
      rows: [],
      unmatched: [`Image processing failed: ${error.message}`],
      modelUsed: '',
    };
  }
}

async function handleOcrProcess(req, res) {
  try {
    const filenames = Array.isArray(req.body?.filenames)
      ? req.body.filenames.slice(0, 10)
      : [];

    if (filenames.length === 0) {
      return res.status(400).json({
        message: 'No filenames provided for OCR',
      });
    }

    const ai = getAiClient();
    const results = [];

    for (const filename of filenames) {
      const slipResult = await runSingleSlipOcr(ai, filename);
      results.push(slipResult);
    }

    const rows = results.flatMap((result) => result.rows || []);
    const unmatched = results.flatMap(
      (result) => result.unmatched || []
    );

    const rawText = results
      .map((result, index) =>
        result.rawText
          ? `--- Slip ${index + 1} (${result.filename}) ---\n${result.rawText}`
          : ''
      )
      .filter(Boolean)
      .join('\n\n');

    return res.json({
      results,
      rows,
      unmatched,
      rawText,
    });
  } catch (error) {
    console.error('OCR processing error:', error);

    return res.status(500).json({
      message: error.message || 'OCR processing failed',
    });
  }
}

router.post('/process', handleOcrProcess);
router.post('/', handleOcrProcess);

export default router;
