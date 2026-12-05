// Turns OCR text lines into product rows. It never guesses silently:
// anything it cannot find or read is left blank/null and flagged for review.

const NUM = '\\d+(?:\\.\\d+)?';
const UNIT = '(?:mm|inch|in|"|”|″)?';
const SIZE_RE = new RegExp(
  `${NUM}${UNIT}\\s*[x×*]\\s*${NUM}${UNIT}(?:\\s*[x×*]\\s*${NUM}${UNIT})?(?:\\s*\\+\\s*${NUM}${UNIT})*`,
  'iu'
);
const THK_RE = new RegExp(
  `\\b(?:thk|thickness|thick)\\b\\s*[:=\\-]?\\s*(${NUM})\\s*(mm|inch|in|"|”)?`,
  'i'
);

const PIECE_WORDS = 'pieces?|pcs?|pc|nos|nag|नग|पीस|पिस';
const BUNDLE_WORDS = 'bundles?|bdl|bundal|bandal|बंडल|बण्डल';
const END = '(?![\\p{L}\\p{M}\\p{N}])';

const QTY_LABEL_RE = new RegExp(
  `\\b(?:qty|quantity|qnty|nos?|pcs?|pc)\\b\\s*[:=\\-]?\\s*(${NUM})`,
  'iu'
);
const QTY_UNIT_RE = new RegExp(
  `(${NUM})\\s*(${PIECE_WORDS}|${BUNDLE_WORDS})${END}`,
  'iu'
);
const UNIT_WORD_RE = new RegExp(
  `(?:^|\\s)(${PIECE_WORDS}|${BUNDLE_WORDS})${END}`,
  'iu'
);
const BUNDLE_TEST = new RegExp(`^(?:${BUNDLE_WORDS})$`, 'iu');

// Matches foam density tokens like 28P, 32P, 40P, 50P, 32D, 32 density, or standalone 28/32/40/50
const DENSITY_TOKEN_RE =
  /\b(\d{2,3})\s*[pPdD]?\s*(?:density|den|d)?\b/i;

const LOW_CONFIDENCE = 65;

const unitFromWord = (w) => (BUNDLE_TEST.test(w) ? 'Bundle' : 'Piece');

function isUnclear(val) {
  if (!val) return false;
  return /\[?\bunclear\b\]?|\?{2,}/i.test(String(val).trim());
}

function cleanSlot(val) {
  if (!val) return '';
  const trimmed = String(val).trim();
  if (!trimmed || isUnclear(trimmed)) return '';
  return trimmed;
}

function normalizeDensity(rawDensity) {
  const cleaned = cleanSlot(rawDensity);
  if (!cleaned) return '';
  const match = cleaned.match(/(\d+(?:\.\d+)?)\s*[pPdD]?/);
  return match ? match[1] : cleaned;
}

