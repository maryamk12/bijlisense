import { ApiError } from './gemini.ts';
import type {
  AppLanguage,
  DecodedBill,
  DraftComplaintRequest,
  ExplainChargesRequest,
  SavingTipsRequest,
} from './types.ts';

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB decoded cap (fits comfortably inside Vercel limits)
const BASE64_PATTERN = /^[A-Za-z0-9+/=\s]+$/;

export interface ValidatedImagePayload {
  mimeType: string;
  base64Data: string;
}

function sniffImageMime(bytes: Buffer): string | null {
  if (bytes.length < 12) return null;
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  // WEBP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

export function validateImageUpload(body: unknown): ValidatedImagePayload {
  if (!body || typeof body !== 'object') {
    throw new ApiError(400, 'Please upload a valid image file.', 'INVALID_IMAGE');
  }

  const record = body as Record<string, unknown>;
  const rawBase64 = typeof record.imageBase64 === 'string' ? record.imageBase64.trim() : '';
  const declaredMime = typeof record.mimeType === 'string' ? record.mimeType.trim().toLowerCase() : '';

  if (!rawBase64) {
    throw new ApiError(400, 'No image data was received. Please select a photo and try again.', 'MISSING_IMAGE');
  }

  let dataPart = rawBase64;
  let effectiveMime = declaredMime;
  if (rawBase64.startsWith('data:')) {
    const match = rawBase64.match(/^data:([^;]+);base64,(.+)$/s);
    if (!match) {
      throw new ApiError(400, 'The uploaded image format could not be read.', 'INVALID_DATA_URL');
    }
    effectiveMime = match[1].toLowerCase();
    dataPart = match[2];
  }

  const compactBase64 = dataPart.replace(/\s+/g, '');
  if (!BASE64_PATTERN.test(compactBase64)) {
    throw new ApiError(400, 'The uploaded image appears to be corrupted.', 'INVALID_BASE64');
  }

  if (effectiveMime === 'image/jpg') {
    effectiveMime = 'image/jpeg';
  }

  if (!ALLOWED_IMAGE_MIMES.has(effectiveMime)) {
    throw new ApiError(400, 'Only JPEG, PNG, and WebP photos are supported.', 'UNSUPPORTED_MIME');
  }

  const approxBytes = Math.floor((compactBase64.length * 3) / 4);
  if (approxBytes > MAX_IMAGE_BYTES) {
    throw new ApiError(413, 'Image is too large. Please upload a photo smaller than 5 MB.', 'IMAGE_TOO_LARGE');
  }

  const buffer = Buffer.from(compactBase64, 'base64');
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new ApiError(413, 'Image is too large. Please upload a photo smaller than 5 MB.', 'IMAGE_TOO_LARGE');
  }

  const sniffed = sniffImageMime(buffer);
  if (!sniffed || !ALLOWED_IMAGE_MIMES.has(sniffed)) {
    throw new ApiError(400, 'The uploaded file is not a valid JPEG, PNG, or WebP image.', 'INVALID_IMAGE_CONTENT');
  }

  return {
    mimeType: sniffed,
    base64Data: buffer.toString('base64'),
  };
}

export function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export function cleanNullableText(value: unknown, maxLen: number): string | null {
  const cleaned = cleanText(value, maxLen);
  return cleaned.length > 0 ? cleaned : null;
}

export function cleanFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value.replace(/,/g, '').trim());
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

export function validateLanguage(value: unknown): AppLanguage {
  return value === 'ur' ? 'ur' : 'en';
}

export function validateExplainChargesRequest(body: unknown): ExplainChargesRequest {
  if (!body || typeof body !== 'object') {
    throw new ApiError(400, 'Invalid request payload.');
  }
  const rec = body as Record<string, unknown>;
  if (!Array.isArray(rec.charges) || rec.charges.length === 0) {
    throw new ApiError(400, 'Please include at least one charge line to explain.');
  }
  if (rec.charges.length > 50) {
    throw new ApiError(400, 'Too many charge lines in one request (maximum 50).');
  }

  const charges = rec.charges.map((item, idx) => {
    const entry = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const label = cleanText(entry.label, 120);
    if (!label) {
      throw new ApiError(400, `Charge row ${idx + 1} is missing a label.`);
    }
    return {
      id: cleanText(entry.id, 64) || `charge-${idx + 1}`,
      label,
      amount: cleanFiniteNumber(entry.amount),
      category: cleanNullableText(entry.category, 60),
    };
  });

  return {
    company: cleanNullableText(rec.company, 100),
    billingMonth: cleanNullableText(rec.billingMonth, 60),
    charges,
  };
}

