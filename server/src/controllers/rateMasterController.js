import mongoose from 'mongoose';
import RateMaster from '../models/RateMaster.js';
import Vendor from '../models/Vendor.js';
import { logActivity } from '../services/activityLogger.js';

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const clean = (v) => (v === undefined || v === null ? '' : String(v).trim());

// Excel wraps cells containing a double quote in quotes ("75x36x1""")
function unquote(v) {
  const s = clean(v);
  if (s.length >= 2 && s.startsWith('"') && s.endsWith('"')) {
    return s.slice(1, -1).replace(/""/g, '"').trim();
  }
  return s;
}

// a lone "-" means "no value"
const dashToBlank = (v) => (v === '-' ? '' : v);

function parseRate(value) {
  const raw = clean(value);
  if (!raw) return { rate: null, rateText: '' };
  const cleaned = raw.replace(/,/g, '');
  if (/^\d+(\.\d+)?$/.test(cleaned)) {
    return { rate: Number(cleaned), rateText: '' };
  }
  return { rate: null, rateText: raw };
}

function formatRateLabel(doc) {
  if (doc.rate !== null && doc.rate !== undefined) return `₹${doc.rate}`;
  if (doc.rateText) return doc.rateText;
  return 'No rate';
}

async function addVendorNames(items) {
  const ids = [...new Set(items.map((i) => i.vendorId))];
  const vendors = await Vendor.find({ vendorId: { $in: ids } }).select(
    'vendorId name'
  );
  const names = Object.fromEntries(vendors.map((v) => [v.vendorId, v.name]));
  return items.map((i) => ({ ...i, vendorName: names[i.vendorId] || '' }));
}

