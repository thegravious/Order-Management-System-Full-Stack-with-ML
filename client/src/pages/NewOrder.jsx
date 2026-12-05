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
const ALLOWED_UNITS = new Set(['Piece', 'Bundle', 'Box', 'Roll']);
const INCH_TO_M = 0.0254;
const MM_TO_M = 0.001;
const DEFAULT_FOAM_THICKNESS_IN = 1; // Used when slip lists 2D size (e.g., 76x70)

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
  if (lower === 'piece' || lower === 'pc' || lower === 'pcs') return 'Piece';
  if (lower === 'bundle' || lower === 'bdl') return 'Bundle';
  if (lower === 'box') return 'Box';
  if (lower === 'roll' || lower === 'rolls') return 'Roll';
  return ALLOWED_UNITS.has(raw) ? raw : 'Piece';
}

function normalizeDeliveryStatus(status, dispatchedQty = 0, quantity = 0) {
  const raw = String(status || '').trim().toLowerCase();
  if (raw === 'delivered' || raw === 'completed' || raw === 'dispatched') {
    return 'delivered';
  }
  if (raw === 'partial' || raw === 'partially_delivered') {
    return 'partial';
  }
  if (raw === 'pending') {
    return 'pending';
  }
  if (quantity > 0 && dispatchedQty >= quantity) return 'delivered';
  if (dispatchedQty > 0) return 'partial';
  return 'pending';
}

function normalizeRateSource(source, rate = 0) {
  const raw = String(source || '').trim().toLowerCase().replace(/_/g, '-');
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
  const cleaned = raw.replace(/\b(inch|inches|in|mm|cm|ft|feet)\b/g, ' ');
  const parts = cleaned
    .split(/[x×*]+/i)
    .map((p) => parseFloat(p.replace(/[^0-9.]/g, '')))
    .filter((n) => Number.isFinite(n) && n > 0);

  if (parts.length === 0) return null;

  const looksLikeMm = isMm || (parts.length >= 3 && Math.max(...parts) > 150);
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
  const qty = Math.max(Number(row.quantity) || 0, 0);
  const density = parseFloat(String(row.density || '').replace(/[^0-9.]/g, ''));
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
  if (!Array.isArray(rateList) || rateList.length === 0) return null;

  const targetDesc = normalizeMatchText(row.description);
  const targetDensity = normalizeMatchText(row.density);
  const targetVendor = String(activeVendorId || '').trim().toUpperCase();

  let bestMatch = null;
  let bestScore = 0;

  for (const item of rateList) {
    const rateVal = extractRateValue(item);
    if (rateVal <= 0) continue;

    const itemDesc = normalizeMatchText(
      item.description || item.name || item.productName || item.title
    );
    const itemDensity = normalizeMatchText(item.density);

    let score = 0;
    if (targetDesc && itemDesc) {
      if (itemDesc === targetDesc) {
        score += 50;
      } else if (
        itemDesc.includes(targetDesc) ||
        targetDesc.includes(itemDesc)
      ) {
        score += 35;
      }
    }

    if (targetDensity && itemDensity && targetDensity === itemDensity) {
      score += 25;
    }

    if (score === 0) continue;

    const itemVendor = String(item.vendorId || '').trim().toUpperCase();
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

function calculateRowPricing(row, rateList = [], activeVendorId = '', forceLookup = false) {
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

  const chargeBasisQty = foamMetrics.hasWeight ? foamMetrics.totalWeightKg : qty;
  const totalPrice = Number((chargeBasisQty * effectiveRate).toFixed(2));

  return {
    ...row,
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
    if (img.startsWith('http') || img.startsWith('/api/uploads/')) return img;
    return `/api/uploads/${encodeURIComponent(img.replace(/^\/+/, ''))}`;
  }
  if (img.url) return img.url;
  if (img.path && String(img.path).startsWith('/api/uploads/')) return img.path;
  const filename = img.filename || img.name || '';
  return filename ? `/api/uploads/${encodeURIComponent(filename)}` : '';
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

  const density = String(
    row.density ??
    row.foamDensity ??
    row.foam_density ??
    ''
  )
    .replace(/[dDpP]$/i, '')
    .trim();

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
    category: String(row.category || 'Foam').trim() || 'Foam',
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
    if (!description && !size) continue;
    if (!Number.isFinite(parsedQuantity)) continue;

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

  if (directText) {
    return String(directText);
  }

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
  if (structuredRows.length > 0) {
    return structuredRows;
  }

  return parseRowsFromRawText(rawText);
}

async function applyMlCorrections(targetRows, activeVendorId, rateList) {
  if (!Array.isArray(targetRows) || targetRows.length === 0) {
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
    const res = await fetch('/api/ml/correct', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        vendorId: activeVendorId || '',
        rows: withOriginals.map((r) => r.ocrOriginal),
      }),
    });

    if (!res.ok) return withOriginals;

    const data = await res.json();
    const preds = Array.isArray(data?.predictions) ? data.predictions : [];

    return withOriginals.map((row, idx) => {
      const pred = preds[idx];
      if (!pred) return row;

      const updated = {
        ...row,
        description: pred.description || row.description,
        size: pred.size || row.size,
        density: pred.density || row.density,
        unit: normalizeUnit(pred.unit || row.unit),
        category: pred.category || row.category,
        mlMatch: {
          matched: Boolean(pred.matched),
          source: pred.source || '',
          confidence: Number(pred.confidence) || 0,
        },
      };

      return calculateRowPricing(updated, rateList, activeVendorId, true);
    });
  } catch {
    return withOriginals;
  }
}

