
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

const ALLOWED_UNITS = new Set([
  'Piece',
  'Bundle',
  'Box',
  'Roll',
]);

const CATEGORY_OPTIONS = [
  'Foam',
  'Mattress',
  'Pillow',
  'Cover',
  'Other',
];

const ML_FIELDS = [
  'description',
  'size',
  'density',
  'quantity',
  'unit',
  'category',
];

const INCH_TO_M = 0.0254;
const MM_TO_M = 0.001;
const DEFAULT_FOAM_THICKNESS_IN = 1;

async function parseJsonSafe(res) {
  const text = await res.text();
  if (!text) return {};

  try {
    return JSON.parse(text);
  } catch {
    return { message: text };
  }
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
  const raw = String(unit || 'Piece').trim();
  if (!raw) return 'Piece';

  const lower = raw.toLowerCase();

  if (['piece', 'pc', 'pcs'].includes(lower)) return 'Piece';
  if (['bundle', 'bdl', 'bd'].includes(lower)) return 'Bundle';
  if (['box', 'boxes'].includes(lower)) return 'Box';
  if (['roll', 'rolls'].includes(lower)) return 'Roll';

  return ALLOWED_UNITS.has(raw) ? raw : 'Piece';
}

function normalizeDeliveryStatus(status, dispatchedQty = 0, quantity = 0) {
  const raw = String(status || '').trim().toLowerCase();

  if (
    raw === 'delivered' ||
    raw === 'completed' ||
    raw === 'dispatched'
  ) {
    return 'delivered';
  }

  if (raw === 'partial' || raw === 'partially_delivered') {
    return 'partial';
  }

  if (raw === 'pending') return 'pending';
  if (quantity > 0 && dispatchedQty >= quantity) return 'delivered';
  if (dispatchedQty > 0) return 'partial';

  return 'pending';
}

function normalizeRateSource(source, rate = 0) {
  const raw = String(source || '')
    .trim()
    .toLowerCase()
    .replace(/_/g, '-');

  if (raw === 'rate-master') return 'rate-master';
  if (raw === 'manual') return 'manual';
  if (raw === 'none') return 'none';

  return Number(rate) > 0 ? 'rate-master' : 'none';
}

function normalizeMatchText(val) {
  return String(val || '')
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

  for (const val of candidates) {
    const num = Number(val);
    if (Number.isFinite(num) && num > 0) return num;
  }

  return 0;
}

function parseDimensionsToMeters(sizeStr) {
  const raw = String(sizeStr || '').toLowerCase().trim();
  if (!raw) return null;

  const isMm = /\bmm\b/.test(raw);

  const cleaned = raw.replace(
    /\b(inch|inches|in|mm|cm|ft|feet)\b/g,
    ' '
  );

  const parts = cleaned
    .split(/[x×*]+/i)
    .map((part) => parseFloat(part.replace(/[^0-9.]/g, '')))
    .filter((num) => Number.isFinite(num) && num > 0);

  if (!parts.length) return null;

  const looksLikeMm =
    isMm || (parts.length >= 3 && Math.max(...parts) > 150);

  const scale = looksLikeMm ? MM_TO_M : INCH_TO_M;

  if (parts.length >= 3) {
    return {
      l: parts[0] * scale,
      w: parts[1] * scale,
      h: parts[2] * scale,
    };
  }

  if (parts.length === 2) {
    return {
      l: parts[0] * scale,
      w: parts[1] * scale,
      h: DEFAULT_FOAM_THICKNESS_IN * INCH_TO_M,
    };
  }

  return null;
}

function calculateFoamMetrics(row) {
  // Density-based weight applies only to Foam.
  if (row.category !== 'Foam') {
    return {
      weightPerUnitKg: 0,
      totalWeightKg: 0,
      hasWeight: false,
    };
  }

  const qty = Math.max(Number(row.quantity) || 0, 0);
  const density = parseFloat(
    String(row.density || '').replace(/[^0-9.]/g, '')
  );
  const dims = parseDimensionsToMeters(row.size);

  if (dims && Number.isFinite(density) && density > 0) {
    const volumePerUnitM3 = dims.l * dims.w * dims.h;
    const weightPerUnitKg = volumePerUnitM3 * density;
    const totalWeightKg = Number((weightPerUnitKg * qty).toFixed(3));

    return {
      weightPerUnitKg: Number(weightPerUnitKg.toFixed(3)),
      totalWeightKg,
      hasWeight: totalWeightKg > 0,
    };
  }

  return {
    weightPerUnitKg: 0,
    totalWeightKg: 0,
    hasWeight: false,
  };
}

function findMatchingRate(row, rateList = [], activeVendorId = '') {
  if (!Array.isArray(rateList) || !rateList.length) return null;

  const targetDesc = normalizeMatchText(row.description);
  const targetDensity = normalizeMatchText(row.density);
  const targetVendor = String(activeVendorId || '').trim().toUpperCase();

  let bestMatch = null;
  let bestScore = 0;

  for (const item of rateList) {
    const rateVal = extractRateValue(item);
    if (rateVal <= 0) continue;

    const itemDesc = normalizeMatchText(
      item.description ||
      item.name ||
      item.productName ||
      item.title
    );

    const itemDensity = normalizeMatchText(item.density);

    let score = 0;

    if (targetDesc && itemDesc) {
      if (itemDesc === targetDesc) score += 50;
      else if (
        itemDesc.includes(targetDesc) ||
        targetDesc.includes(itemDesc)
      ) {
        score += 35;
      }
    }

    if (targetDensity && itemDensity && targetDensity === itemDensity) {
      score += 25;
    }

    if (!score) continue;

    const itemVendor = String(item.vendorId || '')
      .trim()
      .toUpperCase();

    if (targetVendor && itemVendor && itemVendor === targetVendor) {
      score += 20;
    }

    if (score > bestScore) {
      bestScore = score;
      bestMatch = { ...item, rate: rateVal };
    }
  }

  return bestScore >= 25 ? bestMatch : null;
}

