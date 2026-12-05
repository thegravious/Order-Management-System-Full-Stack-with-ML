import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import Order from '../models/Order.js';
import { uploadImages, UPLOAD_DIR } from '../middleware/upload.js';

const FILENAME_RE = /^[0-9a-f-]{36}\.(jpg|png|webp)$/;

// Checks the first bytes of the file, so a renamed non-image is refused
async function looksLikeImage(filePath, mimeType) {
  const fh = await fs.promises.open(filePath, 'r');
  try {
    const buf = Buffer.alloc(12);
    await fh.read(buf, 0, 12, 0);
    if (mimeType === 'image/jpeg') {
      return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    }
    if (mimeType === 'image/png') {
      return buf
        .subarray(0, 8)
        .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    }
    if (mimeType === 'image/webp') {
      return (
        buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buf.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    }
    return false;
  } finally {
    await fh.close();
  }
}

export function uploadImagesHandler(req, res) {
  uploadImages(req, res, async (err) => {
    if (err) {
      let message = err.message;
      if (err.code === 'LIMIT_FILE_SIZE') {
        message = 'Each image must be 15 MB or smaller';
      } else if (
        err.code === 'LIMIT_FILE_COUNT' ||
        err.code === 'LIMIT_UNEXPECTED_FILE'
      ) {
        message = 'You can upload up to 10 images at a time';
      }
      return res.status(400).json({ message });
    }

    try {
      const files = req.files || [];
      if (files.length === 0) {
        return res.status(400).json({ message: 'No images received' });
      }

      const images = [];
      const rejected = [];
      const seen = new Map();

      for (const f of files) {
        if (!(await looksLikeImage(f.path, f.mimetype))) {
          await fs.promises.unlink(f.path).catch(() => {});
          rejected.push({
            originalName: f.originalname,
            reason: 'File is not a valid image',
          });
          continue;
        }

        const data = await fs.promises.readFile(f.path);
        const fingerprint = crypto.createHash('sha256').update(data).digest('hex');

        const existing = await Order.findOne({ 'images.fingerprint': fingerprint })
          .select('orderId orderDate vendorName isDeleted')
          .lean();

        images.push({
          filename: f.filename,
          originalName: f.originalname,
          mimeType: f.mimetype,
          sizeBytes: f.size,
          fingerprint,
          duplicate: existing
            ? {
                orderId: existing.orderId,
                orderDate: existing.orderDate,
                vendorName: existing.vendorName,
                inRecycleBin: existing.isDeleted,
              }
            : null,
          duplicateInBatch: seen.get(fingerprint) || null,
        });
        if (!seen.has(fingerprint)) seen.set(fingerprint, f.originalname);
      }

      if (images.length === 0) {
        return res
          .status(400)
          .json({ message: 'No valid images received', rejected });
      }
      res.status(201).json({ images, rejected });
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  });
}

export function getUpload(req, res) {
  const { filename } = req.params;
  if (!FILENAME_RE.test(filename)) {
    return res.status(400).json({ message: 'Invalid file name' });
  }
  res.sendFile(path.join(UPLOAD_DIR, filename), (error) => {
    if (error && !res.headersSent) {
      res.status(404).json({ message: 'Image not found' });
    }
  });
}

export async function deleteUpload(req, res) {
  try {
    const { filename } = req.params;
    if (!FILENAME_RE.test(filename)) {
      return res.status(400).json({ message: 'Invalid file name' });
    }
    const used = await Order.exists({ 'images.filename': filename });
    if (used) {
      return res.status(409).json({
        message: 'This image belongs to a saved order and cannot be removed here',
      });
    }
    await fs.promises.unlink(path.join(UPLOAD_DIR, filename)).catch((e) => {
      if (e.code !== 'ENOENT') throw e;
    });
    res.json({ message: 'Image removed' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
}