export function validateSavingTipsRequest(body: unknown): SavingTipsRequest {
  if (!body || typeof body !== 'object') {
    throw new ApiError(400, 'Invalid meter summary payload.');
  }
  const rec = body as Record<string, unknown>;
  const unitsSinceBill = cleanFiniteNumber(rec.unitsSinceBill);
  const daysElapsed = cleanFiniteNumber(rec.daysElapsed);
  const dailyAverage = cleanFiniteNumber(rec.dailyAverage);
  const projectedUnits30Days = cleanFiniteNumber(rec.projectedUnits30Days);
  const unitLimit = cleanFiniteNumber(rec.unitLimit);

  if (
    unitsSinceBill === null ||
    daysElapsed === null ||
    dailyAverage === null ||
    projectedUnits30Days === null ||
    unitLimit === null
  ) {
    throw new ApiError(400, 'Please provide valid meter calculation values.');
  }
  if (daysElapsed <= 0 || unitLimit <= 0 || unitsSinceBill < 0) {
    throw new ApiError(400, 'Meter calculation numbers must be positive values.');
  }

  return {
    unitsSinceBill,
    daysElapsed,
    dailyAverage,
    projectedUnits30Days,
    unitLimit,
    exceedsLimit: projectedUnits30Days > unitLimit,
    language: validateLanguage(rec.language),
  };
}

export function sanitizeBillForPrompt(raw: unknown): DecodedBill {
  const rec = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawCharges = Array.isArray(rec.charges) ? rec.charges.slice(0, 50) : [];
  const charges = rawCharges.map((c, idx) => {
    const item = (c && typeof c === 'object' ? c : {}) as Record<string, unknown>;
    return {
      id: cleanText(item.id, 64) || `charge-${idx + 1}`,
      label: cleanText(item.label, 120) || 'Unnamed charge',
      amount: cleanFiniteNumber(item.amount),
      category: cleanNullableText(item.category, 60),
      explanationEn: cleanText(item.explanationEn, 500),
      explanationUr: cleanText(item.explanationUr, 500),
      needsReview: Boolean(item.needsReview),
    };
  });

  const notes = Array.isArray(rec.notes)
    ? rec.notes
        .filter((n): n is string => typeof n === 'string')
        .map((n) => cleanText(n, 240))
        .filter(Boolean)
        .slice(0, 10)
    : [];

  return {
    company: cleanNullableText(rec.company, 120),
    billingMonth: cleanNullableText(rec.billingMonth, 60),
    consumerName: cleanNullableText(rec.consumerName, 120),
    referenceNumber: cleanNullableText(rec.referenceNumber, 80),
    readingDate: cleanNullableText(rec.readingDate, 40),
    issueDate: cleanNullableText(rec.issueDate, 40),
    previousReading: cleanFiniteNumber(rec.previousReading),
    presentReading: cleanFiniteNumber(rec.presentReading),
    units: cleanFiniteNumber(rec.units),
    amountPayableWithinDueDate: cleanFiniteNumber(rec.amountPayableWithinDueDate),
    amountPayableAfterDueDate: cleanFiniteNumber(rec.amountPayableAfterDueDate),
    dueDate: cleanNullableText(rec.dueDate, 40),
    charges,
    notes,
  };
}

export function validateDraftComplaintRequest(body: unknown): DraftComplaintRequest {
  if (!body || typeof body !== 'object') {
    throw new ApiError(400, 'Invalid complaint request payload.');
  }
  const rec = body as Record<string, unknown>;
  const problemDescription = cleanText(rec.problemDescription, 2000);
  if (problemDescription.length < 10) {
    throw new ApiError(400, 'Please describe the billing problem in at least a short sentence (10+ characters).');
  }

  return {
    bill: sanitizeBillForPrompt(rec.bill),
    problemDescription,
    senderName: cleanText(rec.senderName, 120),
    senderPhone: cleanText(rec.senderPhone, 40),
    senderAddress: cleanText(rec.senderAddress, 300),
    language: validateLanguage(rec.language),
  };
}
