import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import multer from 'multer';
import sharp from 'sharp';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const uploadsDir = path.resolve(__dirname, '../../uploads');
fs.mkdirSync(uploadsDir, { recursive: true });

const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ACCEPTED_FIELD_NAMES = new Set(['files', 'file', 'images', 'image', 'slip', 'slips']);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024,
    files: 10,
  },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_MIMES.has(file.mimetype)) {
      return cb(new Error('Only .jpg, .png, and .webp images are allowed'));
    }
    return cb(null, true);
  },
});

function handleMulterUpload(req, res, next) {
  upload.any()(req, res, (err) => {
    if (err) {
      return res.status(400).json({ message: err.message || 'Invalid file upload' });
    }
    const allFiles = Array.isArray(req.files) ? req.files : [];
    req.files = allFiles.filter(
      (f) => !f.fieldname || ACCEPTED_FIELD_NAMES.has(f.fieldname) || allFiles.length > 0
    );
    return next();
  });
}

async function saveProcessedFile(file) {
  const isPng = file.mimetype === 'image/png';
  const isWebp = file.mimetype === 'image/webp';
  const ext = isPng ? '.png' : isWebp ? '.webp' : '.jpg';
  const filename = `${crypto.randomUUID()}${ext}`;
  const outPath = path.join(uploadsDir, filename);

  let pipeline = sharp(file.buffer).rotate();
  if (isPng) {
    pipeline = pipeline.png({ compressionLevel: 8 });
  } else if (isWebp) {
    pipeline = pipeline.webp({ quality: 88 });
  } else {
    pipeline = pipeline.jpeg({ quality: 88, mozjpeg: true });
  }

  await pipeline.toFile(outPath);
  const stat = await fs.promises.stat(outPath);

  return {
    filename,
    originalName: file.originalname || filename,
    mimeType: file.mimetype,
    size: stat.size,
    url: `/api/uploads/${filename}`,
  };
}

const router = Router();

router.post('/', handleMulterUpload, async (req, res) => {
  try {
    const files = Array.isArray(req.files) ? req.files : [];
    if (files.length === 0) {
      return res.status(400).json({ message: 'No image files uploaded' });
    }

    const uploaded = await Promise.all(files.map(saveProcessedFile));

    return res.status(201).json({
      files: uploaded,
      uploaded,
      file: uploaded[0],
    });
  } catch (err) {
    return res.status(500).json({ message: err.message || 'Failed to upload images' });
  }
});

export default router;