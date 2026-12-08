import { Router } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import { GoogleGenAI } from '@google/genai';
import { getImageBufferFromGridFS } from '../services/gridfsService.js';
import { attachOcrProvider } from '../middleware/adminOnlyOcr.js';
import { extractSlipWithCustomOcr } from '../services/customOcrService.js';

const router = Router();
const upload = multer({ storage: multer.memoryStorage() });

const PRIMARY_MODEL =
  process.env.GEMINI_OCR_MODEL || 'gemini-3.5-flash-lite';
const FALLBACK_MODEL =
  process.env.GEMINI_OCR_FALLBACK_MODEL || 'gemini-3.8-flash';
const GEMINI_TIMEOUT_MS = Number(process.env.GEMINI_OCR_TIMEOUT_MS || 25000);
const OCR_CONCURRENCY = Math.max(
  1,
  Math.min(4, Number(process.env.OCR_CONCURRENCY || 2))
);

function getAiClient() {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server');
  }

  return new GoogleGenAI({ apiKey });
}

// Prepare GridFS image for Gemini with fast payload sizing.
async function prepareImagePart(imageBuffer) {
  if (!Buffer.isBuffer(imageBuffer) || imageBuffer.length === 0) {
    throw new Error('Invalid or empty image buffer');
  }

  const processedImage = await sharp(imageBuffer)
    .rotate()
    .resize({
      width: 1280,
      height: 1280,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .jpeg({ quality: 75 })
    .toBuffer();

  return {
    inlineData: {
      mimeType: 'image/jpeg',
      data: processedImage.toString('base64'),
    },
  };
}

function withTimeout(promise, ms, label = 'Gemini OCR') {
  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${ms}ms`));
    }, ms);
  });

  return Promise.race([promise, timeoutPromise]).finally(() =>
    clearTimeout(timer)
  );
}

async function mapWithConcurrency(list, limit, worker) {
  const output = new Array(list.length);
  let nextIndex = 0;

  async function runner() {
    while (nextIndex < list.length) {
      const current = nextIndex++;
      output[current] = await worker(list[current], current);
    }
  }

  const workers = Array.from(
    { length: Math.min(limit, list.length) },
    () => runner()
  );
  await Promise.all(workers);
  return output;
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
      "description": "Pure Foam",
      "size": "90x91x125m",
      "density": "032",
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

// Normalize density for matching.
// 32, 032, 32D and 32P should match as 032.
function normalizeDensity(value) {
  const raw = String(value || '')
    .trim()
    .toUpperCase()
    .replace(/[DP]$/i, '')
    .replace(/\s/g, '');

  if (/^\d+$/.test(raw)) {
    return raw.padStart(3, '0');
  }

  return raw;
}

function normalizeDescription(value) {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function normalizeSize(value) {
  return String(value || '')
    .trim()
    .replace(/[×X]/g, 'x')
    .replace(/\s+/g, '')
    .toLowerCase();
}

function normalizeUnit(value) {
  const unit = String(value || '')
    .trim()
    .toUpperCase();

  if (['PC', 'PCS', 'PIECE', 'PIECES'].includes(unit)) {
    return 'PIECE';
  }

  if (['BD', 'BDS', 'BUNDLE', 'BUNDLES'].includes(unit)) {
    return 'BUNDLE';
  }

  return unit;
}

function getNumericQuantity(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  const raw = String(value ?? '').trim();

  if (!raw || !/^\d+(?:\.\d+)?$/.test(raw)) {
    return null;
  }

  const quantity = Number(raw);

  return Number.isFinite(quantity) ? quantity : null;
}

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
        density: String(item?.density || '')
          .replace(/[DP]$/i, '')
          .trim(),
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

function mapCustomItemToRow(item, filename, modelUsed) {
  const unitUpper = normalizeUnit(item?.pieceOrBundle || item?.unit || 'BUNDLE');
  const unit = ['PIECE', 'BUNDLE'].includes(unitUpper) ? unitUpper : 'UNCLEAR';
  const rawLine = [
    item?.pieceOrBundle,
    item?.dimensions,
    item?.productDescription,
    item?.orderedQty,
    item?.type,
    item?.density,
  ]
    .filter((v) => v !== undefined && v !== null && String(v).trim() !== '')
    .join(' | ');

  return {
    description: String(item?.productDescription || item?.type || '').trim(),
    size: String(item?.dimensions || '').trim(),
    density: String(item?.density || '')
      .replace(/[DP]$/i, '')
      .trim(),
    quantity:
      typeof item?.orderedQty === 'number'
        ? item.orderedQty
        : Number(item?.orderedQty || 0),
    unit,
    rawLine,
    ocr: {
      sourceFilename: filename,
      rawLine,
      modelUsed,
    },
  };
}

// Check whether a row contains enough reliable information to group.
function canGroupRow(row) {
  const description = normalizeDescription(row.description);
  const size = normalizeSize(row.size);
  const density = normalizeDensity(row.density);
  const unit = normalizeUnit(row.unit);
  const quantity = getNumericQuantity(row.quantity);

  if (!description || !size || !density || !unit) {
    return false;
  }

  if (
    ['unclear', 'unknown', 'n/a'].includes(description) ||
    ['unclear', 'unknown', 'n/a'].includes(size) ||
    ['unclear', 'unknown', 'n/a'].includes(density) ||
    ['UNCLEAR', 'UNKNOWN', 'N/A'].includes(unit)
  ) {
    return false;
  }

  if (!['PIECE', 'BUNDLE'].includes(unit)) {
    return false;
  }

  if (quantity === null) {
    return false;
  }

  return true;
}

// Create a consistent matching key for identical products.
function getGroupingKey(row) {
  return JSON.stringify([
    normalizeDescription(row.description),
    normalizeSize(row.size),
    normalizeDensity(row.density),
    normalizeUnit(row.unit),
  ]);
}

// Consolidate identical products without deleting original entries.
function groupProductRows(rows = []) {
  const groups = new Map();
  const groupedRows = [];

  for (const row of rows) {
    if (!canGroupRow(row)) {
      groupedRows.push({
        ...row,
        quantity: row.quantity,
        sources: [
          {
            filename: row.ocr?.sourceFilename || '',
            rawLine: row.rawLine || '',
            quantity: row.quantity,
          },
        ],
        sourceCount: 1,
        grouped: false,
      });

      continue;
    }

    const key = getGroupingKey(row);
    const quantity = getNumericQuantity(row.quantity);

    if (!groups.has(key)) {
      const group = {
        ...row,
        quantity: 0,
        sources: [],
        sourceCount: 0,
        grouped: true,
      };

      groups.set(key, group);
      groupedRows.push(group);
    }

    const group = groups.get(key);

    group.quantity += quantity;
    group.sources.push({
      filename: row.ocr?.sourceFilename || '',
      rawLine: row.rawLine || '',
      quantity,
    });
    group.sourceCount += 1;
  }

  return groupedRows;
}

async function runCustomSlipOcr(imageBuffer, filename) {
  const custom = await extractSlipWithCustomOcr({
    buffer: imageBuffer,
    originalname: filename,
    mimetype: 'image/jpeg',
  });

  const engineName = custom.engine || 'PaddleOCR + OpenCV + RapidFuzz';
  const rows = (custom.items || []).map((item) =>
    mapCustomItemToRow(item, filename, engineName)
  );

  return {
    filename,
    provider: 'custom',
    rawText: custom.rawText || '',
    rows,
    unmatched: Array.isArray(custom.meta?.unmatched) ? custom.meta.unmatched : [],
    modelUsed: engineName,
  };
}

async function runGeminiSlipOcr(ai, imageBuffer, filename) {
  const imagePart = await prepareImagePart(imageBuffer);
  const contents = [imagePart, OCR_PROMPT];

  try {
    const response = await withTimeout(
      ai.models.generateContent({
        model: PRIMARY_MODEL,
        contents,
      }),
      GEMINI_TIMEOUT_MS,
      `${PRIMARY_MODEL} (${filename})`
    );

    return {
      ...parseOcrJson(response.text, filename, PRIMARY_MODEL),
      provider: 'gemini',
    };
  } catch (primaryError) {
    console.error(
      `Primary OCR model failed for ${filename}:`,
      primaryError.message
    );

    const fallbackResponse = await withTimeout(
      ai.models.generateContent({
        model: FALLBACK_MODEL,
        contents,
      }),
      GEMINI_TIMEOUT_MS,
      `${FALLBACK_MODEL} (${filename})`
    );

    return {
      ...parseOcrJson(fallbackResponse.text, filename, FALLBACK_MODEL),
      provider: 'gemini',
    };
  }
}

async function runSingleSlipOcr(ai, filename, provider, fallbackToGemini) {
  try {
    const imageBuffer = await getImageBufferFromGridFS(filename);

    if (provider === 'custom') {
      try {
        return await runCustomSlipOcr(imageBuffer, filename);
      } catch (customErr) {
        console.error(
          `Custom ML OCR failed for ${filename}:`,
          customErr.message
        );
        if (!fallbackToGemini) {
          return {
            filename,
            provider: 'custom',
            rawText: '',
            rows: [],
            unmatched: [`Custom ML OCR failed: ${customErr.message}`],
            modelUsed: 'PaddleOCR + OpenCV + RapidFuzz',
          };
        }
      }
    }

    const geminiClient = ai || getAiClient();
    return await runGeminiSlipOcr(geminiClient, imageBuffer, filename);
  } catch (error) {
    console.error(`OCR failed for ${filename}:`, error);

    return {
      filename,
      provider,
      rawText: '',
      rows: [],
      unmatched: [`Image processing failed: ${error.message}`],
      modelUsed: '',
    };
  }
}

async function handleDirectExtract(req, res) {
  try {
    const provider = req.ocrConfig?.provider || 'gemini';

    let imageBuffer = req.file?.buffer;
    let filename = req.file?.originalname || 'uploaded-slip.jpg';

    if (!imageBuffer && req.body?.filename) {
      filename = String(req.body.filename);
      imageBuffer = await getImageBufferFromGridFS(filename);
    }

    if (!Buffer.isBuffer(imageBuffer) || imageBuffer.length === 0) {
      return res.status(400).json({
        message:
          'No slip image provided (upload field "image" or pass "filename")',
      });
    }

    if (provider === 'custom') {
      const custom = await extractSlipWithCustomOcr({
        buffer: imageBuffer,
        originalname: filename,
        mimetype: req.file?.mimetype || 'image/jpeg',
      });

      const engineName = custom.engine || 'PaddleOCR + OpenCV + RapidFuzz';
      const rows = (custom.items || []).map((item) =>
        mapCustomItemToRow(item, filename, engineName)
      );

      return res.json({
        provider: 'custom',
        engine: engineName,
        items: custom.items || [],
        rows,
        rawText: custom.rawText || '',
        meta: custom.meta || {},
      });
    }

    const ai = getAiClient();
    const geminiResult = await runGeminiSlipOcr(ai, imageBuffer, filename);

    return res.json({
      provider: 'gemini',
      engine: geminiResult.modelUsed || PRIMARY_MODEL,
      items: [],
      rows: geminiResult.rows || [],
      rawText: geminiResult.rawText || '',
      meta: { unmatched: geminiResult.unmatched || [] },
    });
  } catch (error) {
    console.error('Direct OCR extract error:', error);
    const status = Number(error?.statusCode) || 500;
    return res.status(status).json({
      message: error.message || 'Direct OCR extract failed',
    });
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

    const provider = req.ocrConfig?.provider || 'gemini';
    const fallbackToGemini =
      String(process.env.OCR_FALLBACK_TO_GEMINI || 'false').toLowerCase() ===
      'true';

    const ai = provider === 'gemini' || fallbackToGemini ? getAiClient() : null;

    const results = await mapWithConcurrency(
      filenames,
      OCR_CONCURRENCY,
      (filename) =>
        runSingleSlipOcr(ai, filename, provider, fallbackToGemini)
    );

    const rows = results.flatMap((result) => result.rows || []);
    const groupedRows = groupProductRows(rows);
    const unmatched = results.flatMap((result) => result.unmatched || []);
    const engine =
      results[0]?.modelUsed ||
      (provider === 'custom'
        ? 'PaddleOCR + OpenCV + RapidFuzz'
        : PRIMARY_MODEL);

    const rawText = results
      .map((result, index) =>
        result.rawText
          ? `--- Slip ${index + 1} (${result.filename}) ---\n${result.rawText}`
          : ''
      )
      .filter(Boolean)
      .join('\n\n');

    return res.json({
      provider,
      engine,
      results,
      rows,
      groupedRows,
      unmatched,
      rawText,
      summary: {
        totalSlips: results.length,
        totalOriginalRows: rows.length,
        totalGroupedRows: groupedRows.length,
        successfullyProcessedSlips: results.filter(
          (result) => result.rows.length > 0
        ).length,
        failedSlips: results.filter((result) =>
          result.unmatched.some((item) =>
            String(item).startsWith('Image processing failed:')
          )
        ).length,
      },
    });
  } catch (error) {
    console.error('OCR processing error:', error);
    const status = Number(error?.statusCode) || 500;
    return res.status(status).json({
      message: error.message || 'OCR processing failed',
    });
  }
}

router.post(
  '/extract',
  attachOcrProvider,
  upload.single('image'),
  handleDirectExtract
);
router.post('/process', attachOcrProvider, handleOcrProcess);
router.post('/', attachOcrProvider, handleOcrProcess);

export default router;