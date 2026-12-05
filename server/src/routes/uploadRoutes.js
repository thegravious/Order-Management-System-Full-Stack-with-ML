import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import sharp from 'sharp';

import {
  saveImageToGridFS,
  getImageBufferFromGridFS,
  getImageBucket,
  deleteTemporaryImage,
  cleanupExpiredTemporaryImages,
} from '../services/gridfsService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const uploadsDir = path.resolve(__dirname, '../../uploads');

fs.mkdirSync(uploadsDir, { recursive: true });

const router = Router();

const ALLOWED_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024,
    files: 10,
  },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_MIMES.has(file.mimetype)) {
      return cb(
        new Error('Only .jpg, .png, and .webp images are allowed')
      );
    }

    return cb(null, true);
  },
});

function handleMulterUpload(req, res, next) {
  upload.any()(req, res, (err) => {
    if (err) {
      return res.status(400).json({
        message: err.message || 'Invalid file upload',
      });
    }

    req.files = Array.isArray(req.files) ? req.files : [];
    return next();
  });
}

async function saveProcessedFile(file) {
  const isPng = file.mimetype === 'image/png';
  const isWebp = file.mimetype === 'image/webp';

  const ext = isPng ? '.png' : isWebp ? '.webp' : '.jpg';
  const filename = `${crypto.randomUUID()}${ext}`;

  let pipeline = sharp(file.buffer).rotate();

  if (isPng) {
    pipeline = pipeline.png({ compressionLevel: 8 });
  } else if (isWebp) {
    pipeline = pipeline.webp({ quality: 88 });
  } else {
    pipeline = pipeline.jpeg({
      quality: 88,
      mozjpeg: true,
    });
  }

  const { data, info } = await pipeline.toBuffer({
    resolveWithObject: true,
  });

  const uploadedAt = new Date();

  const savedImage = await saveImageToGridFS({
    buffer: data,
    filename,
    contentType: file.mimetype,
    metadata: {
      originalName: file.originalname || filename,
      contentType: file.mimetype,
      sizeBytes: info.size,
      status: 'temporary',
      uploadedAt,
    },
  });

  return {
    filename: savedImage.id.toString(),
    gridFsId: savedImage.id.toString(),
    originalName: file.originalname || filename,
    mimeType: file.mimetype,
    size: info.size,
    sizeBytes: info.size,
    uploadedAt,
    url: `/api/uploads/${savedImage.id.toString()}`,
  };
}

// POST /api/uploads
// Saves images as temporary GridFS files.
router.post('/', handleMulterUpload, async (req, res) => {
  const uploaded = [];

  try {
    try {
      await cleanupExpiredTemporaryImages(24);
    } catch (cleanupError) {
      console.error(
        'Temporary image cleanup warning:',
        cleanupError.message
      );
    }

    const files = Array.isArray(req.files) ? req.files : [];

    if (!files.length) {
      return res.status(400).json({
        message: 'No image files uploaded',
      });
    }

    // Sequential upload allows reliable cleanup if a later file fails.
    for (const file of files) {
      uploaded.push(await saveProcessedFile(file));
    }

    return res.status(201).json({
      files: uploaded,
      uploaded,
      images: uploaded,
      filenames: uploaded.map((image) => image.filename),
      file: uploaded[0],
    });
  } catch (error) {
    console.error('Image upload error:', error);

    // Remove any files that were saved before the failure.
    for (const image of uploaded) {
      try {
        await deleteTemporaryImage(image.filename);
      } catch (cleanupError) {
        console.error(
          'Partial upload cleanup error:',
          cleanupError.message
        );
      }
    }

    return res.status(500).json({
      message: error.message || 'Failed to upload images',
    });
  }
});

// DELETE /api/uploads/:id
// Deletes temporary images only. Committed order images are protected.
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.mongo.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: 'Invalid image ID',
      });
    }

    const result = await deleteTemporaryImage(id);

    if (result.reason === 'not-found') {
      return res.status(404).json({
        message: 'Image not found',
      });
    }

    if (result.reason === 'committed') {
      return res.status(409).json({
        message: 'This image belongs to a saved order and cannot be deleted',
      });
    }

    return res.json({
      message: 'Temporary image deleted',
      deleted: true,
    });
  } catch (error) {
    console.error('Temporary image deletion error:', error);

    return res.status(500).json({
      message: error.message || 'Failed to delete temporary image',
    });
  }
});

// GET /api/uploads/:id
// Retrieves an image from GridFS.
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.mongo.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: 'Invalid image ID',
      });
    }

    const objectId = new mongoose.mongo.ObjectId(id);

    const files = await getImageBucket()
      .find({ _id: objectId })
      .toArray();

    if (!files.length) {
      return res.status(404).json({
        message: 'Image not found',
      });
    }

    const file = files[0];
    const buffer = await getImageBufferFromGridFS(id);

    const extension = file.filename
      .split('.')
      .pop()
      .toLowerCase();

    const mimeTypes = {
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      png: 'image/png',
      webp: 'image/webp',
    };

    const contentType =
      file.metadata?.contentType ||
      mimeTypes[extension] ||
      'application/octet-stream';

    res.set({
      'Content-Type': contentType,
      'Content-Length': buffer.length,
      'Content-Disposition': 'inline',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });

    return res.send(buffer);
  } catch (error) {
    console.error('GridFS image retrieval error:', error);

    return res.status(500).json({
      message: 'Failed to retrieve image',
    });
  }
});

export default router;