function calculateRowPricing(
  row,
  rateList = [],
  activeVendorId = '',
  forceLookup = false
) {
  const qty = Number(row.quantity) || 0;
  const currentSource = normalizeRateSource(row.rateSource, row.rate);
  const foamMetrics = calculateFoamMetrics(row);

  let effectiveRate = Number(row.rate) || 0;
  let nextSource = currentSource;
  let rateMasterId = row.rateMasterId || null;
  let rateRef = row.rateRef || null;

  if (currentSource !== 'manual' || forceLookup) {
    const matched = findMatchingRate(row, rateList, activeVendorId);

    if (matched) {
      effectiveRate = matched.rate;
      nextSource = 'rate-master';
      rateMasterId = matched._id || rateMasterId;
      rateRef = matched._id || rateRef;
    }
  }

  const chargeBasisQty = foamMetrics.hasWeight
    ? foamMetrics.totalWeightKg
    : qty;

  const totalPrice = Number(
    (chargeBasisQty * effectiveRate).toFixed(2)
  );

  return {
    ...row,
    density: row.category === 'Foam' ? row.density || '' : '',
    weightKg: foamMetrics.totalWeightKg,
    rate: effectiveRate,
    rateSource: nextSource,
    rateMasterId,
    rateRef,
    totalPrice,
  };
}

function buildSlipImageUrl(img) {
  if (!img) return '';

  if (typeof img === 'string') {
    if (
      img.startsWith('http') ||
      img.startsWith('/api/uploads/')
    ) {
      return img;
    }

    return `/api/uploads/${encodeURIComponent(
      img.replace(/^\/+/, '')
    )}`;
  }

  if (img.url) return img.url;

  if (
    img.path &&
    String(img.path).startsWith('/api/uploads/')
  ) {
    return img.path;
  }

  const filename = img.filename || img.name || '';

  return filename
    ? `/api/uploads/${encodeURIComponent(filename)}`
    : '';
}

function normalizeUploadedImage(img) {
  if (typeof img === 'string') {
    return {
      filename: img,
      originalName: img,
      url: buildSlipImageUrl(img),
    };
  }

  const filename = img?.filename || img?.name || '';

  return {
    ...img,
    filename,
    originalName: img?.originalName || filename,
    url: buildSlipImageUrl(img),
  };
}

function normalizeRow(row = {}, idx = 0) {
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

  // Density is retained only for Foam products.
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

  const rawQty =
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

  const parsedQty = Number(rawQty);
  const safeQty = Number.isFinite(parsedQty) ? parsedQty : 1;

  const rawRate = row.rate ?? row.unitPrice ?? row.price ?? 0;
  const parsedRate = Number(rawRate);
  const safeRate = Number.isFinite(parsedRate) ? parsedRate : 0;

  const rawDispatched =
    row.dispatchedQty ??
    row.dispatched_qty ??
    row.dispatched ??
    0;

  const parsedDispatched = Number(rawDispatched);
  const safeDispatched = Number.isFinite(parsedDispatched)
    ? parsedDispatched
    : 0;

  return {
    id:
      row.id ||
      row._id ||
      `row-${idx}-${Date.now()}-${Math.random()}`,
    description,
    size,
    density,
    quantity: safeQty,
    dispatchedQty: safeDispatched,
    weightKg: 0,
    unit: normalizeUnit(row.unit ?? row.pieceType ?? 'Piece'),
    deliveryStatus: normalizeDeliveryStatus(
      row.deliveryStatus ?? row.delivery_status,
      safeDispatched,
      safeQty
    ),
    category,
    rate: safeRate,
    rateText: row.rateText ? String(row.rateText) : '',
    rateBasis: row.rateBasis ? String(row.rateBasis) : 'per_kg',
    totalPrice: Number((safeQty * safeRate).toFixed(2)),
    rateMasterId: row.rateMasterId || null,
    rateRef: row.rateRef || null,
    rateSource: normalizeRateSource(row.rateSource, safeRate),
    flags: Array.isArray(row.flags) ? row.flags : [],
    ocr: row.ocr || null,
    ocrOriginal: null,
    mlMatch: null,
    mlUserEdited: false,
    mlUserEditedFields: [],
  };
}

function looksLikeLineItem(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return false;
  }

  const fields = [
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
  ];

  return fields.some((key) =>
    Object.prototype.hasOwnProperty.call(obj, key)
  );
}

