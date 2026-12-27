export interface PreparedImage {
  imageBase64: string;
  mimeType: string;
  previewUrl: string;
  originalSizeKb: number;
  compressedSizeKb: number;
}

const ACCEPTED_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_DIMENSION = 1600;
const MAX_RAW_FILE_BYTES = 20 * 1024 * 1024; // 20 MB before client resize
const TARGET_BASE64_CHARS = 2_800_000; // ~2.1 MB decoded, safely below Vercel 4.5 MB limit

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode this image. Please try another JPEG, PNG, or WebP photo.'));
    img.src = src;
  });
}

export async function prepareImageForUpload(file: File): Promise<PreparedImage> {
  const mime = file.type.toLowerCase();
  if (!ACCEPTED_TYPES.has(mime)) {
    throw new Error('Unsupported file type. Please upload a JPEG, PNG, or WebP photo.');
  }

  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error('This photo is too large (over 20 MB). Please choose a smaller image.');
  }

  const originalDataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(originalDataUrl);

  const longest = Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height);
  const scale = longest > MAX_DIMENSION ? MAX_DIMENSION / longest : 1;
  const width = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
  const height = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not prepare the image in this browser.');
  }

  // Paint white background in case a transparent PNG is converted to JPEG
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  let quality = 0.84;
  let dataUrl = canvas.toDataURL('image/jpeg', quality);
  let base64 = dataUrl.split(',')[1] ?? '';

  while (base64.length > TARGET_BASE64_CHARS && quality > 0.48) {
    quality -= 0.12;
    dataUrl = canvas.toDataURL('image/jpeg', quality);
    base64 = dataUrl.split(',')[1] ?? '';
  }

  if (base64.length > 4_000_000) {
    throw new Error('Could not compress the image small enough to upload. Try cropping closer to the bill or meter.');
  }

  return {
    imageBase64: base64,
    mimeType: 'image/jpeg',
    previewUrl: dataUrl,
    originalSizeKb: Math.max(1, Math.round(file.size / 1024)),
    compressedSizeKb: Math.max(1, Math.round((base64.length * 3) / 4 / 1024)),
  };
}