export default function NewOrder() {
  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const { isAdmin } = useAuth();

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
  const [openMenuRowId, setOpenMenuRowId] = useState(null);

  const [uploading, setUploading] = useState(false);
  const [runningOcr, setRunningOcr] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState('');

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

        if (active) {
          setRates(list);
        }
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

  useEffect(() => {
    if (!openMenuRowId) return;

    const handleOutsideClick = () => {
      setOpenMenuRowId(null);
    };

    window.addEventListener('click', handleOutsideClick);
    return () => {
      window.removeEventListener('click', handleOutsideClick);
    };
  }, [openMenuRowId]);

  const selectedVendor = useMemo(() => {
    return (
      vendors.find(
        (v) => String(v.vendorId || v._id) === String(vendorId)
      ) || null
    );
  }, [vendors, vendorId]);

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
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    if (cameraInputRef.current) {
      cameraInputRef.current.value = '';
    }
  };

  const handleClearFiles = () => {
    setError('');
    setStatusMessage('');
    setFiles([]);
    resetFileInputs();
  };

  const handleClearForm = () => {
    setError('');
    setStatusMessage('');
    setOrderDate(new Date().toISOString().slice(0, 10));
    setNotes('');
    setFiles([]);
    setUploadedImages([]);
    setOcrResults([]);
    setRows([]);
    setUnmatched([]);
    setRawText('');
    setOpenMenuRowId(null);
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
    if (captured.length === 0) return;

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
        headers: {
          'Content-Type': 'application/json',
        },
        body: payload,
      });

      if (res.status === 404) {
        res = await fetch('/api/ocr', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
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
    if (batchFiles.length === 0) {
      setError('Please select or capture at least one slip image first.');
      return;
    }

    setUploading(true);

    try {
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
          : normalizedImages.map((img) => img.filename).filter(Boolean);

      if (filenames.length === 0) {
        throw new Error(
          'Upload completed but no filenames were returned by the server.'
        );
      }

      const finalImages =
        normalizedImages.length > 0
          ? normalizedImages
          : filenames.map(normalizeUploadedImage);

      setUploadedImages(finalImages);

      const dupWarning = finalImages.find((img) => img.duplicate);

      if (dupWarning?.duplicate?.orderId) {
        setStatusMessage(
          `Uploaded ${filenames.length} image(s). A matching slip already exists in order ${dupWarning.duplicate.orderId}.`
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
          Array.isArray(result.unmatched) ? result.unmatched : []
        );

      setRawText(combinedRawText);
      const enrichedRows = await applyMlCorrections(
        combinedRows,
        vendorId,
        rates
      );
      setRows(enrichedRows);
      setUnmatched(combinedUnmatched);

      setStatusMessage(
        `OCR completed: ${combinedRows.length} item row(s) extracted across ${filenames.length} image(s).`
      );

      if (combinedRows.length === 0) {
        setError(
          'OCR completed, but no editable rows were detected.'
        );
      }
    } catch (err) {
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

        if (field === 'unit') {
          return calculateRowPricing(
            {
              ...row,
              unit: normalizeUnit(value),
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
            },
            rates,
            vendorId,
            true
          );
        }

        return {
          ...row,
          [field]: value,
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
    setOpenMenuRowId((prev) => (prev === id ? null : prev));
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
        const enriched = calculateRowPricing(row, rates, vendorId, false);
        const quantity = Number(enriched.quantity) || 0;
        const rate = Number(enriched.rate) || 0;
        const dispatchedQty = Number(enriched.dispatchedQty) || 0;
        const unit = normalizeUnit(enriched.unit);
        const deliveryStatus = normalizeDeliveryStatus(
          enriched.deliveryStatus,
          dispatchedQty,
          quantity
        );

        return {
          description: String(enriched.description || '').trim(),
          size: String(enriched.size || '').trim(),
          density: String(enriched.density || '').trim(),
          quantity,
          dispatchedQty,
          unit,
          deliveryStatus,
          category: String(enriched.category || 'Foam').trim(),
          rate,
          rateText: enriched.rateText || '',
          rateBasis: enriched.rateBasis || 'per_kg',
          totalPrice: Number(enriched.totalPrice || 0),
          rateMasterId: enriched.rateMasterId || null,
          rateRef: enriched.rateRef || null,
          rateSource: normalizeRateSource(enriched.rateSource, rate),
          flags: Array.isArray(enriched.flags) ? enriched.flags : [],
          ocr: enriched.ocr || undefined,
        };
      });

    if (validProducts.length === 0) {
      setError('Add or extract at least one product row before saving.');
      return;
    }

    setSavingOrder(true);

    try {
      const payload = {
        vendorId: vendorId || undefined,
        vendorName:
          selectedVendor?.vendorName ||
          selectedVendor?.name ||
          (vendorId ? String(vendorId) : 'Walk-in / General'),
        orderDate,
        notes: notes.trim(),
        products: validProducts,
        images: uploadedImages.map((img, idx) => ({
          filename: img.filename,
          originalName: img.originalName || img.filename,
          mimeType: img.mimeType || 'image/jpeg',
          sizeBytes: img.sizeBytes ?? img.size ?? 0,
          fingerprint:
            String(img.fingerprint || '').trim() ||
            `${String(img.filename || 'slip').trim()}-${idx}-${Date.now()}`,
          url: buildSlipImageUrl(img),
        })),
        ocrRawText: rawText,
      };

      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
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

      const correctedPairs = rows
        .filter((r) => r.ocrOriginal)
        .filter((r) => {
          const orig = r.ocrOriginal;
          return (
            String(orig.description).trim() !== String(r.description).trim() ||
            String(orig.size).trim() !== String(r.size).trim() ||
            String(orig.density).trim() !== String(r.density).trim() ||
            String(orig.unit).trim() !== String(r.unit).trim()
          );
        })
        .map((r) => ({
          raw: r.ocrOriginal,
          corrected: {
            description: String(r.description || '').trim(),
            size: String(r.size || '').trim(),
            density: String(r.density || '').trim(),
            quantity: Number(r.quantity) || 1,
            unit: normalizeUnit(r.unit),
            category: String(r.category || 'Foam').trim(),
          },
        }));

      if (correctedPairs.length > 0) {
        fetch('/api/ml/feedback', {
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

      setStatusMessage(`Order ${createdId} saved successfully.`);

      setRows([]);
      setUnmatched([]);
      setRawText('');
      setOcrResults([]);
      setUploadedImages([]);
      setFiles([]);
      setNotes('');

      resetFileInputs();
    } catch (err) {
      setError(err.message || 'Error saving order.');
    } finally {
      setSavingOrder(false);
    }
  };

  const busy = uploading || runningOcr || savingOrder;
  const colSpanCount = isAdmin ? 10 : 6;
  const hasDraftData =
    rows.length > 0 ||
    files.length > 0 ||
    uploadedImages.length > 0 ||
    ocrResults.length > 0 ||
    notes.trim().length > 0;

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-3.5 pb-24 sm:p-6 lg:pb-6 overflow-x-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            New Order
          </h1>

          <p className="text-xs sm:text-sm text-slate-500">
            Upload up to {MAX_IMAGES} foam slip images, extract items
            with OCR, review weight &amp; rates, and save.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          <div className="text-left sm:text-right text-xs sm:text-sm text-slate-700">
            <div>
              Total Qty:{' '}
              <strong>{orderSummary.totalQuantity}</strong>
              {isAdmin && (
                <>
                  {' | '}
                  Wt:{' '}
                  <strong>{orderSummary.totalWeightKg} kg</strong>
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
        <div className="grid gap-3.5 sm:gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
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
                {vendors.map((v) => {
                  const val = v.vendorId || v._id;
                  const label = v.vendorName || v.name || val;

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

        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-700">
                Slip Images (Max {MAX_IMAGES})
              </h2>

              <p className="text-xs text-slate-500">
                {files.length} file(s) selected
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/*"
                multiple
                onChange={handleFileChange}
                className="w-full sm:w-auto text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 py-2 file:text-xs file:font-semibold file:text-slate-700 hover:file:bg-slate-200"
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
                className="flex-1 sm:flex-initial rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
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
                className="flex-1 sm:flex-initial rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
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
                  className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 break-all"
                >
                  {file.name}
                </span>
              ))}
            </div>
          )}
        </div>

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
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-700">
                Order Line Items ({rows.length})
              </h2>

              <button
                type="button"
                onClick={handleAddRow}
                className="shrink-0 rounded-lg bg-slate-900 lg:bg-white px-3.5 py-2 lg:py-1.5 text-xs font-semibold text-white lg:text-slate-700 lg:border lg:border-slate-300 hover:bg-slate-800 lg:hover:bg-slate-50"
              >
                + Add Row
              </button>
            </div>

            {/* Mobile Card Entry (< lg) */}
            <div className="lg:hidden space-y-3">
              {rows.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-xs text-slate-400">
                  No rows yet. Tap <strong>+ Add Row</strong> to enter an item or upload a slip to run OCR.
                </div>
              ) : (
                rows.map((row, idx) => (
                  <div
                    key={row.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-3"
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
                          handleRowChange(row.id, 'description', e.target.value)
                        }
                        placeholder="e.g. Dura Bond Plus, Euro 40..."
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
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

                      <div>
                        <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-600">
                          Density
                        </label>
                        <input
                          type="text"
                          value={row.density}
                          onChange={(e) =>
                            handleRowChange(row.id, 'density', e.target.value)
                          }
                          placeholder="e.g. 40"
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-600">
                          Qty
                        </label>
                        <input
                          type="number"
                          step="any"
                          value={row.quantity}
                          onChange={(e) =>
                            handleRowChange(row.id, 'quantity', e.target.value)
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
                      <div className="space-y-2.5 pt-2 border-t border-slate-200/80">
                        <div className="grid grid-cols-2 gap-2.5">
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-600">
                              Dispatched Qty
                            </label>
                            <input
                              type="number"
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
                              step="any"
                              value={row.rate}
                              onChange={(e) =>
                                handleRowChange(row.id, 'rate', e.target.value)
                              }
                              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                            />
                          </div>
                        </div>

                        <div className="flex items-center justify-between text-xs text-slate-700">
                          <span>
                            Wt: <strong>{Number(row.weightKg || 0).toFixed(2)} kg</strong>
                          </span>
                          <span>
                            Total: <strong>₹{Number(row.totalPrice || 0).toFixed(2)}</strong>
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Desktop Table (>= lg) */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="w-8 px-1.5 py-2" />
                    <th className="px-1.5 py-2 font-semibold">Description</th>
                    <th className="px-1.5 py-2 font-semibold">Size</th>
                    <th className="px-1.5 py-2 font-semibold">Density</th>
                    <th className="px-1.5 py-2 font-semibold">Qty</th>
                    <th className="px-1.5 py-2 font-semibold">Unit</th>
                    {isAdmin && (
                      <>
                        <th className="px-1.5 py-2 font-semibold">Wt (kg)</th>
                        <th className="px-1.5 py-2 font-semibold">Disp.</th>
                        <th className="px-1.5 py-2 font-semibold">Rate (₹)</th>
                        <th className="px-1.5 py-2 font-semibold">Total (₹)</th>
                      </>
                    )}
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={colSpanCount}
                        className="px-3 py-6 text-center text-slate-400"
                      >
                        No rows yet. Upload slip images and click
                        {' '}Upload & Run OCR, or click Add Row.
                      </td>
                    </tr>
                  ) : (
                    rows.map((row) => (
                      <tr key={row.id} className="align-top">
                        <td className="relative px-1.5 py-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();

                              setOpenMenuRowId((prev) =>
                                prev === row.id ? null : row.id
                              );
                            }}
                            aria-label="Row actions"
                            className="rounded px-1.5 py-1 font-bold text-slate-600 hover:bg-slate-100"
                          >
                            ⋮
                          </button>

                          {openMenuRowId === row.id && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="absolute left-1.5 z-20 mt-1 w-28 rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
                            >
                              <button
                                type="button"
                                onClick={() => handleRemoveRow(row.id)}
                                className="block w-full px-3 py-1.5 text-left text-xs font-medium text-red-600 hover:bg-red-50"
                              >
                                Delete
                              </button>
                            </div>
                          )}
                        </td>

                        <td className="px-1.5 py-1.5">
                          <input
                            type="text"
                            value={row.description}
                            onChange={(e) =>
                              handleRowChange(row.id, 'description', e.target.value)
                            }
                            className="w-36 rounded border border-slate-300 px-2 py-1"
                          />
                        </td>

                        <td className="px-1.5 py-1.5">
                          <input
                            type="text"
                            value={row.size}
                            onChange={(e) =>
                              handleRowChange(row.id, 'size', e.target.value)
                            }
                            className="w-24 rounded border border-slate-300 px-1.5 py-1"
                          />
                        </td>

                        <td className="px-1.5 py-1.5">
                          <input
                            type="text"
                            value={row.density}
                            onChange={(e) =>
                              handleRowChange(row.id, 'density', e.target.value)
                            }
                            className="w-14 rounded border border-slate-300 px-1.5 py-1"
                          />
                        </td>

                        <td className="px-1.5 py-1.5">
                          <input
                            type="number"
                            step="any"
                            value={row.quantity}
                            onChange={(e) =>
                              handleRowChange(row.id, 'quantity', e.target.value)
                            }
                            className="w-14 rounded border border-slate-300 px-1.5 py-1"
                          />
                        </td>

                        <td className="px-1.5 py-1.5">
                          <input
                            type="text"
                            value={row.unit}
                            onChange={(e) =>
                              handleRowChange(row.id, 'unit', e.target.value)
                            }
                            className="w-16 rounded border border-slate-300 px-1.5 py-1"
                          />
                        </td>

                        {isAdmin && (
                          <>
                            <td className="whitespace-nowrap px-1.5 py-1.5 text-slate-700">
                              {Number(row.weightKg || 0).toFixed(2)}
                            </td>

                            <td className="px-1.5 py-1.5">
                              <input
                                type="number"
                                step="any"
                                value={row.dispatchedQty}
                                onChange={(e) =>
                                  handleRowChange(
                                    row.id,
                                    'dispatchedQty',
                                    e.target.value
                                  )
                                }
                                className="w-14 rounded border border-slate-300 px-1.5 py-1"
                              />
                            </td>

                            <td className="px-1.5 py-1.5">
                              <input
                                type="number"
                                step="any"
                                value={row.rate}
                                onChange={(e) =>
                                  handleRowChange(row.id, 'rate', e.target.value)
                                }
                                className="w-16 rounded border border-slate-300 px-1.5 py-1"
                              />
                            </td>

                            <td className="whitespace-nowrap px-1.5 py-1.5 font-semibold text-slate-800">
                              ₹{Number(row.totalPrice || 0).toFixed(2)}
                            </td>
                          </>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Desktop Save / Cancel Footer */}
            <div className="hidden lg:flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3">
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

        {/* Mobile Sticky Action Bar (< lg) */}
        <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur px-3.5 py-2.5 flex items-center gap-2 shadow-lg">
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