function collectRowArrays(
  node,
  output = [],
  depth = 0,
  visited = new WeakSet()
) {
  if (!node || depth > 10) return output;

  if (typeof node === 'string') {
    const parsed = tryParseJsonString(node);

    if (parsed !== null) {
      collectRowArrays(parsed, output, depth + 1, visited);
    }

    return output;
  }

  if (typeof node !== 'object') return output;
  if (visited.has(node)) return output;

  visited.add(node);

  if (Array.isArray(node)) {
    const validRows = node.filter(looksLikeLineItem);

    if (validRows.length > 0) {
      output.push(validRows);
    }

    node.forEach((item) => {
      collectRowArrays(item, output, depth + 1, visited);
    });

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

  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const rows = [];

  for (const line of lines) {
    if (
      /^---\s*slip/i.test(line) ||
      /^description\s*\|/i.test(line) ||
      /^[-|:\s]+$/.test(line)
    ) {
      continue;
    }

    const parts = line.split('|').map((part) => part.trim());
    if (parts.length < 4) continue;

    const description = parts[0] || '';
    const size = parts[1] || '';
    const density = parts[2] || '';
    const quantity = parts[3] || '';
    const unit = parts[4] || 'Piece';

    const parsedQuantity = Number(quantity);

    if ((!description && !size) || !Number.isFinite(parsedQuantity)) {
      continue;
    }

    rows.push({
      description,
      size,
      density,
      quantity: parsedQuantity,
      unit,
    });
  }

  return rows;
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
    .map((result, idx) => {
      const text =
        result?.rawText ||
        result?.text ||
        result?.transcription ||
        '';

      return text
        ? `--- Slip ${idx + 1} (${result.filename || ''}) ---\n${text}`
        : '';
    })
    .filter(Boolean)
    .join('\n\n');
}

function extractRawRowsFromOcr(ocrData, resultsList, rawText) {
  const arrays = [];

  if (Array.isArray(resultsList) && resultsList.length > 0) {
    collectRowArrays(resultsList, arrays);
  }

  if (arrays.length === 0) {
    collectRowArrays(ocrData, arrays);
  }

  const structuredRows = arrays.flat();

  if (structuredRows.length > 0) return structuredRows;

  return parseRowsFromRawText(rawText);
}

function getPredictionValue(value) {
  if (value === undefined || value === null || value === '') {
    return null;
  }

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

/*
 * ML predictions are applied directly to the editable fields.
 * Original OCR values are retained separately in ocrOriginal.
 * Automatically applied predictions are NOT marked as verified feedback.
 */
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
    const res = await authFetch('/api/ml/correct', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        vendorId: activeVendorId || '',
        rows: withOriginals.map((row) => row.ocrOriginal),
      }),
    });

    if (!res.ok) return withOriginals;

    const data = await res.json();

    const predictions = Array.isArray(data?.predictions)
      ? data.predictions
      : [];

    const updatedRows = withOriginals.map((row, index) => {
      const prediction = predictions[index];
      if (!prediction) return row;

      const sourcePredictions =
        prediction.predictions &&
        typeof prediction.predictions === 'object'
          ? prediction.predictions
          : prediction.suggestions &&
              typeof prediction.suggestions === 'object'
            ? prediction.suggestions
            : prediction;

      const updates = {};
      const appliedFields = [];

      for (const field of ML_FIELDS) {
        const candidate = getPredictionValue(sourcePredictions[field]);
        if (!candidate) continue;

        let predictedValue = candidate.value;

        if (field === 'quantity') {
          predictedValue = Number(predictedValue);

          if (!Number.isFinite(predictedValue) || predictedValue < 0) {
            continue;
          }
        } else if (field === 'unit') {
          predictedValue = normalizeUnit(predictedValue);
        } else if (field === 'category') {
          const matchedCategory = CATEGORY_OPTIONS.find(
            (category) =>
              category.toLowerCase() ===
              String(predictedValue).trim().toLowerCase()
          );

          if (!matchedCategory) continue;
          predictedValue = matchedCategory;
        } else {
          predictedValue = String(predictedValue).trim();
          if (!predictedValue) continue;
        }

        updates[field] = predictedValue;
        appliedFields.push(field);
      }

      const finalCategory = updates.category ?? row.category;

      // Density is not applicable to Mattress, Pillow, Cover or Other.
      if (finalCategory !== 'Foam') {
        updates.density = '';

        const densityIndex = appliedFields.indexOf('density');
        if (densityIndex !== -1) {
          appliedFields.splice(densityIndex, 1);
        }
      }

      const updatedRow = {
        ...row,
        ...updates,
        category: finalCategory,
        density:
          finalCategory === 'Foam'
            ? updates.density ?? row.density
            : '',
        mlMatch: {
          matched: Boolean(prediction.matched),
          source: prediction.source || '',
          confidence: Number(prediction.confidence) || 0,
          appliedFields,
        },
      };

      return calculateRowPricing(
        updatedRow,
        rateList,
        activeVendorId,
        appliedFields.some((field) =>
          ['description', 'size', 'density'].includes(field)
        )
      );
    });

    return updatedRows;
  } catch (error) {
    console.warn('ML correction request failed:', error);
    return withOriginals;
  }
}

