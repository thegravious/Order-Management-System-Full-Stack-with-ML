const VALID_PROVIDERS = new Set(["gemini", "custom"]);

function normalizeProvider(raw) {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().toLowerCase();
  if (["ml", "paddleocr", "python", "custom_ml", "custom-ml"].includes(cleaned)) {
    return "custom";
  }
  if (["ai", "gemini_ai", "gemini-ai"].includes(cleaned)) {
    return "gemini";
  }
  return VALID_PROVIDERS.has(cleaned) ? cleaned : null;
}

function isUserAdmin(user) {
  if (!user) return false;
  if (user.isAdmin === true || user.admin === true) return true;
  if (typeof user.role === "string" && user.role.trim().toLowerCase() === "admin") {
    return true;
  }
  return false;
}

/**
 * Attaches req.ocrConfig = { provider, requestedProvider, isAdmin, defaultProvider }.
 * Non-admin users are locked to defaultProvider (.env OCR_PROVIDER, default "custom").
 * Admin users may pass ocrProvider via req.body, req.query, or x-ocr-provider header.
 */
export function attachOcrProvider(req, _res, next) {
  const defaultProvider =
    normalizeProvider(process.env.OCR_PROVIDER) ||
    normalizeProvider(process.env.DEFAULT_OCR_PROVIDER) ||
    "custom";

  const requestedProvider =
    normalizeProvider(req.body?.ocrProvider) ||
    normalizeProvider(req.query?.ocrProvider) ||
    normalizeProvider(req.headers["x-ocr-provider"]) ||
    null;

  const admin = isUserAdmin(req.user);

  const provider =
    admin && requestedProvider ? requestedProvider : defaultProvider;

  req.ocrConfig = {
    provider,
    requestedProvider,
    isAdmin: admin,
    defaultProvider,
  };

  return next();
}