export async function listRates(req, res) {
  try {
    const { search, vendorId, category, issue } = req.query;
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit) || 100, 1), 500);

    const filter = {};
    if (vendorId) filter.vendorId = vendorId.trim().toUpperCase();
    if (category) filter.category = category;
    if (issue === 'missing') {
      filter.rate = null;
      filter.rateText = '';
    }
    if (issue === 'text') filter.rateText = { $ne: '' };

    if (search && search.trim()) {
      const rx = new RegExp(escapeRegex(search.trim()), 'i');
      filter.$or = [
        { product: rx },
        { size: rx },
        { density: rx },
        { vendorId: rx },
      ];
    }

    const total = await RateMaster.countDocuments(filter);
    const rows = await RateMaster.find(filter)
      .sort({ vendorId: 1, category: 1, product: 1, size: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    const items = await addVendorNames(rows);
    res.json({ items, total, page, pages: Math.ceil(total / limit) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
}

export async function getFilters(req, res) {
  try {
    const codes = (await RateMaster.distinct('vendorId')).sort();
    const categories = (await RateMaster.distinct('category')).sort();
    const vendors = await addVendorNames(codes.map((vendorId) => ({ vendorId })));
    res.json({ vendors, categories });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
}

export async function createRate(req, res) {
  try {
    const b = req.body;
    if (!clean(b.vendorId)) {
      return res.status(400).json({ message: 'Vendor is required' });
    }
    if (!clean(b.category)) {
      return res.status(400).json({ message: 'Category is required' });
    }
    const doc = await RateMaster.create({
      vendorId: b.vendorId,
      category: b.category,
      product: clean(b.product),
      density: clean(b.density),
      size: clean(b.size),
      rateBasis: clean(b.rateBasis),
      notes: clean(b.notes),
      ...parseRate(b.rate),
    });

    const label = doc.product || doc.category;
    await logActivity({
      action: 'rate_created',
      entityType: 'rate_master',
      entityId: String(doc._id),
      title: `Added rate for ${label}`,
      details: `${String(doc.vendorId).trim().toUpperCase()} · ${formatRateLabel(doc)}${doc.size ? ` · ${doc.size}` : ''}`,
      meta: { vendorId: doc.vendorId, category: doc.category },
    });

    res.status(201).json(doc);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
}

export async function updateRate(req, res) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid rate id' });
    }
    const b = req.body;
    if (!clean(b.vendorId)) {
      return res.status(400).json({ message: 'Vendor is required' });
    }
    if (!clean(b.category)) {
      return res.status(400).json({ message: 'Category is required' });
    }
    const doc = await RateMaster.findByIdAndUpdate(
      req.params.id,
      {
        vendorId: b.vendorId,
        category: b.category,
        product: clean(b.product),
        density: clean(b.density),
        size: clean(b.size),
        rateBasis: clean(b.rateBasis),
        notes: clean(b.notes),
        ...parseRate(b.rate),
      },
      { new: true, runValidators: true }
    );
    if (!doc) return res.status(404).json({ message: 'Rate not found' });

    const label = doc.product || doc.category;
    await logActivity({
      action: 'rate_updated',
      entityType: 'rate_master',
      entityId: String(doc._id),
      title: `Updated rate for ${label}`,
      details: `${String(doc.vendorId).trim().toUpperCase()} · ${formatRateLabel(doc)}${doc.size ? ` · ${doc.size}` : ''}`,
      meta: { vendorId: doc.vendorId, category: doc.category },
    });

    res.json(doc);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
}

export async function deleteRate(req, res) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid rate id' });
    }
    const doc = await RateMaster.findByIdAndDelete(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Rate not found' });

    const label = doc.product || doc.category;
    await logActivity({
      action: 'rate_deleted',
      entityType: 'rate_master',
      entityId: String(doc._id),
      title: `Deleted rate for ${label}`,
      details: `${String(doc.vendorId).trim().toUpperCase()} · ${formatRateLabel(doc)}`,
      meta: { vendorId: doc.vendorId, category: doc.category },
    });

    res.json({ message: 'Rate deleted' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
}

export async function importRates(req, res) {
  try {
    const text = clean(req.body.text);
    const replaceExisting = req.body.replaceExisting === true;
    if (!text) {
      return res.status(400).json({ message: 'Paste some rate lines first' });
    }

    const docs = [];
    const errors = [];
    const lines = text.split(/\r?\n/);

    lines.forEach((line, index) => {
      if (!line.trim()) return;
      const lineNo = index + 1;
      const cols = line.split('\t').map(unquote);

      if (cols.length > 7) {
        errors.push({ line: lineNo, reason: 'More than 7 columns', text: line });
        return;
      }
      while (cols.length < 7) cols.push('');

      const [vendorId, category, product, density, size, rateBasis, rateRaw] =
        cols;

      if (!/^V\d+$/i.test(vendorId)) {
        errors.push({
          line: lineNo,
          reason: 'Vendor code not recognised (expected like V0223)',
          text: line,
        });
        return;
      }
      if (!category) {
        errors.push({ line: lineNo, reason: 'Category is missing', text: line });
        return;
      }

      docs.push({
        vendorId: vendorId.toUpperCase(),
        category,
        product,
        density: dashToBlank(density),
        size: dashToBlank(size),
        rateBasis,
        ...parseRate(rateRaw),
      });
    });

    if (docs.length === 0) {
      return res.status(400).json({
        message: 'No valid rate lines found',
        errors: errors.slice(0, 50),
      });
    }

    const vendorCodes = [...new Set(docs.map((d) => d.vendorId))];
    let removed = 0;
    if (replaceExisting) {
      const del = await RateMaster.deleteMany({ vendorId: { $in: vendorCodes } });
      removed = del.deletedCount;
    }

    await RateMaster.insertMany(docs);

    await logActivity({
      action: replaceExisting ? 'rates_replaced_import' : 'rates_imported',
      entityType: 'rate_master',
      entityId: vendorCodes.join(', '),
      title: `Imported ${docs.length} rate(s)`,
      details: `Vendors: ${vendorCodes.join(', ')}${replaceExisting ? ` · Replaced ${removed} old rate(s)` : ''}`,
      meta: {
        imported: docs.length,
        removedOldRates: removed,
        replaceExisting,
        vendorCodes,
      },
    });

    res.status(201).json({
      imported: docs.length,
      skipped: errors.length,
      removedOldRates: removed,
      vendorCodes,
      missingRates: docs.filter((d) => d.rate === null && !d.rateText).length,
      textRates: docs.filter((d) => d.rateText).length,
      errors: errors.slice(0, 50),
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
}