export default function NewOrder() {
  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const uploadedImagesRef = useRef([]);

  const { isAdmin, authFetch } = useAuth();

  const [vendors, setVendors] = useState([]);
  const [rates, setRates] = useState([]);
  const [vendorId, setVendorId] = useState('');

  const [orderDate, setOrderDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );

  const [notes, setNotes] = useState('');
  const [files, setFiles] = useState([]);
  const [uploadedImages, setUploadedImages] = useState([]);
  const [ocrResults, setOcrResults] = useState([]);
  const [rows, setRows] = useState([]);
  const [unmatched, setUnmatched] = useState([]);
  const [rawText, setRawText] = useState('');

  const [uploading, setUploading] = useState(false);
  const [runningOcr, setRunningOcr] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    uploadedImagesRef.current = uploadedImages;
  }, [uploadedImages]);

  const deleteTemporaryImages = useCallback(async (images) => {
    const list = Array.isArray(images) ? images : [];

    await Promise.all(
      list.map(async (image) => {
        const id =
          typeof image === 'string'
            ? image
            : image?.filename || image?.gridFsId;

        if (!id) return;

        try {
          const response = await fetch(
            `/api/uploads/${encodeURIComponent(id)}`,
            { method: 'DELETE' }
          );

          // A committed image must never be force-deleted.
          if (
            !response.ok &&
            response.status !== 404 &&
            response.status !== 409
          ) {
            console.warn(
              'Temporary image cleanup failed:',
              id,
              response.status
            );
          }
        } catch (cleanupError) {
          console.warn(
            'Temporary image cleanup request failed:',
            cleanupError.message
          );
        }
      })
    );
  }, []);

  useEffect(() => {
    let active = true;

    async function fetchVendors() {
      try {
        const res = await fetch('/api/vendors?limit=500');
        if (!res.ok) return;

        const data = await parseJsonSafe(res);
        const list = Array.isArray(data)
          ? data
          : data.vendors || data.items || [];

        if (active) {
          setVendors(list);

          if (list.length > 0) {
            setVendorId((prev) =>
              prev || list[0].vendorId || list[0]._id || ''
            );
          }
        }
      } catch {
        // Ignore initial vendor fetch errors.
      }
    }

    async function fetchRates() {
      try {
        const res = await fetch('/api/rates?limit=500');
        if (!res.ok) return;

        const data = await parseJsonSafe(res);
        const list = Array.isArray(data)
          ? data
          : data.items || data.rates || [];

        if (active) setRates(list);
      } catch {
        // Ignore initial rate fetch errors.
      }
    }

    fetchVendors();
    fetchRates();

    return () => {
      active = false;
    };
  }, []);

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

    const totalDispatchedQuantity = rows.reduce(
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
      totalDispatchedQuantity,
      orderValue: Number(orderValue.toFixed(2)),
    };
  }, [rows]);

  const resetFileInputs = () => {
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
  };

  const handleClearFiles = () => {
    setError('');
    setStatusMessage('');
    setFiles([]);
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
    setOrderDate(new Date().toISOString().slice(0, 10));
    setNotes('');
    setFiles([]);
    setOcrResults([]);
    setRows([]);
    setUnmatched([]);
    setRawText('');

    resetFileInputs();
  };

  const handleFileChange = (e) => {
    setError('');
    setStatusMessage('');

    const picked = Array.from(e.target.files || []);

    if (picked.length > MAX_IMAGES) {
      setError(
        `You can upload up to ${MAX_IMAGES} images. Only the first ${MAX_IMAGES} were selected.`
      );
    }

    setFiles(picked.slice(0, MAX_IMAGES));
  };

  const handleCameraCapture = (e) => {
    setError('');
    setStatusMessage('');

    const captured = Array.from(e.target.files || []);
    if (!captured.length) return;

    setFiles((prev) => {
      const merged = [...prev, ...captured];

      if (merged.length > MAX_IMAGES) {
        setError(
          `You can upload up to ${MAX_IMAGES} images. Only the first ${MAX_IMAGES} were kept.`
        );
      }

      return merged.slice(0, MAX_IMAGES);
    });

    if (cameraInputRef.current) {
      cameraInputRef.current.value = '';
    }
  };

  const runOcrForFilenames = useCallback(
    async (filenames, activeVendorId) => {
      const payload = JSON.stringify({
        filenames: filenames.slice(0, MAX_IMAGES),
        vendorId: activeVendorId || undefined,
      });

      let res = await fetch('/api/ocr/process', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
      });

      if (res.status === 404) {
        res = await fetch('/api/ocr', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
        });
      }

      const data = await parseJsonSafe(res);

      if (!res.ok) {
        throw new Error(
          data.error ||
          data.message ||
          `OCR failed (${res.status})`
        );
      }

      return data;
    },
    []
  );

  const handleUploadAndOcr = async (e) => {
    e?.preventDefault?.();

    setError('');
    setStatusMessage('');

    const batchFiles = files.slice(0, MAX_IMAGES);

    if (!batchFiles.length) {
      setError('Please select or capture at least one slip image first.');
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

      const formData = new FormData();

      batchFiles.forEach((file) => {
        formData.append('files', file);
      });

      const uploadRes = await fetch('/api/uploads', {
        method: 'POST',
        body: formData,
      });

      const uploadData = await parseJsonSafe(uploadRes);

      if (!uploadRes.ok) {
        throw new Error(
          uploadData.message ||
          uploadData.error ||
          `Upload failed (${uploadRes.status})`
        );
      }

      const rawImagesList = Array.isArray(uploadData.images)
        ? uploadData.images
        : Array.isArray(uploadData.files)
          ? uploadData.files
          : Array.isArray(uploadData.uploaded)
            ? uploadData.uploaded
            : [];

      const normalizedImages = rawImagesList.map(normalizeUploadedImage);

      const filenames =
        Array.isArray(uploadData.filenames) &&
        uploadData.filenames.length > 0
          ? uploadData.filenames
          : normalizedImages
              .map((image) => image.filename)
              .filter(Boolean);

      if (!filenames.length) {
        throw new Error(
          'Upload completed but no filenames were returned by the server.'
        );
      }

      newUploadImages =
        normalizedImages.length > 0
          ? normalizedImages
          : filenames.map(normalizeUploadedImage);

      uploadedImagesRef.current = newUploadImages;
      setUploadedImages(newUploadImages);

      const duplicateWarning = newUploadImages.find(
        (image) => image.duplicate
      );

      if (duplicateWarning?.duplicate?.orderId) {
        setStatusMessage(
          `Uploaded ${filenames.length} image(s). A matching slip already exists in order ${duplicateWarning.duplicate.orderId}.`
        );
      } else {
        setStatusMessage(
          `Uploaded ${filenames.length} image(s). Running OCR...`
        );
      }

      setUploading(false);
      setRunningOcr(true);

      const ocrData = await runOcrForFilenames(filenames, vendorId);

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

      const combinedRows = rawRows.map((row, index) =>
        calculateRowPricing(
          normalizeRow(row, index),
          rates,
          vendorId,
          true
        )
      );

      const combinedUnmatched = Array.isArray(ocrData.unmatched)
        ? ocrData.unmatched
        : resultsList.flatMap((result) =>
            Array.isArray(result.unmatched)
              ? result.unmatched
              : []
          );

      setRawText(combinedRawText);

      const correctedRows = await applyMlCorrections(
        combinedRows,
        vendorId,
        rates,
        authFetch
      );

      setRows(correctedRows);
      setUnmatched(combinedUnmatched);

      setStatusMessage(
        `OCR completed: ${correctedRows.length} item row(s) extracted across ${filenames.length} image(s).`
      );

      if (!correctedRows.length) {
        setError('OCR completed, but no editable rows were detected.');
      }
    } catch (err) {
      if (newUploadImages.length) {
        await deleteTemporaryImages(newUploadImages);
      }

      uploadedImagesRef.current = [];
      setUploadedImages([]);

      setError(err.message || 'Failed to upload or process slip images.');
    } finally {
      setUploading(false);
      setRunningOcr(false);
    }
  };

  const handleRowChange = (id, field, value) => {
    setRows((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row;

        const learningField = ML_FIELDS.includes(field);

        const mlUserEditedFields = learningField
          ? [...new Set([...(row.mlUserEditedFields || []), field])]
          : row.mlUserEditedFields || [];

        const mlUserEdited = mlUserEditedFields.length > 0;

        if (
          field === 'quantity' ||
          field === 'rate' ||
          field === 'dispatchedQty'
        ) {
          const num = value === '' ? 0 : Number(value);
          const safeNum = Number.isNaN(num) ? 0 : num;

          const nextQty =
            field === 'quantity'
              ? safeNum
              : Number(row.quantity) || 0;

          const nextRate =
            field === 'rate'
              ? safeNum
              : Number(row.rate) || 0;

          const nextDispatched =
            field === 'dispatchedQty'
              ? safeNum
              : Number(row.dispatchedQty) || 0;

          const updated = {
            ...row,
            [field]: safeNum,
            mlUserEdited,
            mlUserEditedFields,
            dispatchedQty: nextDispatched,
            deliveryStatus: normalizeDeliveryStatus(
              '',
              nextDispatched,
              nextQty
            ),
            rateSource:
              field === 'rate'
                ? 'manual'
                : normalizeRateSource(row.rateSource, nextRate),
          };

          return calculateRowPricing(
            updated,
            rates,
            vendorId,
            false
          );
        }

        // Category change: clear density for every non-Foam category.
        if (field === 'category') {
          return calculateRowPricing(
            {
              ...row,
              category: value,
              density: value === 'Foam' ? row.density : '',
              mlUserEdited,
              mlUserEditedFields,
            },
            rates,
            vendorId,
            true
          );
        }

        if (field === 'unit') {
          return calculateRowPricing(
            {
              ...row,
              unit: normalizeUnit(value),
              mlUserEdited,
              mlUserEditedFields,
            },
            rates,
            vendorId,
            false
          );
        }

        if (
          field === 'description' ||
          field === 'size' ||
          field === 'density'
        ) {
          return calculateRowPricing(
            {
              ...row,
              [field]: value,
              mlUserEdited,
              mlUserEditedFields,
            },
            rates,
            vendorId,
            true
          );
        }

        return {
          ...row,
          [field]: value,
          mlUserEdited,
          mlUserEditedFields,
        };
      })
    );
  };

  const handleAddRow = () => {
    setRows((prev) => [
      ...prev,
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
            totalPrice: 0,
            rateSource: 'none',
          },
          prev.length
        ),
        rates,
        vendorId,
        true
      ),
    ]);
  };

  const handleRemoveRow = (id) => {
    setRows((prev) => prev.filter((row) => row.id !== id));
  };

  const handleSaveOrder = async (e) => {
    e.preventDefault();

    setError('');
    setStatusMessage('');

    const validProducts = rows
      .filter(
        (row) =>
          String(row.description || '').trim() ||
          Number(row.quantity) > 0
      )
      .map((row) => {
        const enriched = calculateRowPricing(
          row,
          rates,
          vendorId,
          false
        );

        const quantity = Number(enriched.quantity) || 0;
        const rate = Number(enriched.rate) || 0;
        const dispatchedQty = Number(enriched.dispatchedQty) || 0;
        const unit = normalizeUnit(enriched.unit);

        const deliveryStatus = normalizeDeliveryStatus(
          enriched.deliveryStatus,
          dispatchedQty,
          quantity
        );

        const category = String(
          enriched.category || 'Foam'
        ).trim();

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
          deliveryStatus,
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

    if (!validProducts.length) {
      setError('Add or extract at least one product row before saving.');
      return;
    }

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
        images: imagesForOrder.map((img, idx) => ({
          filename: img.filename,
          originalName: img.originalName || img.filename,
          mimeType: img.mimeType || 'image/jpeg',
          sizeBytes: img.sizeBytes ?? img.size ?? 0,
          fingerprint:
            String(img.fingerprint || '').trim() ||
            `${String(img.filename || 'slip').trim()}-${idx}-${Date.now()}`,
          uploadedAt: img.uploadedAt || new Date(),
          url: buildSlipImageUrl(img),
        })),
        ocrRawText: rawText,
      };

      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await parseJsonSafe(res);

      if (!res.ok) {
        throw new Error(
          data.message ||
          data.error ||
          `Failed to create order (${res.status})`
        );
      }

      // Only fields manually edited by the user are sent as ML feedback.
      const correctedPairs = rows
        .filter(
          (row) =>
            row.ocrOriginal &&
            Array.isArray(row.mlUserEditedFields) &&
            row.mlUserEditedFields.length > 0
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
          ML_FIELDS.some((field) => {
            if (field === 'quantity') {
              return raw.quantity !== corrected.quantity;
            }

            if (field === 'unit') {
              return raw.unit !== corrected.unit;
            }

            return raw[field] !== corrected[field];
          })
        );

      if (correctedPairs.length > 0) {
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
        data.order?.orderId ||
        data.orderId ||
        data._id ||
        'saved';

      // The backend should mark the images committed when the order saves.
      uploadedImagesRef.current = [];
      setUploadedImages([]);

      setStatusMessage(`Order ${createdId} saved successfully.`);

      setRows([]);
      setUnmatched([]);
      setRawText('');
      setOcrResults([]);
      setFiles([]);
      setNotes('');

      resetFileInputs();
    } catch (err) {
      const imagesToDelete = [...uploadedImagesRef.current];

      uploadedImagesRef.current = [];
      setUploadedImages([]);

      await deleteTemporaryImages(imagesToDelete);

      setError(
        `${err.message || 'Error saving order.'} Temporary uploaded images have been cleaned up where they were not attached to a saved order.`
      );
    } finally {
      setSavingOrder(false);
    }
  };

  const busy = uploading || runningOcr || savingOrder;

  const hasDraftData =
    rows.length > 0 ||
    files.length > 0 ||
    uploadedImages.length > 0 ||
    ocrResults.length > 0 ||
    notes.trim().length > 0;

  return (
    <div className="mx-auto max-w-7xl space-y-5 overflow-x-hidden p-3.5 pb-24 sm:p-6 lg:pb-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            New Order
          </h1>

          <p className="text-xs text-slate-500 sm:text-sm">
            Upload up to {MAX_IMAGES} slip images, extract items with OCR,
            review categories, weight and rates, and save.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          <div className="text-left text-xs text-slate-700 sm:text-right sm:text-sm">
            <div>
              Total Qty: <strong>{orderSummary.totalQuantity}</strong>

              {isAdmin && (
                <>
                  {' | '}
                  Wt: <strong>{orderSummary.totalWeightKg} kg</strong>
                  {' | '}
                  Dispatched:{' '}
                  <strong>{orderSummary.totalDispatchedQuantity}</strong>
                </>
              )}
            </div>

            {isAdmin && (
              <div>
                Order Value:{' '}
                <strong>₹{orderSummary.orderValue.toFixed(2)}</strong>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={busy || !hasDraftData}
            onClick={handleClearForm}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Clear Form
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {statusMessage && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {statusMessage}
        </div>
      )}

      <form onSubmit={handleSaveOrder} className="space-y-5 sm:space-y-6">
        {/* Order Details */}
        <div className="grid gap-3.5 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3 sm:gap-4">
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
              Vendor
            </label>

            {vendors.length > 0 ? (
              <select
                value={vendorId}
                onChange={(e) => setVendorId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {vendors.map((vendor) => {
                  const val = vendor.vendorId || vendor._id;
                  const label = vendor.vendorName || vendor.name || val;

                  return (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  );
                })}
              </select>
            ) : (
              <input
                type="text"
                value={vendorId}
                onChange={(e) => setVendorId(e.target.value)}
                placeholder="Vendor ID or Name"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
              Order Date
            </label>

            <input
              type="date"
              value={orderDate}
              onChange={(e) => setOrderDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
              Notes
            </label>

            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional slip notes"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        {/* Slip Images */}
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-700">
                Slip Images (Max {MAX_IMAGES})
              </h2>

              <p className="text-xs text-slate-500">
                {files.length} file(s) selected
                {uploadedImages.length > 0 &&
                  ` · ${uploadedImages.length} temporary upload(s)`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/*"
                multiple
                onChange={handleFileChange}
                className="w-full py-2 text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-slate-700 hover:file:bg-slate-200 sm:w-auto"
              />

              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleCameraCapture}
                className="hidden"
              />

              <button
                type="button"
                disabled={busy || files.length >= MAX_IMAGES}
                onClick={() => cameraInputRef.current?.click()}
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-initial"
              >
                Take Photo
              </button>

              {files.length > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleClearFiles}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Clear Files
                </button>
              )}

              <button
                type="button"
                disabled={busy || files.length === 0}
                onClick={handleUploadAndOcr}
                className="flex-1 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-initial"
              >
                {uploading
                  ? 'Uploading...'
                  : runningOcr
                    ? 'Running OCR...'
                    : 'Upload & Run OCR'}
              </button>
            </div>
          </div>

          {files.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {files.map((file, idx) => (
                <span
                  key={`${file.name}-${idx}`}
                  className="break-all rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700"
                >
                  {file.name}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* OCR Results and Order Items */}
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          <div className="min-w-0">
            <OcrResultPanel
              results={ocrResults}
              images={uploadedImages}
              unmatched={unmatched}
            />
          </div>

          <div className="min-w-0 space-y-3.5 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-700">
                  Order Line Items ({rows.length})
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  ML corrections are filled directly into the fields.
                </p>
              </div>

              <button
                type="button"
                onClick={handleAddRow}
                disabled={busy}
                className="shrink-0 rounded-lg border border-slate-300 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 lg:bg-white lg:py-2 lg:text-slate-700"
              >
                + Add Row
              </button>
            </div>

            {/* Mobile Product Cards */}
            <div className="space-y-3 lg:hidden">
              {rows.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-xs text-slate-400">
                  No rows yet. Tap <strong>+ Add Row</strong> to enter an
                  item or upload a slip to run OCR.
                </div>
              ) : (
                rows.map((row, idx) => (
                  <div
                    key={row.id}
                    className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
                        Item #{idx + 1}
                      </span>

                      <button
                        type="button"
                        onClick={() => handleRemoveRow(row.id)}
                        className="rounded-md bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-100"
                      >
                        Remove
                      </button>
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-600">
                        Description
                      </label>

                      <input
                        type="text"
                        value={row.description}
                        onChange={(e) =>
                          handleRowChange(
                            row.id,
                            'description',
                            e.target.value
                          )
                        }
                        placeholder="e.g. Dura Bond Plus, Euro 40..."
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-600">
                        Category
                      </label>

                      <select
                        value={row.category}
                        onChange={(e) =>
                          handleRowChange(
                            row.id,
                            'category',
                            e.target.value
                          )
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                      >
                        {CATEGORY_OPTIONS.map((category) => (
                          <option key={category} value={category}>
                            {category}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div
                      className={
                        row.category === 'Foam'
                          ? 'grid grid-cols-2 gap-2.5'
                          : 'grid grid-cols-1 gap-2.5'
                      }
                    >
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-600">
                          Size
                        </label>

                        <input
                          type="text"
                          value={row.size}
                          onChange={(e) =>
                            handleRowChange(row.id, 'size', e.target.value)
                          }
                          placeholder="e.g. 74x36x5"
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                        />
                      </div>

                      {row.category === 'Foam' && (
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-600">
                            Density
                          </label>

                          <input
                            type="text"
                            value={row.density}
                            onChange={(e) =>
                              handleRowChange(
                                row.id,
                                'density',
                                e.target.value
                              )
                            }
                            placeholder="e.g. 40"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                          />
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-600">
                          Qty
                        </label>

                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={row.quantity}
                          onChange={(e) =>
                            handleRowChange(
                              row.id,
                              'quantity',
                              e.target.value
                            )
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-600">
                          Unit
                        </label>

                        <select
                          value={row.unit}
                          onChange={(e) =>
                            handleRowChange(row.id, 'unit', e.target.value)
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                        >
                          <option value="Piece">Piece</option>
                          <option value="Bundle">Bundle</option>
                          <option value="Box">Box</option>
                          <option value="Roll">Roll</option>
                        </select>
                      </div>
                    </div>

                    {isAdmin && (
                      <div className="space-y-2.5 border-t border-slate-200/80 pt-2">
                        <div className="grid grid-cols-2 gap-2.5">
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-600">
                              Dispatched Qty
                            </label>

                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={row.dispatchedQty}
                              onChange={(e) =>
                                handleRowChange(
                                  row.id,
                                  'dispatchedQty',
                                  e.target.value
                                )
                              }
                              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                            />
                          </div>

                          <div>
                            <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-600">
                              Rate (₹)
                            </label>

                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={row.rate}
                              onChange={(e) =>
                                handleRowChange(
                                  row.id,
                                  'rate',
                                  e.target.value
                                )
                              }
                              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                            />
                          </div>
                        </div>

                        <div className="flex items-center justify-between text-xs text-slate-700">
                          <span>
                            Wt:{' '}
                            <strong>
                              {Number(row.weightKg || 0).toFixed(2)} kg
                            </strong>
                          </span>

                          <span>
                            Total:{' '}
                            <strong>
                              ₹{Number(row.totalPrice || 0).toFixed(2)}
                            </strong>
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Desktop Product Cards */}
            <div className="hidden space-y-4 lg:block">
              {rows.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 px-6 py-12 text-center text-sm text-slate-400">
                  No products added yet. Upload a slip and run OCR, or click
                  Add Row.
                </div>
              ) : (
                rows.map((row, idx) => (
                  <div
                    key={row.id}
                    className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
                  >
                    {/* Product Card Header */}
                    <div className="mb-5 flex items-center justify-between border-b border-slate-100 pb-3">
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-sm font-bold text-white">
                          {idx + 1}
                        </span>

                        <div>
                          <h3 className="text-sm font-bold text-slate-800">
                            Product {idx + 1}
                          </h3>
                          <p className="text-xs text-slate-400">
                            Order line item
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRemoveRow(row.id)}
                        className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50"
                      >
                        Delete Item
                      </button>
                    </div>

                    {/* Main Product Fields */}
                    <div className="grid grid-cols-12 gap-4">
                      <div className="col-span-12">
                        <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                          Product Description
                        </label>

                        <input
                          type="text"
                          value={row.description}
                          onChange={(e) =>
                            handleRowChange(
                              row.id,
                              'description',
                              e.target.value
                            )
                          }
                          placeholder="Enter product description"
                          className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-slate-500 focus:ring-2 focus:ring-slate-100"
                        />
                      </div>

                      <div className="col-span-3">
                        <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                          Category
                        </label>

                        <select
                          value={row.category}
                          onChange={(e) =>
                            handleRowChange(
                              row.id,
                              'category',
                              e.target.value
                            )
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-slate-500"
                        >
                          {CATEGORY_OPTIONS.map((category) => (
                            <option key={category} value={category}>
                              {category}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div
                        className={
                          row.category === 'Foam'
                            ? 'col-span-3'
                            : 'col-span-5'
                        }
                      >
                        <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                          Dimensions / Size
                        </label>

                        <input
                          type="text"
                          value={row.size}
                          onChange={(e) =>
                            handleRowChange(row.id, 'size', e.target.value)
                          }
                          placeholder="72x35x5"
                          className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-slate-500"
                        />
                      </div>

                      {row.category === 'Foam' && (
                        <div className="col-span-2">
                          <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                            Density
                          </label>

                          <input
                            type="text"
                            value={row.density}
                            onChange={(e) =>
                              handleRowChange(
                                row.id,
                                'density',
                                e.target.value
                              )
                            }
                            placeholder="40P"
                            className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-slate-500"
                          />
                        </div>
                      )}

                      <div className="col-span-2">
                        <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                          Quantity
                        </label>

                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={row.quantity}
                          onChange={(e) =>
                            handleRowChange(
                              row.id,
                              'quantity',
                              e.target.value
                            )
                          }
                          className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-slate-500"
                        />
                      </div>

                      <div className="col-span-2">
                        <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                          Unit
                        </label>

                        <select
                          value={row.unit}
                          onChange={(e) =>
                            handleRowChange(row.id, 'unit', e.target.value)
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-slate-500"
                        >
                          <option value="Piece">Piece</option>
                          <option value="Bundle">Bundle</option>
                          <option value="Box">Box</option>
                          <option value="Roll">Roll</option>
                        </select>
                      </div>
                    </div>

                    {/* Admin Pricing and Dispatch Fields */}
                    {isAdmin && (
                      <div className="mt-5 rounded-lg bg-slate-50 p-4">
                        <div className="mb-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Pricing & Dispatch
                        </div>

                        <div className="grid grid-cols-4 gap-4">
                          <div>
                            <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                              Weight (kg)
                            </label>

                            <div className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-800">
                              {Number(row.weightKg || 0).toFixed(2)} kg
                            </div>
                          </div>

                          <div>
                            <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                              Dispatched Qty
                            </label>

                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={row.dispatchedQty}
                              onChange={(e) =>
                                handleRowChange(
                                  row.id,
                                  'dispatchedQty',
                                  e.target.value
                                )
                              }
                              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-slate-500"
                            />
                          </div>

                          <div>
                            <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                              Rate (₹)
                            </label>

                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={row.rate}
                              onChange={(e) =>
                                handleRowChange(
                                  row.id,
                                  'rate',
                                  e.target.value
                                )
                              }
                              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-slate-500"
                            />
                          </div>

                          <div>
                            <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                              Total Amount
                            </label>

                            <div className="rounded-lg border border-emerald-200 bg-white px-3 py-2.5 text-sm font-bold text-emerald-700">
                              ₹{Number(row.totalPrice || 0).toFixed(2)}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Desktop Save / Cancel Footer */}
            <div className="hidden flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3 lg:flex">
              <button
                type="button"
                disabled={busy || !hasDraftData}
                onClick={handleClearForm}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Cancel / Clear
              </button>

              <button
                type="submit"
                disabled={busy || rows.length === 0}
                className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {savingOrder ? 'Saving Order...' : 'Save Order'}
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Sticky Action Bar */}
        <div className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-2 border-t border-slate-200 bg-white/95 px-3.5 py-2.5 shadow-lg backdrop-blur lg:hidden">
          <button
            type="button"
            disabled={busy}
            onClick={handleAddRow}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            + Item
          </button>

          <button
            type="button"
            disabled={busy || !hasDraftData}
            onClick={handleClearForm}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Clear
          </button>

          <button
            type="submit"
            disabled={busy || rows.length === 0}
            className="flex-1 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {savingOrder ? 'Saving...' : `Save Order (${rows.length})`}
          </button>
        </div>
      </form>
    </div>
  );
}
