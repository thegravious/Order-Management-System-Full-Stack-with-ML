import mongoose from 'mongoose';
import Vendor from '../models/Vendor.js';

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const pickFields = (body) => {
  const fields = {};
  ['vendorId', 'name', 'contactPerson', 'phone', 'address', 'notes'].forEach(
    (key) => {
      if (body[key] !== undefined) fields[key] = body[key];
    }
  );
  return fields;
};

export async function listVendors(req, res) {
  try {
    const { search, status } = req.query;
    const filter = {};

    if (status === 'Active' || status === 'Inactive') {
      filter.status = status;
    }

    if (search && search.trim()) {
      const rx = new RegExp(escapeRegex(search.trim()), 'i');
      filter.$or = [{ vendorId: rx }, { name: rx }, { contactPerson: rx }];
    }

    const vendors = await Vendor.find(filter).sort({ name: 1 });
    res.json(vendors);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
}

export async function getVendor(req, res) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid vendor id' });
    }
    const vendor = await Vendor.findById(req.params.id);
    if (!vendor) return res.status(404).json({ message: 'Vendor not found' });
    res.json(vendor);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
}

export async function createVendor(req, res) {
  try {
    const fields = pickFields(req.body);

    if (!fields.vendorId || !String(fields.vendorId).trim()) {
      return res.status(400).json({ message: 'Vendor ID is required' });
    }
    if (!fields.name || !String(fields.name).trim()) {
      return res.status(400).json({ message: 'Vendor name is required' });
    }

    const vendor = await Vendor.create(fields);
    res.status(201).json(vendor);
  } catch (error) {
    if (error.code === 11000) {
      return res
        .status(409)
        .json({ message: 'A vendor with this Vendor ID already exists' });
    }
    res.status(500).json({ message: error.message });
  }
}

export async function updateVendor(req, res) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid vendor id' });
    }

    const fields = pickFields(req.body);

    if (fields.vendorId !== undefined && !String(fields.vendorId).trim()) {
      return res.status(400).json({ message: 'Vendor ID cannot be empty' });
    }
    if (fields.name !== undefined && !String(fields.name).trim()) {
      return res.status(400).json({ message: 'Vendor name cannot be empty' });
    }

    const vendor = await Vendor.findByIdAndUpdate(req.params.id, fields, {
      new: true,
      runValidators: true,
    });
    if (!vendor) return res.status(404).json({ message: 'Vendor not found' });
    res.json(vendor);
  } catch (error) {
    if (error.code === 11000) {
      return res
        .status(409)
        .json({ message: 'A vendor with this Vendor ID already exists' });
    }
    res.status(500).json({ message: error.message });
  }
}

export async function setVendorStatus(req, res) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid vendor id' });
    }

    const { status } = req.body;
    if (status !== 'Active' && status !== 'Inactive') {
      return res
        .status(400)
        .json({ message: 'Status must be Active or Inactive' });
    }

    const vendor = await Vendor.findByIdAndUpdate(
      req.params.id,
      { status },
      { new: true }
    );
    if (!vendor) return res.status(404).json({ message: 'Vendor not found' });
    res.json(vendor);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
}

export async function deleteVendor(req, res) {
  try {
    const rawId = String(req.params.id || '').trim();
    if (!rawId) {
      return res.status(400).json({ message: 'Vendor ID is required' });
    }

    const filter = mongoose.isValidObjectId(rawId)
      ? { $or: [{ _id: rawId }, { vendorId: rawId }] }
      : { vendorId: rawId };

    const vendor = await Vendor.findOneAndDelete(filter);
    if (!vendor) {
      return res.status(404).json({ message: 'Vendor not found' });
    }

    res.json({ message: 'Vendor deleted', vendor });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
}