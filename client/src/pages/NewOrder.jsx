import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import OcrResultPanel from '../components/OcrResultPanel';
import { useAuth } from '../context/AuthContext';

const MAX_IMAGES = 10;
const MAX_FILE_SIZE_MB = 15;
const ADMIN_OCR_STORAGE_KEY = 'oms_admin_ocr_provider';

const ALLOWED_UNITS = ['Piece', 'Bundle', 'Box', 'Roll'];
const CATEGORY_OPTIONS = ['Foam', 'Mattress', 'Pillow', 'Cover', 'Other'];

const ML_FIELDS = [
  'description',
  'size',
  'density',
  'quantity',
  'unit',
  'category',
];

const INCH_TO_M = 0.0254;
const DEFAULT_FOAM_THICKNESS_IN = 1;

const inputClass =
  'w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-800 outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:focus:border-indigo-400 dark:focus:ring-indigo-400/10';

const labelClass =
  'mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400';

const buttonClass =
  'inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800';

const primaryButtonClass =
  'inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-xs font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40';

const panelClass =
  'rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950';

function getStoredOcrProvider() {
  try {
    const saved = window.localStorage.getItem(ADMIN_OCR_STORAGE_KEY);
    if (saved === 'custom' || saved === 'gemini') return saved;
  } catch {
    // Ignore storage read errors
  }
  return '';
}

function getRowSourceBadge(row, activeProvider = '') {
  if (row?.isManual || row?.mlUserEdited) {
    return {
      label: 'MANUAL',
      className:
        'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
    };
  }

  const provider = String(
    row?.ocr?.provider || activeProvider || ''
  ).toLowerCase();
  const modelUsed = String(row?.ocr?.modelUsed || '').toLowerCase();

  if (provider === 'custom' || modelUsed.includes('paddle')) {
    return {
      label: 'CUSTOM ML',
      className:
        'bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300',
    };
  }

  return {
    label: 'AI · GEMINI',
    className:
      'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
  };
}

async function compressSlipImageForUpload(file) {
  if (!file || !file.type.startsWith('image/') || file.size < 350 * 1024) {
    return file;
  }

  try {
    const bitmap = await createImageBitmap(file);
    const maxDim = 1280;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close?.();
      return file;
    }

    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();

    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.78)
    );

    if (!blob || blob.size >= file.size) {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'slip';
    return new File([blob], `${baseName}.jpg`, {
      type: 'image/jpeg',
      lastModified: file.lastModified,
    });
  } catch {
    return file;
  }
}

async function parseJsonSafe(res) {
  const text = await res.text();

  if (!text) return {};

  try {
    return JSON.parse(text);
  } catch {
    return { message: text };
  }
}