function normalizeQuantity(val) {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  const cleaned = String(val).trim();
  if (!cleaned || isUnclear(cleaned)) return null;
  const match = cleaned.match(new RegExp(`^${NUM}$`));
  if (!match) return null;
  const parsed = Number(match[0]);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeUnit(rawUnit) {
  const cleaned = cleanSlot(rawUnit);
  if (!cleaned) return '';
  if (BUNDLE_TEST.test(cleaned)) return 'Bundle';
  if (new RegExp(`^(?:${PIECE_WORDS})$`, 'iu').test(cleaned)) return 'Piece';
  const match = cleaned.match(new RegExp(`(${PIECE_WORDS}|${BUNDLE_WORDS})`, 'iu'));
  return match ? unitFromWord(match[1]) : '';
}

function normaliseSize(s) {
  const cleaned = cleanSlot(s);
  if (!cleaned) return '';
  return cleaned
    .replace(/\s+/g, '')
    .replace(/[xX×*]/g, 'x')
    .replace(/[”″]/g, '"')
    .replace(/(?<=\d)(?:inch|in)(?![a-z])/gi, '"')
    .replace(/mm/gi, 'mm');
}

const countDims = (size) => size.split('+')[0].split('x').length;

function cleanDescription(text) {
  const cleaned = cleanSlot(text);
  if (!cleaned) return '';
  return cleaned
    .replace(/\b(?:size|sz|thk|thickness|qty|quantity|qnty|density|den)\b\s*[:=\-]?/gi, ' ')
    .replace(/^[^\p{L}\p{M}\p{N}]*\d{1,3}\s*[.)]\s*/u, ' ')
    .replace(/[^\p{L}\p{M}\p{N}\s().+&\-\/,'"]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[\-–—:=.,]+|[\-–—:=.,]+$/g, '')
    .trim();
}

function parsePipeLine(raw) {
  const parts = raw.split('|').map((p) => p.trim());
  if (parts.length < 2) return null;

  // Expected layout: Description | Size | Density | Ordered Quantity | Unit
  const [rawDesc = '', rawSize = '', rawDensity = '', rawQty = '', rawUnit = ''] = parts;

  const hasUnclearMarker = parts.some((p) => isUnclear(p));
  const description = cleanDescription(rawDesc);
  const size = normaliseSize(rawSize);
  const density = normalizeDensity(rawDensity);
  const quantity = normalizeQuantity(rawQty);
  const unit = normalizeUnit(rawUnit);

  return {
    description,
    size,
    density,
    quantity,
    unit,
    quantityFromPosition: false,
    hasUnclearMarker,
  };
}

function analyzeLine(raw) {
  if (raw.includes('|')) {
    const piped = parsePipeLine(raw);
    if (piped) return piped;
  }

  let text = raw.replace(/\s+/g, ' ').trim();
  const hasUnclearMarker = isUnclear(text);

  const out = {
    size: '',
    density: '',
    quantity: null,
    unit: '',
    quantityFromPosition: false,
    description: '',
    hasUnclearMarker,
  };

  const m = text.match(SIZE_RE);
  if (m) {
    out.size = normaliseSize(m[0]);
    text = text.replace(m[0], ' ');
  }

  // "Size: 73x62.5 | Thk: 150MM" means 73x62.5x150mm
  const t = text.match(THK_RE);
  if (t && out.size && countDims(out.size) === 2) {
    const unit = t[2] ? normaliseSize(t[2]) : '';
    out.size += 'x' + t[1] + unit;
    text = text.replace(t[0], ' ');
  }

  const q = text.match(QTY_LABEL_RE);
  if (q) {
    out.quantity = Number(q[1]);
    text = text.replace(q[0], ' ');
  }

  const qu = text.match(QTY_UNIT_RE);
  if (qu) {
    if (out.quantity === null) out.quantity = Number(qu[1]);
    out.unit = unitFromWord(qu[2]);
    text = text.replace(qu[0], ' ');
  }

  if (!out.unit) {
    const uw = text.match(UNIT_WORD_RE);
    if (uw) {
      out.unit = unitFromWord(uw[1]);
      text = text.replace(uw[0], ' ');
    }
  }

  if (out.quantity === null) {
    const mult = text.match(new RegExp(`(?:^|\\s)[x×]\\s*(${NUM})\\s*$`, 'i'));
    if (mult) {
      out.quantity = Number(mult[1]);
      text = text.slice(0, mult.index);
    } else if (out.size) {
      const end = text.match(new RegExp(`(?:^|[\\s\\-–—:=])(${NUM})\\s*$`));
      if (end) {
        out.quantity = Number(end[1]);
        out.quantityFromPosition = true;
        text = text.slice(0, end.index);
      }
    }
  }

  const d = text.match(DENSITY_TOKEN_RE);
  if (d) {
    out.density = normalizeDensity(d[0]);
    text = text.replace(d[0], ' ');
  }

  out.description = cleanDescription(text);
  return out;
}

function makeRow(a, confidence, sourceText) {
  const flags = [];
  if (!a.description) flags.push('no_description');
  if (!a.size) flags.push('no_size');
  if (a.quantity === null) flags.push('no_quantity');
  if (!a.unit) flags.push('no_unit');
  if (!a.density) flags.push('no_density');
  if (a.hasUnclearMarker) flags.push('unclear_ocr');
  if (a.quantityFromPosition) flags.push('quantity_from_position');
  if (typeof confidence === 'number' && confidence < LOW_CONFIDENCE) {
    flags.push('low_confidence');
  }

  return {
    description: a.description,
    size: a.size,
    density: a.density,
    quantity: a.quantity,
    unit: a.unit,
    confidence: typeof confidence === 'number' ? Math.round(confidence) : null,
    flags,
    sourceText,
  };
}

// lines: [{ text, confidence }]  ->  { rows, unmatched }
export function parseOrderLines(lines) {
  const rows = [];
  const unmatched = [];
  let activeHeading = null;

  for (const line of lines) {
    const raw = (line.text || '').trim();
    if (!raw) continue;
    if ((raw.match(/[\p{L}\p{N}]/gu) || []).length < 2) continue;

    const a = analyzeLine(raw);
    const hasDetail =
      a.size !== '' ||
      a.quantity !== null ||
      a.unit !== '' ||
      a.density !== '';
    const hasDesc = a.description.length >= 2;

    if (hasDesc && hasDetail) {
      rows.push(makeRow(a, line.confidence, raw));
    } else if (!hasDesc && hasDetail) {
      if (activeHeading) {
        activeHeading.used = true;
        const inheritedDensity = a.density || activeHeading.density || '';
        const conf =
          typeof line.confidence === 'number' &&
          typeof activeHeading.confidence === 'number'
            ? Math.round((line.confidence + activeHeading.confidence) / 2)
            : line.confidence;

        rows.push(
          makeRow(
            {
              ...a,
              description: activeHeading.description,
              density: inheritedDensity,
            },
            conf,
            `${activeHeading.source} / ${raw}`
          )
        );
      } else {
        rows.push(makeRow(a, line.confidence, raw));
      }
    } else if (hasDesc) {
      if (activeHeading && !activeHeading.used) {
        unmatched.push(activeHeading.source);
      }
      activeHeading = {
        description: a.description,
        density: a.density || '',
        confidence: line.confidence,
        source: raw,
        used: false,
      };
    } else if (a.hasUnclearMarker) {
      unmatched.push(raw);
    } else {
      unmatched.push(raw);
    }
  }

  if (activeHeading && !activeHeading.used) {
    unmatched.push(activeHeading.source);
  }

  return { rows, unmatched };
}