import sharp from 'sharp';
import { GoogleGenAI } from '@google/genai';

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const PRIMARY_MODEL = process.env.GEMINI_OCR_MODEL || 'gemini-3.5-flash-lite';
const FALLBACK_MODEL = process.env.GEMINI_OCR_FALLBACK_MODEL || 'gemini-3.8-flash';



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




const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function callWithRetry(model, imageBase64, attempts = 2) {
  let lastError;
  for (let i = 0; i < attempts; i++) {
    try {
      return await ai.models.generateContent({
        model,
        contents: [
          {
            inlineData: {
              mimeType: 'image/jpeg',
              data: imageBase64,
            },
          },
          OCR_PROMPT,
        ],
      });
    } catch (err) {
      lastError = err;
      const msg = String(err?.message || '');
      const transient = msg.includes('503') || msg.includes('429') || msg.includes('UNAVAILABLE');
      if (!transient || i === attempts - 1) throw err;
      await sleep(1200 * (i + 1));
    }
  }
  throw lastError;
}

export async function recognizeImage(filePath) {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is missing in backend .env');
  }

  const imageBuffer = await sharp(filePath)
    .rotate()
    .jpeg({ quality: 92 })
    .toBuffer();
  const imageBase64 = imageBuffer.toString('base64');

  let response;
  try {
    response = await callWithRetry(PRIMARY_MODEL, imageBase64, 2);
  } catch (primaryErr) {
    if (!FALLBACK_MODEL || FALLBACK_MODEL === PRIMARY_MODEL) throw primaryErr;
    response = await callWithRetry(FALLBACK_MODEL, imageBase64, 2);
  }

  const text = (response.text || '').trim();
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => ({
      text: line,
      confidence: null,
    }));

  return {
    text,
    confidence: null,
    lines,
  };
}