function getLocalDate() {
  const date = new Date();

  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

function tryParseJsonString(value) {
  if (typeof value !== 'string') return null;

  const cleaned = value
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  if (!cleaned) return null;

  try {
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}

function normalizeUnit(unit) {
  const raw = String(unit || 'Piece').trim().toLowerCase();

  if (['piece', 'pc', 'pcs'].includes(raw)) return 'Piece';
  if (['bundle', 'bdl', 'bd'].includes(raw)) return 'Bundle';
  if (['box', 'boxes'].includes(raw)) return 'Box';
  if (['roll', 'rolls'].includes(raw)) return 'Roll';

  return 'Piece';
}

function normalizeDeliveryStatus(status, dispatchedQty = 0, quantity = 0) {
  const raw = String(status || '').trim().toLowerCase();

  if (['delivered', 'completed', 'dispatched'].includes(raw)) {
    return 'delivered';
  }

  if (['partial', 'partially_delivered'].includes(raw)) {
    return 'partial';
  }

  if (raw === 'pending') return 'pending';
  if (quantity > 0 && dispatchedQty >= quantity) return 'delivered';
  if (dispatchedQty > 0) return 'partial';

  return 'pending';
}

function normalizeRateSource(source, rate = 0) {
  const raw = String(source || '').trim().toLowerCase().replace(/_/g, '-');

  if (raw === 'manual') return 'manual';
  if (raw === 'rate-master') return 'rate-master';
  if (raw === 'none') return 'none';

  return Number(rate) > 0 ? 'rate-master' : 'none';
}

function normalizeRateBasis(value) {
  const raw = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

  if (
    ['per_kg', 'kg', 'perkg', 'per_kilogram', 'kilogram'].includes(raw)
  ) {
    return 'per_kg';
  }

  if (
    [
      'per_piece',
      'piece',
      'per_unit',
      'unit',
      'per_item',
      'item',
      'quantity',
      'qty',
    ].includes(raw)
  ) {
    return 'per_piece';
  }

  if (['per_bundle', 'bundle'].includes(raw)) return 'per_bundle';
  if (['per_box', 'box'].includes(raw)) return 'per_box';
  if (['per_roll', 'roll'].includes(raw)) return 'per_roll';

  return '';
}

function normalizeMatchText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function extractRateValue(item) {
  const candidates = [
    item?.rate,
    item?.price,
    item?.unitPrice,
    item?.unitRate,
    item?.kgRate,
    item?.perKgRate,
    item?.amount,
  ];

  for (const value of candidates) {
    const number = Number(value);

    if (Number.isFinite(number) && number > 0) {
      return number;
    }
  }

  return 0;
}

function getRateBasis(item) {
  return normalizeRateBasis(
    item?.rateBasis ||
      item?.rate_basis ||
      item?.rateType ||
      item?.rate_type ||
      item?.basis ||
      item?.unitType ||
      item?.unit_type
  );
}

function unitToMeters(unit) {
  const normalized = String(unit || '').toLowerCase();

  if (normalized === 'mm') return 0.001;
  if (normalized === 'cm') return 0.01;
  if (['m', 'meter', 'meters', 'metre', 'metres'].includes(normalized)) {
    return 1;
  }
  if (['ft', 'feet', 'foot', "'"].includes(normalized)) return 0.3048;

  return INCH_TO_M;
}

function normalizeDimensionUnit(unit) {
  const raw = String(unit || '').toLowerCase();

  if (/^millimet/.test(raw) || raw === 'mm') return 'mm';
  if (/^centimet/.test(raw) || raw === 'cm') return 'cm';
  if (/^met(er|re)/.test(raw) || raw === 'm') return 'm';
  if (['feet', 'foot', 'ft', "'"].includes(raw)) return 'ft';
  if (['inches', 'inch', 'in', '"'].includes(raw)) return 'in';

  return '';
}

function parseDimensionsToMeters(sizeStr) {
  const raw = String(sizeStr || '').toLowerCase().trim();

  if (!raw) return null;

  const normalized = raw
    .replace(/[″”]/g, '"')
    .replace(/[′’]/g, "'")
    .replace(/[×*]/g, 'x')
    .replace(/\s+/g, ' ');

  const matches = [
    ...normalized.matchAll(
      /(\d+(?:\.\d+)?)\s*(millimeters?|millimetres?|mm|centimeters?|centimetres?|cm|meters?|metres?|m|feet|foot|ft|inches|inch|in|["'])?/gi
    ),
  ];

  if (matches.length < 2) return null;

  const values = matches.slice(0, 3).map((match) => ({
    value: Number(match[1]),
    unit: normalizeDimensionUnit(match[2]),
  }));

  if (values.some((item) => !Number.isFinite(item.value) || item.value <= 0)) {
    return null;
  }

  const inferredUnit =
    values.some((item) => item.unit === 'mm')
      ? 'mm'
      : values.some((item) => item.unit === 'cm')
        ? 'cm'
        : values.some((item) => item.unit === 'm')
          ? 'm'
          : values.some((item) => item.unit === 'ft')
            ? 'ft'
            : values.some((item) => item.unit === 'in')
              ? 'in'
              : values.length >= 3 &&
                  Math.max(...values.map((item) => item.value)) > 150
                ? 'mm'
                : 'in';

  const meters = values.map((item) => {
    const unit = item.unit || inferredUnit;
    return item.value * unitToMeters(unit);
  });

  return {
    l: meters[0],
    w: meters[1],
    h: meters[2] || DEFAULT_FOAM_THICKNESS_IN * INCH_TO_M,
  };
}

function calculateFoamMetrics(row) {
  if (row.category !== 'Foam') {
    return {
      weightPerUnitKg: 0,
      totalWeightKg: 0,
      hasWeight: false,
    };
  }

  const quantity = Math.max(Number(row.quantity) || 0, 0);
  const density = Number(
    String(row.density || '').replace(/[^0-9.]/g, '')
  );
  const dimensions = parseDimensionsToMeters(row.size);

  if (!dimensions || !Number.isFinite(density) || density <= 0) {
    return {
      weightPerUnitKg: 0,
      totalWeightKg: 0,
      hasWeight: false,
    };
  }

  const volume = dimensions.l * dimensions.w * dimensions.h;
  const weightPerUnitKg = volume * density;
  const totalWeightKg = weightPerUnitKg * quantity;

  return {
    weightPerUnitKg: Number(weightPerUnitKg.toFixed(3)),
    totalWeightKg: Number(totalWeightKg.toFixed(3)),
    hasWeight: totalWeightKg > 0,
  };
}

function findMatchingRate(row, rateList = [], activeVendorId = '') {
  if (!Array.isArray(rateList) || !rateList.length) return null;

  const targetDesc = normalizeMatchText(row.description);
  const targetDensity = normalizeMatchText(row.density).replace(/^0+/, '');
  const targetCategory = normalizeMatchText(row.category);
  const targetVendor = String(activeVendorId || '').trim().toUpperCase();

  let bestMatch = null;
  let bestScore = 0;

  for (const item of rateList) {
    const rate = extractRateValue(item);

    if (rate <= 0) continue;

    const itemDesc = normalizeMatchText(
      item.description || item.name || item.productName || item.title
    );
    const itemDensity = normalizeMatchText(item.density).replace(/^0+/, '');
    const itemCategory = normalizeMatchText(item.category);

    let score = 0;

    if (targetDesc && itemDesc) {
      if (targetDesc === itemDesc) score += 50;
      else if (
        itemDesc.includes(targetDesc) ||
        targetDesc.includes(itemDesc)
      ) {
        score += 35;
      } else {
        const words = targetDesc.split(' ').filter((w) => w.length > 2);
        if (words.some((w) => itemDesc.includes(w))) score += 18;
      }
    }

    if (targetDensity && itemDensity && targetDensity === itemDensity) {
      score += 25;
    }

    if (targetCategory && itemCategory && targetCategory === itemCategory) {
      score += 10;
    }

    if (!score) continue;

    const itemVendor = String(
      item.vendorId || item.vendorCode || item.vendor || ''
    )
      .trim()
      .toUpperCase();

    if (targetVendor && itemVendor === targetVendor) score += 20;
    if (targetVendor && itemVendor && itemVendor !== targetVendor) score -= 15;

    if (score > bestScore) {
      bestScore = score;

      bestMatch = {
        ...item,
        rate,
        rateBasis: getRateBasis(item),
      };
    }
  }

  return bestScore >= 18 ? bestMatch : null;
}

function calculateRowPricing(
  row,
  rateList = [],
  activeVendorId = '',
  forceLookup = false
) {
  const quantity = Math.max(Number(row.quantity) || 0, 0);
  const currentSource = normalizeRateSource(row.rateSource, row.rate);
  const foamMetrics = calculateFoamMetrics(row);

  let rate = Number(row.rate) || 0;
  let rateSource = currentSource;
  let rateMasterId = row.rateMasterId || null;
  let rateRef = row.rateRef || null;
  let rateBasis = normalizeRateBasis(row.rateBasis);

  if (currentSource !== 'manual' || forceLookup) {
    const match = findMatchingRate(row, rateList, activeVendorId);

    if (match) {
      rate = match.rate;
      rateSource = 'rate-master';
      rateMasterId = match._id || match.id || null;
      rateRef = match._id || match.id || null;
      rateBasis = match.rateBasis || '';
    } else if (forceLookup) {
      rate = 0;
      rateSource = 'none';
      rateMasterId = null;
      rateRef = null;
      rateBasis = '';
    }
  }

  const effectiveBasis =
    rateBasis ||
    (row.category === 'Foam' && foamMetrics.hasWeight
      ? 'per_kg'
      : 'per_piece');

  let chargeQuantity = quantity;

  if (effectiveBasis === 'per_kg') {
    chargeQuantity = foamMetrics.hasWeight
      ? foamMetrics.totalWeightKg
      : 0;
  } else if (effectiveBasis === 'per_bundle') {
    chargeQuantity = row.unit === 'Bundle' ? quantity : 0;
  } else if (effectiveBasis === 'per_box') {
    chargeQuantity = row.unit === 'Box' ? quantity : 0;
  } else if (effectiveBasis === 'per_roll') {
    chargeQuantity = row.unit === 'Roll' ? quantity : 0;
  }

  return {
    ...row,
    density: row.category === 'Foam' ? row.density || '' : '',
    weightKg: foamMetrics.totalWeightKg,
    rate,
    rateBasis: effectiveBasis,
    rateSource,
    rateMasterId,
    rateRef,
    totalPrice: Number((chargeQuantity * rate).toFixed(2)),
  };
}

function buildSlipImageUrl(image, apiBase = '') {
  if (!image) return '';

  const base = String(apiBase || '').trim().replace(/\/+$/, '');

  if (typeof image === 'string') {
    if (/^https?:\/\//i.test(image)) return image;
    if (image.startsWith('/api/uploads/')) return `${base}${image}`;
    return `${base}/api/uploads/${encodeURIComponent(image.replace(/^\/+/, ''))}`;
  }

  if (image.url) {
    if (/^https?:\/\//i.test(image.url)) return image.url;
    return `${base}${image.url.startsWith('/') ? '' : '/'}${image.url}`;
  }

  if (image.path && String(image.path).startsWith('/api/uploads/')) {
    return `${base}${image.path}`;
  }

  const filename = image.filename || image.name || '';

  return filename
    ? `${base}/api/uploads/${encodeURIComponent(filename)}`
    : '';
}

function normalizeUploadedImage(image, apiBase = '') {
  if (typeof image === 'string') {
    return {
      filename: image,
      originalName: image,
      url: buildSlipImageUrl(image, apiBase),
    };
  }

  const filename = image?.filename || image?.name || '';

  return {
    ...image,
    filename,
    originalName: image?.originalName || filename,
    url: buildSlipImageUrl(image, apiBase),
  };
}

function normalizeRow(row = {}, index = 0) {
  const category = CATEGORY_OPTIONS.includes(
    String(row.category || '').trim()
  )
    ? String(row.category).trim()
    : 'Foam';

  const description = String(
    row.description ??
      row.productDescription ??
      row.product_description ??
      row.name ??
      row.productName ??
      row.itemName ??
      row.product ??
      row.item ??
      row.title ??
      row.rawLine ??
      ''
  ).trim();

  const size = String(
    row.size ??
      row.dimensions ??
      row.dimension ??
      row.measurement ??
      ''
  ).trim();

  const density =
    category === 'Foam'
      ? String(
          row.density ??
            row.foamDensity ??
            row.foam_density ??
            ''
        )
          .replace(/[dDpP]$/i, '')
          .trim()
      : '';

  const rawQuantity =
    row.quantity ??
    row.orderedQty ??
    row.ordered_qty ??
    row.orderedQuantity ??
    row.ordered_quantity ??
    row.qty ??
    row.qtyOrdered ??
    row.piece ??
    row.pieces ??
    1;

  const parsedQuantity = Number(rawQuantity);
  const quantity = Number.isFinite(parsedQuantity) ? parsedQuantity : 1;

  const parsedRate = Number(row.rate ?? row.unitPrice ?? row.price ?? 0);
  const rate =
    Number.isFinite(parsedRate) && parsedRate >= 0 ? parsedRate : 0;

  const parsedDispatched = Number(
    row.dispatchedQty ?? row.dispatched_qty ?? row.dispatched ?? 0
  );

  const dispatchedQty =
    Number.isFinite(parsedDispatched) && parsedDispatched >= 0
      ? parsedDispatched
      : 0;

  return {
    id:
      row.id ||
      row._id ||
      `row-${index}-${Date.now()}-${Math.random()}`,
    description,
    size,
    density,
    quantity,
    dispatchedQty,
    weightKg: 0,
    unit: normalizeUnit(row.unit ?? row.pieceType ?? 'Piece'),
    deliveryStatus: normalizeDeliveryStatus(
      row.deliveryStatus ?? row.delivery_status,
      dispatchedQty,
      quantity
    ),
    category,
    rate,
    rateText: row.rateText ? String(row.rateText) : '',
    rateBasis: normalizeRateBasis(row.rateBasis) || '',
    totalPrice: 0,
    rateMasterId: row.rateMasterId || null,
    rateRef: row.rateRef || null,
    rateSource: normalizeRateSource(row.rateSource, rate),
    flags: Array.isArray(row.flags) ? row.flags : [],
    ocr: row.ocr || null,
    ocrOriginal: null,
    mlMatch: null,
    isManual: Boolean(row.isManual),
    mlUserEdited: Boolean(row.mlUserEdited),
    mlUserEditedFields: Array.isArray(row.mlUserEditedFields)
      ? row.mlUserEditedFields
      : [],
  };
}

function looksLikeLineItem(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;

  return [
    'description',
    'productDescription',
    'product_description',
    'name',
    'productName',
    'itemName',
    'product',
    'item',
    'title',
    'rawLine',
    'size',
    'dimensions',
    'dimension',
    'density',
    'quantity',
    'orderedQty',
    'ordered_qty',
    'orderedQuantity',
    'qty',
  ].some((key) => Object.prototype.hasOwnProperty.call(obj, key));
}

function collectRowArrays(node, output = [], depth = 0, visited = new WeakSet()) {
  if (!node || depth > 10) return output;

  if (typeof node === 'string') {
    const parsed = tryParseJsonString(node);

    if (parsed !== null) {
      collectRowArrays(parsed, output, depth + 1, visited);
    }

    return output;
  }

  if (typeof node !== 'object' || visited.has(node)) return output;

  visited.add(node);

  if (Array.isArray(node)) {
    const validRows = node.filter(looksLikeLineItem);

    if (validRows.length) output.push(validRows);

    node.forEach((item) =>
      collectRowArrays(item, output, depth + 1, visited)
    );

    return output;
  }

  Object.values(node).forEach((value) => {
    if (value && typeof value === 'object') {
      collectRowArrays(value, output, depth + 1, visited);
    } else if (typeof value === 'string') {
      const parsed = tryParseJsonString(value);

      if (parsed !== null) {
        collectRowArrays(parsed, output, depth + 1, visited);
      }
    }
  });

  return output;
}

function parseRowsFromRawText(rawText) {
  if (!rawText || typeof rawText !== 'string') return [];

  return rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .filter(
      (line) =>
        !/^---\s*slip/i.test(line) &&
        !/^description\s*\|/i.test(line) &&
        !/^[-|:\s]+$/.test(line)
    )
    .map((line) => line.split('|').map((part) => part.trim()))
    .filter((parts) => parts.length >= 4)
    .map((parts) => ({
      description: parts[0] || '',
      size: parts[1] || '',
      density: parts[2] || '',
      quantity: Number(parts[3]),
      unit: parts[4] || 'Piece',
    }))
    .filter(
      (row) =>
        (row.description || row.size) &&
        Number.isFinite(row.quantity)
    );
}

function extractRawText(ocrData, resultsList) {
  const directText =
    ocrData?.rawText ||
    ocrData?.data?.rawText ||
    ocrData?.text ||
    ocrData?.data?.text ||
    '';

  if (directText) return String(directText);

  return resultsList
    .map((result, index) => {
      const text =
        result?.rawText ||
        result?.text ||
        result?.transcription ||
        '';

      return text
        ? `--- Slip ${index + 1} (${result.filename || ''}) ---\n${text}`
        : '';
    })
    .filter(Boolean)
    .join('\n\n');
}

function extractRawRowsFromOcr(ocrData, resultsList, rawText) {
  const arrays = [];

  if (Array.isArray(resultsList) && resultsList.length) {
    collectRowArrays(resultsList, arrays);
  }

  if (!arrays.length) {
    collectRowArrays(ocrData, arrays);
  }

  const structuredRows = arrays.flat();

  return structuredRows.length
    ? structuredRows
    : parseRowsFromRawText(rawText);
}

function getPredictionValue(value) {
  if (value === undefined || value === null || value === '') return null;

  if (typeof value === 'object') {
    const predictedValue =
      value.value ??
      value.suggestion ??
      value.prediction ??
      value.corrected ??
      '';

    if (predictedValue === '') return null;

    return {
      value: predictedValue,
      confidence: Number(value.confidence) || 0,
      source: value.source || '',
    };
  }

  return {
    value,
    confidence: 0,
    source: '',
  };
}

async function applyMlCorrections(
  targetRows,
  activeVendorId,
  rateList,
  authFetch
) {
  if (!Array.isArray(targetRows) || !targetRows.length) {
    return targetRows;
  }

  const withOriginals = targetRows.map((row) => ({
    ...row,
    ocrOriginal: row.ocrOriginal || {
      description: row.description || '',
      size: row.size || '',
      density: row.density || '',
      quantity: Number(row.quantity) || 1,
      unit: row.unit || 'Piece',
      category: row.category || 'Foam',
    },
  }));

  try {
    const response = await authFetch('/api/ml/correct', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        vendorId: activeVendorId || '',
        rows: withOriginals.map((row) => row.ocrOriginal),
      }),
    });

    if (!response.ok) return withOriginals;

    const data = await parseJsonSafe(response);
    const predictions = Array.isArray(data?.predictions)
      ? data.predictions
      : [];
    const responseRows = Array.isArray(data?.rows) ? data.rows : [];

    return withOriginals.map((row, index) => {
      const prediction = predictions[index];
      const fallbackRow = responseRows[index];

      if (!prediction && !fallbackRow) return row;

      const candidateObj =
        prediction?.candidate && typeof prediction.candidate === 'object'
          ? prediction.candidate
          : fallbackRow?.matchedCandidate &&
              typeof fallbackRow.matchedCandidate === 'object'
            ? fallbackRow.matchedCandidate
            : null;

      const correctedObj =
        fallbackRow?.corrected && typeof fallbackRow.corrected === 'object'
          ? fallbackRow.corrected
          : null;

      const sourcePredictions =
        prediction?.predictions && typeof prediction.predictions === 'object'
          ? prediction.predictions
          : prediction?.suggestions &&
              typeof prediction.suggestions === 'object'
            ? prediction.suggestions
            : prediction || {};

      const updates = {};
      const appliedFields = [];

      for (const field of ML_FIELDS) {
        let candidate = getPredictionValue(sourcePredictions[field]);

        if (!candidate && prediction?.matched && candidateObj?.[field]) {
          candidate = {
            value: candidateObj[field],
            confidence:
              Number(prediction?.score ?? prediction?.confidence) || 0,
            source: candidateObj.source || prediction?.source || 'ml',
          };
        }

        if (!candidate && prediction?.matched && correctedObj?.[field]) {
          candidate = {
            value: correctedObj[field],
            confidence:
              Number(prediction?.score ?? prediction?.confidence) || 0,
            source: prediction?.source || 'ml',
          };
        }

        if (!candidate) continue;

        let predictedValue = candidate.value;

        if (field === 'quantity') {
          predictedValue = Number(predictedValue);

          if (!Number.isFinite(predictedValue) || predictedValue <= 0) {
            continue;
          }
        } else if (field === 'unit') {
          predictedValue = normalizeUnit(predictedValue);
        } else if (field === 'category') {
          const matched = CATEGORY_OPTIONS.find(
            (category) =>
              category.toLowerCase() ===
              String(predictedValue).trim().toLowerCase()
          );

          if (!matched) continue;

          predictedValue = matched;
        } else {
          predictedValue = String(predictedValue).trim();

          if (!predictedValue) continue;
        }

        updates[field] = predictedValue;
        appliedFields.push(field);
      }

      const category = updates.category ?? row.category;

      if (category !== 'Foam') {
        updates.density = '';

        const densityIndex = appliedFields.indexOf('density');

        if (densityIndex !== -1) appliedFields.splice(densityIndex, 1);
      }

      const isMatched =
        Boolean(prediction?.matched || fallbackRow?.matched) ||
        appliedFields.length > 0;

      const updated = {
        ...row,
        ...updates,
        category,
        density: category === 'Foam' ? updates.density ?? row.density : '',
        mlMatch: {
          matched: isMatched,
          source:
            prediction?.source ||
            candidateObj?.source ||
            fallbackRow?.source ||
            '',
          confidence:
            Number(
              prediction?.confidence ??
                prediction?.score ??
                fallbackRow?.matchScore
            ) || 0,
          appliedFields,
        },
      };

      return calculateRowPricing(updated, rateList, activeVendorId, true);
    });
  } catch (error) {
    console.warn('ML correction request failed:', error);
    return withOriginals;
  }
}

function getFileValidationError(file) {
  if (!file.type.startsWith('image/')) {
    return `${file.name} is not an image file.`;
  }

  if (file.size > MAX_FILE_SIZE_MB * 1024 * 1024) {
    return `${file.name} exceeds the ${MAX_FILE_SIZE_MB} MB file-size limit.`;
  }

  return '';
}

function formatCurrency(value) {
  return `₹${Number(value || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatFileSize(bytes) {
  const size = Number(bytes) || 0;

  if (size < 1024 * 1024) {
    return `${(size / 1024).toFixed(0)} KB`;
  }

  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function StatCard({ label, value, detail, icon, accent = 'indigo' }) {
  const accents = {
    indigo:
      'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300',
    emerald:
      'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-300',
    amber:
      'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-300',
    slate:
      'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-950">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
            {label}
          </p>
          <p className="mt-2 text-2xl font-black tracking-tight text-slate-900 dark:text-white">
            {value}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {detail}
          </p>
        </div>

        <span
          className={`flex h-10 w-10 items-center justify-center rounded-xl text-lg ${accents[accent]}`}
        >
          {icon}
        </span>
      </div>
    </div>
  );
}

export default function NewOrder() {
  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const uploadedImagesRef = useRef([]);

  const { isAdmin, authFetch, apiBase = '' } = useAuth();

  const [vendors, setVendors] = useState([]);
  const [rates, setRates] = useState([]);
  const [vendorId, setVendorId] = useState('');

  const [orderDate, setOrderDate] = useState(getLocalDate);
  const [notes, setNotes] = useState('');

  const [files, setFiles] = useState([]);
  const [uploadedImages, setUploadedImages] = useState([]);
  const [ocrResults, setOcrResults] = useState([]);
  const [activeOcrProvider, setActiveOcrProvider] = useState(
    getStoredOcrProvider
  );
  const [rows, setRows] = useState([]);
  const [unmatched, setUnmatched] = useState([]);
  const [rawText, setRawText] = useState('');

  const [uploading, setUploading] = useState(false);
  const [runningOcr, setRunningOcr] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [showSaveReview, setShowSaveReview] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);

  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [showRawText, setShowRawText] = useState(false);

  const busy = uploading || runningOcr || savingOrder;

  useEffect(() => {
    uploadedImagesRef.current = uploadedImages;
  }, [uploadedImages]);

  useEffect(() => {
    const syncProvider = () => {
      const stored = getStoredOcrProvider();
      if (stored) setActiveOcrProvider(stored);
    };
    window.addEventListener('storage', syncProvider);
    return () => window.removeEventListener('storage', syncProvider);
  }, []);

  const deleteTemporaryImages = useCallback(
    async (images) => {
      const list = Array.isArray(images) ? images : [];

      await Promise.all(
        list.map(async (image) => {
          const id =
            typeof image === 'string'
              ? image
              : image?.filename || image?.gridFsId;

          if (!id) return;

          try {
            const response = await authFetch(
              `/api/uploads/${encodeURIComponent(id)}`,
              { method: 'DELETE' }
            );

            if (
              !response.ok &&
              response.status !== 404 &&
              response.status !== 409
            ) {
              console.warn('Temporary image cleanup failed:', id);
            }
          } catch (cleanupError) {
            console.warn('Temporary image cleanup failed:', cleanupError);
          }
        })
      );
    },
    [authFetch]
  );

  useEffect(() => {
    let active = true;

    async function loadData() {
      try {
        const [vendorResponse, rateResponse] = await Promise.all([
          authFetch('/api/vendors?limit=500'),
          authFetch('/api/rates?limit=500'),
        ]);

        if (vendorResponse.ok) {
          const data = await parseJsonSafe(vendorResponse);
          const list = Array.isArray(data)
            ? data
            : data.vendors || data.items || [];

          if (active) {
            setVendors(list);

            if (list.length) {
              setVendorId((previous) =>
                previous || list[0].vendorId || list[0]._id || ''
              );
            }
          }
        }

        if (rateResponse.ok) {
          const data = await parseJsonSafe(rateResponse);
          const list = Array.isArray(data)
            ? data
            : data.items || data.rates || [];

          if (active) setRates(list);
        }
      } catch (loadError) {
        console.warn('Initial order data could not be loaded:', loadError);
      }
    }

    loadData();

    return () => {
      active = false;
    };
  }, [authFetch]);

  const selectedVendor = useMemo(
    () =>
      vendors.find(
        (vendor) =>
          String(vendor.vendorId || vendor._id) === String(vendorId)
      ) || null,
    [vendors, vendorId]
  );

  const orderSummary = useMemo(() => {
    const totalQuantity = rows.reduce(
      (sum, row) => sum + (Number(row.quantity) || 0),
      0
    );

    const totalWeightKg = rows.reduce(
      (sum, row) => sum + (Number(row.weightKg) || 0),
      0
    );

    const dispatchedQuantity = rows.reduce(
      (sum, row) => sum + (Number(row.dispatchedQty) || 0),
      0
    );

    const orderValue = rows.reduce(
      (sum, row) => sum + (Number(row.totalPrice) || 0),
      0
    );

    return {
      totalQuantity,
      totalWeightKg: Number(totalWeightKg.toFixed(3)),
      dispatchedQuantity,
      orderValue: Number(orderValue.toFixed(2)),
    };
  }, [rows]);

  const filteredRows = useMemo(() => {
    const query = search.trim().toLowerCase();

    return rows
      .map((row, index) => ({ row, index }))
      .filter(({ row }) => {
        const matchesSearch =
          !query ||
          `${row.description} ${row.size} ${row.density}`
            .toLowerCase()
            .includes(query);

        const matchesCategory =
          categoryFilter === 'All' || row.category === categoryFilter;

        return matchesSearch && matchesCategory;
      });
  }, [rows, search, categoryFilter]);

  const hasDraftData =
    rows.length > 0 ||
    files.length > 0 ||
    uploadedImages.length > 0 ||
    ocrResults.length > 0 ||
    notes.trim().length > 0;

  const hasSlipPreview =
    ocrResults.length > 0 ||
    uploadedImages.length > 0 ||
    unmatched.length > 0;

  const resetFileInputs = () => {
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
  };

  const handleClearFiles = () => {
    setFiles([]);
    resetFileInputs();
  };

  const handleRemoveSelectedFile = (index) => {
    setFiles((previous) => previous.filter((_, i) => i !== index));
    resetFileInputs();
  };

  const handleClearForm = async () => {
    if (busy) return;

    const imagesToDelete = [...uploadedImagesRef.current];

    uploadedImagesRef.current = [];
    setUploadedImages([]);

    await deleteTemporaryImages(imagesToDelete);

    setError('');
    setStatusMessage('');
    setOrderDate(getLocalDate());
    setNotes('');
    setFiles([]);
    setOcrResults([]);
    setRows([]);
    setUnmatched([]);
    setRawText('');
    setSearch('');
    setCategoryFilter('All');
    setShowRawText(false);

    resetFileInputs();
  };

  const handleFileChange = (event) => {
    setError('');
    setStatusMessage('');

    const picked = Array.from(event.target.files || []);

    const invalid = picked.map(getFileValidationError).find(Boolean);

    if (invalid) {
      setError(invalid);
      resetFileInputs();
      return;
    }

    const combined = [...files];

    picked.forEach((file) => {
      const duplicate = combined.some(
        (existing) =>
          existing.name === file.name &&
          existing.size === file.size &&
          existing.lastModified === file.lastModified
      );

      if (!duplicate) combined.push(file);
    });

    if (combined.length > MAX_IMAGES) {
      setError(`You can select a maximum of ${MAX_IMAGES} images.`);
    }

    setFiles(combined.slice(0, MAX_IMAGES));
    resetFileInputs();
  };

  const handleCameraCapture = (event) => {
    const captured = Array.from(event.target.files || []);

    if (!captured.length) return;

    const invalid = captured.map(getFileValidationError).find(Boolean);

    if (invalid) {
      setError(invalid);
      resetFileInputs();
      return;
    }

    setFiles((previous) => {
      const combined = [...previous];

      captured.forEach((file) => {
        const duplicate = combined.some(
          (existing) =>
            existing.name === file.name &&
            existing.size === file.size &&
            existing.lastModified === file.lastModified
        );

        if (!duplicate) combined.push(file);
      });

      if (combined.length > MAX_IMAGES) {
        setError(`You can select a maximum of ${MAX_IMAGES} images.`);
      }

      return combined.slice(0, MAX_IMAGES);
    });

    resetFileInputs();
  };

  const runOcrForFilenames = useCallback(
    async (filenames, activeVendorId) => {
      const preferredProvider =
        getStoredOcrProvider() || activeOcrProvider || '';
      const payload = JSON.stringify({
        filenames: filenames.slice(0, MAX_IMAGES),
        vendorId: activeVendorId || undefined,
        ...(preferredProvider ? { ocrProvider: preferredProvider } : {}),
      });

      const headers = {
        'Content-Type': 'application/json',
        ...(preferredProvider ? { 'x-ocr-provider': preferredProvider } : {}),
      };

      let response = await authFetch('/api/ocr/process', {
        method: 'POST',
        headers,
        body: payload,
      });

      if (response.status === 404) {
        response = await authFetch('/api/ocr', {
          method: 'POST',
          headers,
          body: payload,
        });
      }

      const data = await parseJsonSafe(response);

      if (!response.ok) {
        throw new Error(
          data.error || data.message || `OCR failed (${response.status})`
        );
      }

      return data;
    },
    [activeOcrProvider, authFetch]
  );

  const handleUploadAndOcr = async (event) => {
    event?.preventDefault?.();

    setError('');
    setStatusMessage('');

    const batchFiles = files.slice(0, MAX_IMAGES);

    if (!batchFiles.length) {
      setError('Select at least one order slip image first.');
      return;
    }

    const invalid = batchFiles.map(getFileValidationError).find(Boolean);

    if (invalid) {
      setError(invalid);
      return;
    }

    setUploading(true);

    let newUploadImages = [];

    try {
      const previousImages = [...uploadedImagesRef.current];

      uploadedImagesRef.current = [];
      setUploadedImages([]);

      if (previousImages.length) {
        await deleteTemporaryImages(previousImages);
      }

      const optimizedFiles = await Promise.all(
        batchFiles.map(compressSlipImageForUpload)
      );

      const formData = new FormData();

      optimizedFiles.forEach((file) => {
        formData.append('files', file);
      });

      const uploadResponse = await authFetch('/api/uploads', {
        method: 'POST',
        body: formData,
      });

      const uploadData = await parseJsonSafe(uploadResponse);

      if (!uploadResponse.ok) {
        throw new Error(
          uploadData.message ||
            uploadData.error ||
            `Upload failed (${uploadResponse.status})`
        );
      }

      const rawImages = Array.isArray(uploadData.images)
        ? uploadData.images
        : Array.isArray(uploadData.files)
          ? uploadData.files
          : Array.isArray(uploadData.uploaded)
            ? uploadData.uploaded
            : [];

      const normalizedImages = rawImages.map((image) =>
        normalizeUploadedImage(image, apiBase)
      );

      const filenames =
        Array.isArray(uploadData.filenames) && uploadData.filenames.length
          ? uploadData.filenames
          : normalizedImages.map((image) => image.filename).filter(Boolean);

      if (!filenames.length) {
        throw new Error('The server did not return any uploaded filenames.');
      }

      newUploadImages = normalizedImages.length
        ? normalizedImages
        : filenames.map((name) => normalizeUploadedImage(name, apiBase));

      uploadedImagesRef.current = newUploadImages;
      setUploadedImages(newUploadImages);

      setStatusMessage(
        `Uploaded ${filenames.length} slip image(s). Starting OCR...`
      );

      setUploading(false);
      setRunningOcr(true);

      const ocrData = await runOcrForFilenames(filenames, vendorId);

      const resolvedProvider =
        ocrData?.provider ||
        getStoredOcrProvider() ||
        activeOcrProvider ||
        'gemini';
      setActiveOcrProvider(resolvedProvider);

      const resultsList = Array.isArray(ocrData.results)
        ? ocrData.results
        : Array.isArray(ocrData.data?.results)
          ? ocrData.data.results
          : [];

      setOcrResults(resultsList);

      const combinedRawText = extractRawText(ocrData, resultsList);

      const rawRows = extractRawRowsFromOcr(
        ocrData,
        resultsList,
        combinedRawText
      );

      const initialRows = rawRows.map((row, index) =>
        calculateRowPricing(
          normalizeRow(
            {
              ...row,
              ocr: row.ocr || {
                provider: resolvedProvider,
                modelUsed: ocrData?.engine || resultsList[0]?.modelUsed || '',
              },
            },
            index
          ),
          rates,
          vendorId,
          true
        )
      );

      const combinedUnmatched = Array.isArray(ocrData.unmatched)
        ? ocrData.unmatched
        : resultsList.flatMap((result) =>
            Array.isArray(result.unmatched) ? result.unmatched : []
          );

      setRawText(combinedRawText);

      const correctedRows = await applyMlCorrections(
        initialRows,
        vendorId,
        rates,
        authFetch
      );

      setRows(correctedRows);
      setUnmatched(combinedUnmatched);

      setStatusMessage(
        `OCR completed. ${correctedRows.length} product row(s) extracted from ${filenames.length} image(s).`
      );

      if (!correctedRows.length) {
        setError('OCR completed, but no editable product rows were detected.');
      }
    } catch (uploadError) {
      if (newUploadImages.length) {
        await deleteTemporaryImages(newUploadImages);
      }

      uploadedImagesRef.current = [];
      setUploadedImages([]);

      setError(uploadError.message || 'Unable to upload or process images.');
    } finally {
      setUploading(false);
      setRunningOcr(false);
    }
  };

  const handleVendorChange = (nextVendorId) => {
    setVendorId(nextVendorId);

    setRows((previous) =>
      previous.map((row) =>
        calculateRowPricing(
          row,
          rates,
          nextVendorId,
          normalizeRateSource(row.rateSource, row.rate) !== 'manual'
        )
      )
    );
  };

  const handleRowChange = (id, field, value) => {
    setRows((previous) =>
      previous.map((row) => {
        if (row.id !== id) return row;

        const learningField = ML_FIELDS.includes(field);

        const mlUserEditedFields = learningField
          ? [...new Set([...(row.mlUserEditedFields || []), field])]
          : row.mlUserEditedFields || [];

        const shared = {
          mlUserEdited: mlUserEditedFields.length > 0,
          mlUserEditedFields,
        };

        if (['quantity', 'rate', 'dispatchedQty'].includes(field)) {
          const number = value === '' ? 0 : Number(value);
          const safeNumber =
            Number.isFinite(number) && number >= 0 ? number : 0;

          const updated = {
            ...row,
            ...shared,
            [field]: safeNumber,
          };

          if (field === 'rate') {
            updated.rateSource = 'manual';
            updated.rateMasterId = null;
            updated.rateRef = null;
          }

          updated.deliveryStatus = normalizeDeliveryStatus(
            '',
            Number(updated.dispatchedQty) || 0,
            Number(updated.quantity) || 0
          );

          return calculateRowPricing(updated, rates, vendorId, false);
        }

        if (field === 'category') {
          const updated = {
            ...row,
            ...shared,
            category: value,
            density: value === 'Foam' ? row.density : '',
          };

          return calculateRowPricing(
            updated,
            rates,
            vendorId,
            normalizeRateSource(row.rateSource, row.rate) !== 'manual'
          );
        }

        if (field === 'unit') {
          return calculateRowPricing(
            {
              ...row,
              ...shared,
              unit: normalizeUnit(value),
            },
            rates,
            vendorId,
            false
          );
        }

        if (['description', 'size', 'density'].includes(field)) {
          const updated = {
            ...row,
            ...shared,
            [field]: value,
          };

          return calculateRowPricing(
            updated,
            rates,
            vendorId,
            normalizeRateSource(row.rateSource, row.rate) !== 'manual'
          );
        }

        return {
          ...row,
          ...shared,
          [field]: value,
        };
      })
    );
  };

  const handleAddRow = () => {
    setRows((previous) => [
      ...previous,
      calculateRowPricing(
        normalizeRow(
          {
            description: '',
            size: '',
            density: '',
            quantity: 1,
            dispatchedQty: 0,
            unit: 'Piece',
            deliveryStatus: 'pending',
            rate: 0,
            rateSource: 'none',
            isManual: true,
          },
          previous.length
        ),
        rates,
        vendorId,
        false
      ),
    ]);
  };

  const handleRemoveRow = (id) => {
    setRows((previous) => previous.filter((row) => row.id !== id));
  };

  const handleRematchRate = (id) => {
    setRows((previous) =>
      previous.map((row) => {
        if (row.id !== id) return row;

        return calculateRowPricing(
          {
            ...row,
            rateSource: 'none',
            rate: 0,
            rateMasterId: null,
            rateRef: null,
            rateBasis: '',
          },
          rates,
          vendorId,
          true
        );
      })
    );
  };

  const validateRows = () => {
    const issues = [];

    rows.forEach((row, index) => {
      const number = index + 1;
      const description = String(row.description || '').trim();
      const quantity = Number(row.quantity);
      const dispatched = Number(row.dispatchedQty);
      const rate = Number(row.rate);

      if (!description) {
        issues.push(`Item ${number}: description is required.`);
      }

      if (!Number.isFinite(quantity) || quantity <= 0) {
        issues.push(`Item ${number}: quantity must be greater than zero.`);
      }

      if (!Number.isFinite(dispatched) || dispatched < 0) {
        issues.push(`Item ${number}: dispatched quantity is invalid.`);
      } else if (Number.isFinite(quantity) && dispatched > quantity) {
        issues.push(
          `Item ${number}: dispatched quantity exceeds ordered quantity.`
        );
      }

      if (!Number.isFinite(rate) || rate < 0) {
        issues.push(`Item ${number}: rate must be zero or greater.`);
      }

      if (
        row.category === 'Foam' &&
        row.density &&
        (!Number.isFinite(
          Number(String(row.density).replace(/[^0-9.]/g, ''))
        ) ||
          Number(String(row.density).replace(/[^0-9.]/g, '')) <= 0)
      ) {
        issues.push(`Item ${number}: density is invalid.`);
      }
    });

    return issues;
  };

  const handleSaveOrder = async (event) => {
    event.preventDefault();

    setError('');
    setStatusMessage('');

    if (!rows.length) {
      setError('Add or extract at least one product before saving.');
      return;
    }

    const validationIssues = validateRows();

    if (validationIssues.length) {
      setError(validationIssues.slice(0, 5).join(' '));
      return;
    }

    const validProducts = rows.map((row) => {
      const enriched = calculateRowPricing(row, rates, vendorId, false);

      const quantity = Number(enriched.quantity) || 0;
      const rate = Number(enriched.rate) || 0;
      const dispatchedQty = Number(enriched.dispatchedQty) || 0;
      const unit = normalizeUnit(enriched.unit);
      const category = String(enriched.category || 'Foam').trim();

      return {
        description: String(enriched.description || '').trim(),
        size: String(enriched.size || '').trim(),
        density:
          category === 'Foam'
            ? String(enriched.density || '').trim()
            : '',
        quantity,
        dispatchedQty,
        unit,
        deliveryStatus: normalizeDeliveryStatus(
          enriched.deliveryStatus,
          dispatchedQty,
          quantity
        ),
        category,
        rate,
        rateText: enriched.rateText || '',
        rateBasis: enriched.rateBasis || 'per_kg',
        totalPrice: Number(enriched.totalPrice || 0),
        rateMasterId: enriched.rateMasterId || null,
        rateRef: enriched.rateRef || null,
        rateSource: normalizeRateSource(enriched.rateSource, rate),
        flags: Array.isArray(enriched.flags) ? enriched.flags : [],
        ocr: enriched.ocrOriginal || enriched.ocr || undefined,
      };
    });

    setSavingOrder(true);

    try {
      const imagesForOrder = [...uploadedImagesRef.current];

      const payload = {
        vendorId: vendorId || undefined,
        vendorName:
          selectedVendor?.vendorName ||
          selectedVendor?.name ||
          (vendorId ? String(vendorId) : 'Walk-in / General'),
        orderDate,
        notes: notes.trim(),
        products: validProducts,
        images: imagesForOrder.map((image, index) => ({
          filename: image.filename,
          originalName: image.originalName || image.filename,
          mimeType: image.mimeType || 'image/jpeg',
          sizeBytes: image.sizeBytes ?? image.size ?? 0,
          fingerprint:
            String(image.fingerprint || '').trim() ||
            `${String(image.filename || 'slip').trim()}-${index}-${Date.now()}`,
          uploadedAt: image.uploadedAt || new Date(),
          url: buildSlipImageUrl(image, apiBase),
        })),
        ocrRawText: rawText,
      };

      const response = await authFetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await parseJsonSafe(response);

      if (!response.ok) {
        throw new Error(
          data.message ||
            data.error ||
            `Failed to create order (${response.status})`
        );
      }

      const correctedPairs = rows
        .filter(
          (row) =>
            row.ocrOriginal &&
            Array.isArray(row.mlUserEditedFields) &&
            row.mlUserEditedFields.length
        )
        .map((row) => {
          const original = row.ocrOriginal;
          const edited = new Set(row.mlUserEditedFields);

          const raw = {
            description: String(original.description || '').trim(),
            size: String(original.size || '').trim(),
            density: String(original.density || '').trim(),
            quantity: Number(original.quantity) || 1,
            unit: normalizeUnit(original.unit),
            category: String(original.category || 'Foam').trim(),
          };

          const corrected = {
            description: edited.has('description')
              ? String(row.description || '').trim()
              : raw.description,
            size: edited.has('size')
              ? String(row.size || '').trim()
              : raw.size,
            density:
              row.category === 'Foam' && edited.has('density')
                ? String(row.density || '').trim()
                : row.category === 'Foam'
                  ? raw.density
                  : '',
            quantity: edited.has('quantity')
              ? Number(row.quantity) || 1
              : raw.quantity,
            unit: edited.has('unit')
              ? normalizeUnit(row.unit)
              : raw.unit,
            category: edited.has('category')
              ? String(row.category || 'Foam').trim()
              : raw.category,
          };

          return { raw, corrected };
        })
        .filter(({ raw, corrected }) =>
          ML_FIELDS.some((field) => raw[field] !== corrected[field])
        );

      if (correctedPairs.length) {
        authFetch('/api/ml/feedback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            vendorId: vendorId || '',
            items: correctedPairs,
          }),
        }).catch(() => {});
      }

      const createdId =
        data.order?.orderId || data.orderId || data._id || 'saved';

      uploadedImagesRef.current = [];
      setUploadedImages([]);

      setStatusMessage(`Order ${createdId} saved successfully.`);
      setRows([]);
      setUnmatched([]);
      setRawText('');
      setOcrResults([]);
      setFiles([]);
      setNotes('');
      setSearch('');
      setCategoryFilter('All');

      resetFileInputs();
    } catch (saveError) {
      setError(
        `${saveError.message || 'Error saving order.'} Your entered data and uploaded images have been kept so you can retry.`
      );
    } finally {
      setSavingOrder(false);
    }
  };

  const getRateLabel = (row) => {
    const source = normalizeRateSource(row.rateSource, row.rate);

    if (source === 'manual') return 'MANUAL';
    if (source === 'rate-master') return 'RATE MASTER';
    if (row?.mlMatch?.matched) return 'ML MATCH';

    return 'NO MATCH';
  };

  const getRateBadgeStyle = (row) => {
    const source = normalizeRateSource(row.rateSource, row.rate);

    if (source === 'manual') {
      return 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300';
    }
    if (source === 'rate-master') {
      return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300';
    }
    if (row?.mlMatch?.matched) {
      return 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300';
    }
    return 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300';
  };

  const getRateBasisLabel = (basis) => {
    const labels = {
      per_kg: 'Per KG',
      per_piece: 'Per Piece',
      per_bundle: 'Per Bundle',
      per_box: 'Per Box',
      per_roll: 'Per Roll',
    };

    return labels[basis] || 'Per Piece';
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#080d18] dark:text-slate-100">
      <div className="mx-auto max-w-[1600px] space-y-6 p-3 pb-28 sm:p-5 lg:p-7 lg:pb-8">
        {/* HEADER - HIDDEN ON MOBILE */}
        <header className="relative hidden overflow-hidden rounded-3xl bg-slate-950 p-5 text-white shadow-xl sm:p-7 lg:block">
          <div className="pointer-events-none absolute -right-16 -top-28 h-72 w-72 rounded-full bg-indigo-500/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-32 right-1/3 h-64 w-64 rounded-full bg-blue-500/10 blur-3xl" />

          <div className="relative flex flex-col justify-between gap-6 xl:flex-row xl:items-center">
            <div>
              <div className="mb-3 flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-slate-400">
                  Order Management / Create
                </span>
              </div>

              <h1 className="text-3xl font-black tracking-tight sm:text-4xl">
                Create New Order<span className="text-indigo-400">.</span>
              </h1>

              <p className="mt-2 max-w-xl text-sm leading-6 text-slate-400">
                Turn handwritten order slips into structured products.
                Review, calculate and save everything in one place.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 backdrop-blur">
                <p className="text-[9px] font-bold uppercase tracking-widest text-slate-400">
                  Current order
                </p>
                <p className="mt-1 text-sm font-bold">
                  {orderDate || 'No date selected'}
                </p>
              </div>

              <button
                type="button"
                disabled={busy || !hasDraftData}
                onClick={handleClearForm}
                className="rounded-xl border border-white/15 bg-white/10 px-4 py-3 text-xs font-bold text-white transition hover:bg-white/20 disabled:opacity-40"
              >
                Reset Order
              </button>
            </div>
          </div>
        </header>

        {/* NOTIFICATIONS */}
        {error && (
          <div className="flex gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-300">
            <span className="font-black">!</span>
            <p>{error}</p>
          </div>
        )}

        {statusMessage && (
          <div className="flex gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-300">
            <span className="font-black">✓</span>
            <p>{statusMessage}</p>
          </div>
        )}

        {/* SUMMARY - HIDDEN ON MOBILE */}
        <section className="hidden grid-cols-2 gap-3 lg:grid xl:grid-cols-4">
          <StatCard
            label="Total products"
            value={rows.length}
            detail={`${orderSummary.totalQuantity} total units`}
            icon="▤"
            accent="indigo"
          />

          <StatCard
            label="Total quantity"
            value={orderSummary.totalQuantity}
            detail="Across all line items"
            icon="▦"
            accent="slate"
          />

          <StatCard
            label="Total weight"
            value={`${orderSummary.totalWeightKg.toFixed(2)} kg`}
            detail="Calculated foam weight"
            icon="◈"
            accent="amber"
          />

          {isAdmin ? (
            <StatCard
              label="Order value"
              value={formatCurrency(orderSummary.orderValue)}
              detail={`${orderSummary.dispatchedQuantity} units dispatched`}
              icon="₹"
              accent="emerald"
            />
          ) : (
            <StatCard
              label="Dispatched"
              value={orderSummary.dispatchedQuantity}
              detail="Total dispatched quantity"
              icon="↗"
              accent="emerald"
            />
          )}
        </section>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            setError('');
            if (!rows.length) {
              setError('Add or extract at least one product before saving.');
              return;
            }
            const validationIssues = validateRows();
            if (validationIssues.length) {
              setError(validationIssues.slice(0, 5).join(' '));
              return;
            }
            setShowSaveReview(true);
          }}
          className="space-y-6"
        >
          {/* ORDER INFORMATION */}
          <section className={`${panelClass} overflow-hidden`}>
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800 sm:px-6">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-indigo-500">
                  Step 01
                </p>
                <h2 className="mt-1 text-base font-black">
                  Order information
                </h2>
              </div>

              <span className="rounded-full bg-slate-100 px-3 py-1.5 text-[10px] font-bold text-slate-500 dark:bg-slate-800 dark:text-slate-300">
                REQUIRED DETAILS
              </span>
            </div>

            <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6 xl:grid-cols-3">
              <div>
                <label className={labelClass}>Select vendor</label>

                {vendors.length ? (
                  <select
                    value={vendorId}
                    onChange={(event) => handleVendorChange(event.target.value)}
                    className={inputClass}
                  >
                    {vendors.map((vendor) => {
                      const value = vendor.vendorId || vendor._id;
                      const name = vendor.vendorName || vendor.name || value;

                      return (
                        <option key={value} value={value}>
                          {name}
                        </option>
                      );
                    })}
                  </select>
                ) : (
                  <input
                    value={vendorId}
                    onChange={(event) => handleVendorChange(event.target.value)}
                    placeholder="Vendor ID or name"
                    className={inputClass}
                  />
                )}

                <p className="mt-1.5 text-[10px] text-slate-400">
                  {selectedVendor
                    ? `Selected: ${selectedVendor.vendorName || selectedVendor.name || vendorId}`
                    : 'Choose the vendor for this order'}
                </p>
              </div>

              <div>
                <label className={labelClass}>Order date</label>
                <input
                  type="date"
                  value={orderDate}
                  onChange={(event) => setOrderDate(event.target.value)}
                  className={inputClass}
                />
              </div>

              <div className="sm:col-span-2 xl:col-span-1">
                <label className={labelClass}>Order notes</label>
                <input
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Add any special instructions..."
                  className={inputClass}
                />
              </div>
            </div>
          </section>

          {/* SLIP UPLOAD WORKSPACE */}
          <section className={`${panelClass} overflow-hidden`}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800 sm:px-6">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-indigo-500">
                  Step 02
                </p>
                <h2 className="mt-1 text-base font-black">
                  Slip scanning workspace
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Upload images and let OCR extract your products.
                </p>
              </div>

              <span className="rounded-xl bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                {files.length}/{MAX_IMAGES} IMAGES
              </span>
            </div>

            <div className="grid gap-5 p-5 sm:p-6 xl:grid-cols-[1.15fr_0.85fr]">
              {/* UPLOAD AREA */}
              <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-5 dark:border-slate-700 dark:bg-slate-900/60 sm:p-7">
                <div className="mx-auto flex max-w-lg flex-col items-center text-center">
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-100 text-3xl text-indigo-600 dark:bg-indigo-950 dark:text-indigo-300">
                    ⇧
                  </div>

                  <h3 className="mt-4 text-sm font-black">
                    Upload order slip images
                  </h3>

                  <p className="mt-1.5 text-xs leading-5 text-slate-500 dark:text-slate-400">
                    Select multiple images or capture a slip directly using
                    your device camera.
                  </p>

                  <div className="mt-5 flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      disabled={busy || files.length >= MAX_IMAGES}
                      onClick={() => fileInputRef.current?.click()}
                      className={primaryButtonClass}
                    >
                      + Browse images
                    </button>

                    <button
                      type="button"
                      disabled={busy || files.length >= MAX_IMAGES}
                      onClick={() => cameraInputRef.current?.click()}
                      className={buttonClass}
                    >
                      ◉ Take photo
                    </button>
                  </div>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/*"
                    multiple
                    onChange={handleFileChange}
                    disabled={busy}
                    className="hidden"
                  />

                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleCameraCapture}
                    disabled={busy}
                    className="hidden"
                  />

                  <div className="mt-5 flex flex-wrap justify-center gap-2 text-[10px] font-semibold text-slate-400">
                    <span className="rounded-full bg-white px-3 py-1.5 dark:bg-slate-800">
                      JPG / PNG / WEBP
                    </span>
                    <span className="rounded-full bg-white px-3 py-1.5 dark:bg-slate-800">
                      MAX {MAX_FILE_SIZE_MB} MB EACH
                    </span>
                    <span className="rounded-full bg-white px-3 py-1.5 dark:bg-slate-800">
                      MAX {MAX_IMAGES} FILES
                    </span>
                  </div>

                  {/* MOBILE EXTRACT BUTTON */}
                  <button
                    type="button"
                    disabled={busy || files.length === 0}
                    onClick={handleUploadAndOcr}
                    className={`${primaryButtonClass} mt-5 w-full py-4 lg:hidden`}
                  >
                    {uploading
                      ? 'Uploading images...'
                      : runningOcr
                        ? 'Extracting products...'
                        : 'Extract from Image →'}
                  </button>
                </div>
              </div>

              {/* SELECTED FILES - DESKTOP ONLY */}
              <div className="hidden min-w-0 flex-col lg:flex">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-xs font-black uppercase tracking-wider">
                    Selected files
                  </h3>

                  {files.length > 0 && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleClearFiles}
                      className="text-[11px] font-bold text-red-500 hover:text-red-600"
                    >
                      Remove all
                    </button>
                  )}
                </div>

                {files.length ? (
                  <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                    {files.map((file, index) => (
                      <div
                        key={`${file.name}-${file.lastModified}-${index}`}
                        className="flex min-w-0 items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-lg dark:bg-indigo-950/60">
                          ▧
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-bold">
                            {file.name}
                          </p>
                          <p className="mt-1 text-[10px] text-slate-400">
                            {formatFileSize(file.size)}
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRemoveSelectedFile(index)}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                          aria-label={`Remove ${file.name}`}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-10 text-center dark:border-slate-800 dark:bg-slate-900/40">
                    <span className="text-3xl text-slate-300">▤</span>
                    <p className="mt-3 text-xs font-bold text-slate-500 dark:text-slate-400">
                      No files selected
                    </p>
                    <p className="mt-1 text-[10px] text-slate-400">
                      Your selected slip images will appear here.
                    </p>
                  </div>
                )}

                <button
                  type="button"
                  disabled={busy || files.length === 0}
                  onClick={handleUploadAndOcr}
                  className={`${primaryButtonClass} mt-4 w-full py-3.5`}
                >
                  {uploading
                    ? 'Uploading images...'
                    : runningOcr
                      ? 'Extracting products...'
                      : 'Upload & Extract Products →'}
                </button>

                {uploadedImages.length > 0 && (
                  <p className="mt-2 text-center text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                    ✓ {uploadedImages.length} image(s) uploaded temporarily
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* OCR AND PRODUCTS WORKSPACE */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-indigo-500">
                  Step 03
                </p>
                <h2 className="mt-1 text-xl font-black tracking-tight">
                  Review your products
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Compare the original slip with the extracted products.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy || files.length >= MAX_IMAGES}
                  onClick={() => fileInputRef.current?.click()}
                  className={buttonClass}
                >
                  + Upload slip
                </button>

                <button
                  type="button"
                  disabled={busy || files.length === 0}
                  onClick={handleUploadAndOcr}
                  className={buttonClass}
                >
                  {uploading
                    ? 'Uploading...'
                    : runningOcr
                      ? 'Extracting...'
                      : 'Upload & Extract ↗'}
                </button>

                <button
                  type="button"
                  onClick={handleAddRow}
                  disabled={busy}
                  className={primaryButtonClass}
                >
                  + Add product manually
                </button>
              </div>
            </div>

            {/* STICKY SLIP PREVIEW + SCROLLABLE EDITABLE LINE ITEMS */}
            <div
              className={`grid grid-cols-1 items-start gap-4 ${
                hasSlipPreview
                  ? 'lg:grid-cols-[minmax(320px,0.85fr)_minmax(0,1.35fr)]'
                  : 'grid-cols-1'
              }`}
            >
              {/* LEFT: STICKY ORIGINAL SLIP */}
              {hasSlipPreview && (
                <aside className="sticky top-2 z-30 min-w-0 self-start lg:top-4">
                  <div
                    className={`${panelClass} overflow-hidden max-h-[34dvh] lg:max-h-[calc(100vh-2rem)]`}
                  >
                    <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 dark:border-slate-800 sm:px-5 sm:py-4">
                      <div>
                        <h3 className="text-xs font-black uppercase tracking-wider">
                          Original order slip
                        </h3>
                        <p className="mt-0.5 text-[10px] text-slate-400">
                          Sticky while scrolling products
                        </p>
                      </div>

                      <span className="shrink-0 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                        {uploadedImages.length} IMAGE(S)
                      </span>
                    </div>

                    <div className="max-h-[calc(34dvh-3.5rem)] overflow-y-auto overscroll-contain p-3 lg:max-h-[calc(100vh-7rem)]">
                      <OcrResultPanel
                        results={ocrResults}
                        images={uploadedImages}
                        unmatched={unmatched}
                      />
                    </div>
                  </div>
                </aside>
              )}

              {/* RIGHT: PRODUCT OUTPUT */}
              <div
                className={`min-w-0 ${
                  hasSlipPreview
                    ? 'max-h-[55dvh] overflow-y-auto overscroll-contain touch-pan-y pr-1 lg:max-h-[calc(100vh-2rem)] lg:pr-1'
                    : ''
                }`}
              >
                <div className={`${panelClass} p-4 sm:p-5`}>
                  <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                    <div>
                      <h3 className="text-sm font-black">
                        Product list
                        <span className="ml-2 rounded-lg bg-indigo-50 px-2 py-1 text-[10px] font-bold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                          {rows.length}
                        </span>
                      </h3>
                      <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                        Each product is independently editable.
                      </p>
                    </div>

                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        type="search"
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                        placeholder="Search products..."
                        className={`${inputClass} sm:w-56`}
                      />

                      <select
                        value={categoryFilter}
                        onChange={(event) =>
                          setCategoryFilter(event.target.value)
                        }
                        className={`${inputClass} sm:w-40`}
                      >
                        <option value="All">All categories</option>
                        {CATEGORY_OPTIONS.map((category) => (
                          <option key={category} value={category}>
                            {category}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {rows.length === 0 ? (
                    <div className="mt-5 rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50 px-5 py-16 text-center dark:border-slate-800 dark:bg-slate-900/40">
                      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-2xl shadow-sm dark:bg-slate-800">
                        ▤
                      </div>

                      <h3 className="mt-4 text-sm font-black">
                        Your order is empty
                      </h3>

                      <p className="mx-auto mt-1 max-w-sm text-xs leading-5 text-slate-500 dark:text-slate-400">
                        Extract products from an order slip or create your
                        first product manually.
                      </p>

                      <button
                        type="button"
                        onClick={handleAddRow}
                        disabled={busy}
                        className={`${primaryButtonClass} mt-5`}
                      >
                        + Create first product
                      </button>
                    </div>
                  ) : filteredRows.length === 0 ? (
                    <div className="mt-5 rounded-xl bg-slate-50 p-8 text-center text-xs text-slate-500 dark:bg-slate-900">
                      No products match your search.
                    </div>
                  ) : (
                    <div className="mt-5 space-y-4">
                      {filteredRows.map(({ row, index }) => {
                        const sourceBadge = getRowSourceBadge(
                          row,
                          activeOcrProvider
                        );

                        return (
                          <article
                            key={row.id}
                            className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/50"
                          >
                            {/* PRODUCT CARD HEADER */}
                            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-950 sm:px-5">
                              <div className="flex min-w-0 items-center gap-3">
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-950 text-xs font-black text-white dark:bg-indigo-500">
                                  {String(index + 1).padStart(2, '0')}
                                </span>

                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <p className="text-xs font-black">
                                      {row.description ||
                                        `Product ${index + 1}`}
                                    </p>
                                    <span
                                      className={`rounded-full px-2 py-0.5 text-[9px] font-black tracking-wider ${sourceBadge.className}`}
                                    >
                                      {sourceBadge.label}
                                    </span>
                                  </div>
                                  <p className="mt-1 text-[10px] text-slate-400">
                                    {row.category} · {row.unit}
                                    {row.mlMatch?.appliedFields?.length
                                      ? ' · ML suggestions applied'
                                      : ''}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-2">
                                <span
                                  className={`rounded-full px-2.5 py-1 text-[9px] font-black tracking-wider ${getRateBadgeStyle(row)}`}
                                >
                                  {getRateLabel(row)}
                                </span>

                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleRemoveRow(row.id)}
                                  className="rounded-lg px-3 py-2 text-[10px] font-bold text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40"
                                >
                                  Remove ×
                                </button>
                              </div>
                            </div>

                            {/* PRODUCT INPUTS */}
                            <div className="grid gap-3 p-4 sm:grid-cols-2 sm:p-5 xl:grid-cols-12">
                              <div className="sm:col-span-2 xl:col-span-6">
                                <label className={labelClass}>
                                  Product description *
                                </label>
                                <input
                                  value={row.description}
                                  onChange={(event) =>
                                    handleRowChange(
                                      row.id,
                                      'description',
                                      event.target.value
                                    )
                                  }
                                  placeholder="Enter product name or description"
                                  className={inputClass}
                                />
                              </div>

                              <div className="sm:col-span-1 xl:col-span-3">
                                <label className={labelClass}>Category</label>
                                <select
                                  value={row.category}
                                  onChange={(event) =>
                                    handleRowChange(
                                      row.id,
                                      'category',
                                      event.target.value
                                    )
                                  }
                                  className={inputClass}
                                >
                                  {CATEGORY_OPTIONS.map((category) => (
                                    <option key={category} value={category}>
                                      {category}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div className="sm:col-span-1 xl:col-span-3">
                                <label className={labelClass}>Unit</label>
                                <select
                                  value={row.unit}
                                  onChange={(event) =>
                                    handleRowChange(
                                      row.id,
                                      'unit',
                                      event.target.value
                                    )
                                  }
                                  className={inputClass}
                                >
                                  {ALLOWED_UNITS.map((unit) => (
                                    <option key={unit} value={unit}>
                                      {unit}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div className="sm:col-span-2 xl:col-span-5">
                                <label className={labelClass}>
                                  Dimensions / size
                                </label>
                                <input
                                  value={row.size}
                                  onChange={(event) =>
                                    handleRowChange(
                                      row.id,
                                      'size',
                                      event.target.value
                                    )
                                  }
                                  placeholder="74x36x5 or 188x91x13 cm"
                                  className={inputClass}
                                />
                                <p className="mt-1 text-[9px] text-slate-400">
                                  Unitless dimensions are treated as inches
                                  unless the values indicate millimetres.
                                </p>
                              </div>

                              {row.category === 'Foam' && (
                                <div className="sm:col-span-1 xl:col-span-2">
                                  <label className={labelClass}>Density</label>
                                  <input
                                    value={row.density}
                                    onChange={(event) =>
                                      handleRowChange(
                                        row.id,
                                        'density',
                                        event.target.value
                                      )
                                    }
                                    placeholder="40"
                                    className={inputClass}
                                  />
                                </div>
                              )}

                              <div className="sm:col-span-1 xl:col-span-2">
                                <label className={labelClass}>
                                  Quantity *
                                </label>
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  value={row.quantity}
                                  onChange={(event) =>
                                    handleRowChange(
                                      row.id,
                                      'quantity',
                                      event.target.value
                                    )
                                  }
                                  className={inputClass}
                                />
                              </div>

                              {row.category === 'Foam' && isAdmin && (
                                <div className="sm:col-span-1 xl:col-span-3">
                                  <label className={labelClass}>
                                    Calculated weight
                                  </label>
                                  <div className="flex h-[46px] items-center justify-between rounded-xl border border-indigo-100 bg-indigo-50 px-3.5 dark:border-indigo-900/50 dark:bg-indigo-950/40">
                                    <span className="text-xs font-black text-indigo-700 dark:text-indigo-300">
                                      {Number(row.weightKg || 0).toFixed(3)} kg
                                    </span>
                                    <span className="text-[9px] font-bold uppercase text-indigo-400">
                                      Total
                                    </span>
                                  </div>
                                </div>
                              )}
                            </div>

                            {/* ADMIN PRICING */}
                            {isAdmin && (
                              <div className="border-t border-slate-200 bg-white px-4 py-4 dark:border-slate-800 dark:bg-slate-950 sm:px-5">
                                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-[10px] font-black uppercase tracking-[0.15em] text-slate-500 dark:text-slate-400">
                                    Pricing & dispatch
                                  </p>

                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleRematchRate(row.id)}
                                    className="text-[10px] font-bold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
                                  >
                                    ↻ Re-match rate
                                  </button>
                                </div>

                                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                                  <div>
                                    <label className={labelClass}>
                                      Dispatched qty
                                    </label>
                                    <input
                                      type="number"
                                      min="0"
                                      step="any"
                                      value={row.dispatchedQty}
                                      onChange={(event) =>
                                        handleRowChange(
                                          row.id,
                                          'dispatchedQty',
                                          event.target.value
                                        )
                                      }
                                      className={inputClass}
                                    />
                                  </div>

                                  <div>
                                    <label className={labelClass}>
                                      Rate (₹)
                                    </label>
                                    <input
                                      type="number"
                                      min="0"
                                      step="any"
                                      value={row.rate}
                                      onChange={(event) =>
                                        handleRowChange(
                                          row.id,
                                          'rate',
                                          event.target.value
                                        )
                                      }
                                      className={inputClass}
                                    />
                                  </div>

                                  <div>
                                    <label className={labelClass}>
                                      Rate calculation
                                    </label>
                                    <div className="flex h-[46px] items-center rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                                      {getRateBasisLabel(row.rateBasis)}
                                    </div>
                                  </div>

                                  <div>
                                    <label className={labelClass}>
                                      Total amount
                                    </label>
                                    <div className="flex h-[46px] items-center rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-sm font-black text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                                      {formatCurrency(row.totalPrice)}
                                    </div>
                                  </div>
                                </div>

                                {Number(row.dispatchedQty) >
                                  Number(row.quantity) && (
                                  <p className="mt-2 text-[10px] font-bold text-red-500">
                                    Dispatched quantity cannot exceed ordered
                                    quantity.
                                  </p>
                                )}
                              </div>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  )}

                  {/* PRODUCT LIST FOOTER */}
                  {rows.length > 0 && (
                    <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Showing {filteredRows.length} of {rows.length}{' '}
                        products
                      </p>

                      <button
                        type="button"
                        onClick={handleAddRow}
                        disabled={busy}
                        className={buttonClass}
                      >
                        + Add another product
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* RAW OCR TEXT */}
          {rawText && (
            <section className={`${panelClass} overflow-hidden`}>
              <button
                type="button"
                onClick={() => setShowRawText((previous) => !previous)}
                className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left"
              >
                <div>
                  <h3 className="text-xs font-black">Original OCR text</h3>
                  <p className="mt-1 text-[10px] text-slate-400">
                    View the original text extracted from your slips.
                  </p>
                </div>

                <span className="text-sm font-bold text-indigo-500">
                  {showRawText ? '−' : '+'}
                </span>
              </button>

              {showRawText && (
                <pre className="max-h-80 overflow-auto border-t border-slate-100 bg-slate-50 p-5 text-xs leading-6 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                  {rawText}
                </pre>
              )}
            </section>
          )}

          {/* FINAL ORDER SUMMARY - HIDDEN ON MOBILE */}
          <section className="hidden overflow-hidden rounded-2xl border border-slate-800 bg-slate-950 text-white shadow-xl lg:block">
            <div className="grid gap-5 p-5 sm:p-6 lg:grid-cols-[1fr_auto] lg:items-center">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-indigo-400">
                  Ready to create
                </p>

                <h2 className="mt-2 text-xl font-black">
                  Review and save order
                </h2>

                <p className="mt-1 text-xs text-slate-400">
                  {rows.length} product(s) · {orderSummary.totalQuantity} total
                  units · {files.length} pending image(s)
                </p>

                {isAdmin && (
                  <p className="mt-3 text-lg font-black text-emerald-400">
                    {formatCurrency(orderSummary.orderValue)}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  disabled={busy || !hasDraftData}
                  onClick={() => setShowCancelConfirm(true)}
                  className="rounded-xl border border-white/15 px-5 py-3 text-xs font-bold text-slate-300 transition hover:bg-white/10 disabled:opacity-40"
                >
                  Cancel order
                </button>

                <button
                  type="submit"
                  disabled={busy || rows.length === 0}
                  className="rounded-xl bg-emerald-500 px-7 py-3 text-xs font-black text-white shadow-lg shadow-emerald-950/30 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {savingOrder ? 'Saving order...' : 'Save order →'}
                </button>
              </div>
            </div>
          </section>
        </form>
      </div>

      {/* MOBILE SAVE BAR */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 p-3 shadow-2xl backdrop-blur-xl dark:border-slate-800 dark:bg-slate-950/95 lg:hidden">
        <div className="mx-auto flex max-w-2xl items-center gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
              {rows.length} products
            </p>
            <p className="truncate text-sm font-black">
              {isAdmin
                ? formatCurrency(orderSummary.orderValue)
                : `${orderSummary.totalQuantity} units`}
            </p>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={handleAddRow}
            className="rounded-xl border border-slate-200 px-3 py-3 text-xs font-bold dark:border-slate-700"
          >
            + Item
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => setShowCancelConfirm(true)}
            className="rounded-xl border border-red-200 bg-white px-3.5 py-3 text-xs font-black text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-red-900/60 dark:bg-slate-950 dark:text-red-400 dark:hover:bg-red-950/40"
          >
            Cancel
          </button>

          <button
            type="button"
            disabled={busy || rows.length === 0}
            onClick={(event) => {
              event.preventDefault();
              document.querySelector('form')?.requestSubmit();
            }}
            className="rounded-xl bg-emerald-600 px-4 py-3 text-xs font-black text-white disabled:opacity-40"
          >
            {savingOrder ? 'Saving...' : 'Save'}
          </button>
        </div>
      </div>

      {/* SAVE ORDER REVIEW MODAL */}
      {showSaveReview && (
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-sm sm:items-center sm:p-4">
          <div className="max-h-[88vh] w-full max-w-xl overflow-hidden rounded-t-3xl bg-white shadow-2xl dark:bg-slate-900 sm:rounded-3xl">
            <div className="flex items-start justify-between border-b border-slate-100 p-5 dark:border-slate-800 sm:p-6">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-emerald-600">
                  Review before saving
                </p>
                <h2 className="mt-1 text-xl font-black text-slate-900 dark:text-white">
                  Order summary
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Please check the details before creating this order.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSaveReview(false)}
                className="rounded-full p-2 text-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close"
              >
                ×
              </button>
            </div>

            <div className="max-h-[55vh] space-y-4 overflow-y-auto p-5 sm:p-6">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
                  <p className="text-[10px] font-bold uppercase text-slate-400">
                    Vendor
                  </p>
                  <p className="mt-1 break-words text-sm font-bold text-slate-800 dark:text-white">
                    {selectedVendor?.vendorName ||
                      selectedVendor?.name ||
                      vendorId ||
                      'Walk-in / General'}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
                  <p className="text-[10px] font-bold uppercase text-slate-400">
                    Order date
                  </p>
                  <p className="mt-1 text-sm font-bold text-slate-800 dark:text-white">
                    {orderDate || 'Not set'}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
                  <p className="text-[10px] font-bold uppercase text-slate-400">
                    Products
                  </p>
                  <p className="mt-1 text-sm font-bold text-slate-800 dark:text-white">
                    {rows.length} line item(s)
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
                  <p className="text-[10px] font-bold uppercase text-slate-400">
                    Total quantity
                  </p>
                  <p className="mt-1 text-sm font-bold text-slate-800 dark:text-white">
                    {orderSummary.totalQuantity} units
                  </p>
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-xs font-black uppercase tracking-wide text-slate-500">
                  Items in this order
                </h3>
                <div className="space-y-2">
                  {rows.map((row, index) => (
                    <div
                      key={row.id || `${row.description}-${index}`}
                      className="rounded-xl border border-slate-200 p-3 dark:border-slate-700"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="break-words text-sm font-bold text-slate-900 dark:text-white">
                            {row.description || `Item ${index + 1}`}
                          </p>
                          <p className="mt-1 text-[11px] text-slate-500">
                            {row.category || 'Product'}
                            {row.size ? ` · ${row.size}` : ''}
                            {row.density && row.category === 'Foam'
                              ? ` · ${row.density}`
                              : ''}
                          </p>
                          <p className="mt-1 text-[11px] text-slate-500">
                            Qty: {row.quantity || 0} {normalizeUnit(row.unit)}
                          </p>
                        </div>
                        {isAdmin && (
                          <p className="shrink-0 text-sm font-black text-emerald-700 dark:text-emerald-400">
                            {formatCurrency(row.totalPrice)}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {notes.trim() && (
                <div className="rounded-xl bg-amber-50 p-3 dark:bg-amber-950/30">
                  <p className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-400">
                    Notes
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-xs text-slate-700 dark:text-slate-200">
                    {notes}
                  </p>
                </div>
              )}

              <div className="flex items-center justify-between rounded-xl bg-emerald-50 p-4 dark:bg-emerald-950/30">
                <div>
                  <p className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">
                    Order total
                  </p>
                  <p className="text-xs text-emerald-700/80 dark:text-emerald-300">
                    {orderSummary.totalQuantity} total units
                  </p>
                </div>
                <p className="text-lg font-black text-emerald-700 dark:text-emerald-300">
                  {isAdmin
                    ? formatCurrency(orderSummary.orderValue)
                    : `${orderSummary.totalQuantity} units`}
                </p>
              </div>
            </div>

            <div className="flex gap-2 border-t border-slate-100 p-4 dark:border-slate-800 sm:p-5">
              <button
                type="button"
                disabled={busy}
                onClick={() => setShowSaveReview(false)}
                className="flex-1 rounded-xl border border-slate-200 px-4 py-3 text-sm font-bold text-slate-600 dark:border-slate-700 dark:text-slate-300"
              >
                Go back
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setShowSaveReview(false);
                  handleSaveOrder({ preventDefault() {} });
                }}
                className="flex-1 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-black text-white disabled:opacity-50"
              >
                {savingOrder ? 'Saving...' : 'Confirm & Save'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CANCEL ORDER CONFIRMATION MODAL */}
      {showCancelConfirm && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl dark:bg-slate-900">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-2xl text-red-600 dark:bg-red-950/50">
              !
            </div>
            <h2 className="mt-4 text-center text-lg font-black text-slate-900 dark:text-white">
              Cancel this order?
            </h2>
            <p className="mt-2 text-center text-sm leading-6 text-slate-500 dark:text-slate-400">
              Are you sure you want to cancel and discard all entered products,
              notes, and uploaded slip images? This cannot be undone.
            </p>
            <div className="mt-6 flex gap-2">
              <button
                type="button"
                onClick={() => setShowCancelConfirm(false)}
                className="flex-1 rounded-xl border border-slate-200 px-4 py-3 text-sm font-bold text-slate-600 dark:border-slate-700 dark:text-slate-300"
              >
                Keep order
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setShowCancelConfirm(false);
                  await handleClearForm();
                }}
                className="flex-1 rounded-xl bg-red-600 px-4 py-3 text-sm font-black text-white disabled:opacity-50"
              >
                Yes, cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}