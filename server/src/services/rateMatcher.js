function normText(val = '') {
  return String(val)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s.+"]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normSize(val = '') {
  return String(val)
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[x×*]/g, 'x')
    .replace(/[”″]/g, '"')
    .trim();
}

function normDensity(val = '') {
  const m = String(val).match(/(\d+(?:\.\d+)?)/);
  return m ? m[1] : '';
}

function computeTotal(quantity, rate) {
  if (typeof quantity !== 'number' || Number.isNaN(quantity)) return null;
  if (typeof rate !== 'number' || Number.isNaN(rate)) return null;
  return Number((quantity * rate).toFixed(2));
}

/**
 * Matches parsed OCR rows against RateMaster documents for a single vendor.
 * @param {Array} rows - Rows returned by parseOrderLines()
 * @param {Array} rateEntries - RateMaster docs matching { vendorId: vendorId.toUpperCase() }
 */
export function applyVendorRates(rows, rateEntries = []) {
  const normalizedRates = rateEntries.map((entry) => {
    const numericRate =
      typeof entry.rate === 'number' && Number.isFinite(entry.rate)
        ? entry.rate
        : null;

    return {
      raw: entry,
      category: (entry.category || '').trim(),
      productNorm: normText(entry.product || ''),
      sizeNorm: normSize(entry.size || ''),
      densityNorm: normDensity(entry.density || ''),
      rateBasis: (entry.rateBasis || '').trim(),
      rate: numericRate,
      rateText: (entry.rateText || '').trim(),
    };
  });

  return rows.map((row) => {
    const flags = [...(row.flags || [])];
    const rowDesc = normText(row.description);
    const rowSize = normSize(row.size);
    const rowDensity = normDensity(row.density);
    const rowUnitNorm = normText(row.unit || '');

    let bestMatch = null;
    let bestScore = 0;

    for (const item of normalizedRates) {
      // Skip entries that have neither a numeric rate nor rateText
      if (item.rate === null && !item.rateText) continue;

      // Require matching density when the rate entry defines one
      if (item.densityNorm && rowDensity && item.densityNorm !== rowDensity) {
        continue;
      }
      if (item.densityNorm && !rowDensity) {
        continue;
      }

      // Require matching size when the rate entry defines one
      if (item.sizeNorm && rowSize && item.sizeNorm !== rowSize) {
        continue;
      }

      let score = 0;

      if (item.productNorm) {
        if (rowDesc === item.productNorm) {
          score += 4;
        } else if (
          rowDesc.includes(item.productNorm) ||
          item.productNorm.includes(rowDesc)
        ) {
          score += 2;
        } else {
          continue;
        }
      }

      if (item.sizeNorm && rowSize && item.sizeNorm === rowSize) {
        score += 3;
      }

      if (item.densityNorm && rowDensity && item.densityNorm === rowDensity) {
        score += 2;
      }

      if (item.rateBasis && rowUnitNorm) {
        const basisNorm = normText(item.rateBasis);
        if (
          basisNorm.includes(rowUnitNorm) ||
          (rowUnitNorm === 'piece' && /\b(pc|pcs|piece)\b/.test(basisNorm)) ||
          (rowUnitNorm === 'bundle' && /\b(bdl|bundle)\b/.test(basisNorm))
        ) {
          score += 1;
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestMatch = item;
      }
    }

    if (bestMatch) {
      const rate = bestMatch.rate;
      const totalPrice = computeTotal(row.quantity, rate);

      if (rate === null && !flags.includes('rate_not_numeric')) {
        flags.push('rate_not_numeric');
      }
      if (rate !== null && totalPrice === null && !flags.includes('no_quantity')) {
        flags.push('no_quantity');
      }

      return {
        ...row,
        category: bestMatch.category,
        rate,
        rateText: bestMatch.rateText,
        rateBasis: bestMatch.rateBasis,
        totalPrice,
        rateMasterId: bestMatch.raw._id || null,
        flags,
      };
    }

    if (!flags.includes('rate_not_found')) {
      flags.push('rate_not_found');
    }

    return {
      ...row,
      category: '',
      rate: null,
      rateText: '',
      rateBasis: '',
      totalPrice: null,
      rateMasterId: null,
      flags,
    };
  });
}