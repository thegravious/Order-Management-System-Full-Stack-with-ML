
import Setting from '../models/Setting.js';

const VALID_PROVIDERS = new Set(['gemini', 'custom']);

function normalizeProvider(raw) {
  if (typeof raw !== 'string') return null;

  const cleaned = raw.trim().toLowerCase();

  if (['ml', 'paddleocr', 'python', 'custom_ml', 'custom-ml'].includes(cleaned)) {
    return 'custom';
  }

  if (['ai', 'gemini_ai', 'gemini-ai'].includes(cleaned)) {
    return 'gemini';
  }

  return VALID_PROVIDERS.has(cleaned) ? cleaned : null;
}

function isUserAdmin(user) {
  if (!user) return false;

  if (user.isAdmin === true || user.admin === true) {
    return true;
  }

  if (
    typeof user.role === 'string' &&
    user.role.trim().toLowerCase() === 'admin'
  ) {
    return true;
  }

  return false;
}

/**
 * Attaches req.ocrConfig to every OCR request.
 *
 * The OCR provider is read from the global MongoDB settings document.
 * All users and devices use the same provider.
 *
 * Client-side provider values and request headers are ignored.
 *
 * req.ocrConfig = {
 *   provider,
 *   requestedProvider,
 *   isAdmin,
 *   defaultProvider
 * }
 */
export async function attachOcrProvider(req, _res, next) {
  try {
    const settings = await Setting.findOne({ key: 'global' })
      .select('ocrProvider')
      .lean();

    const globalProvider =
      normalizeProvider(settings?.ocrProvider) || 'custom';

    req.ocrConfig = {
      provider: globalProvider,
      requestedProvider: null,
      isAdmin: isUserAdmin(req.user),
      defaultProvider: globalProvider,
    };

    return next();
  } catch (error) {
    return next(error);
  }
}
