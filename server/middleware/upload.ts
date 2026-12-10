import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import multer from "multer";

export const UPLOAD_DIR = path.resolve(process.cwd(), "uploads");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export class ImageValidationError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const ext =
      file.mimetype === "image/png"
        ? ".png"
        : file.mimetype === "image/webp"
          ? ".webp"
          : ".jpg";
    const unique = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}${ext}`;
    cb(null, unique);
  },
});

export const imageUpload = multer({
  storage,
  limits: {
    fileSize: MAX_IMAGE_SIZE_BYTES,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(
        new ImageValidationError(
          "Unsupported file type. Only JPG, JPEG, PNG, and WEBP images are allowed."
        )
      );
      return;
    }
    cb(null, true);
  },
});

export function detectImageSignature(
  buffer: Buffer
): "image/jpeg" | "image/png" | "image/webp" | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }

  // WEBP: "RIFF" .... "WEBP"
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }

  return null;
}

export function readImageDimensions(
  buffer: Buffer,
  mimeType: string
): string | undefined {
  try {
    if (mimeType === "image/png" && buffer.length >= 24) {
      const w = buffer.readUInt32BE(16);
      const h = buffer.readUInt32BE(20);
      if (w > 0 && h > 0 && w < 30000 && h < 30000) return `${w}x${h}px`;
    }
    if (mimeType === "image/jpeg") {
      let i = 2;
      while (i < buffer.length - 9) {
        if (buffer[i] === 0xff) {
          const marker = buffer[i + 1];
          if (marker >= 0xc0 && marker <= 0xc3) {
            const h = buffer.readUInt16BE(i + 5);
            const w = buffer.readUInt16BE(i + 7);
            if (w > 0 && h > 0) return `${w}x${h}px`;
          }
          const len = buffer.readUInt16BE(i + 2);
          if (len < 2) break;
          i += 2 + len;
        } else {
          i++;
        }
      }
    }
    if (mimeType === "image/webp" && buffer.length >= 30) {
      const chunk = buffer.subarray(12, 16).toString("ascii");
      if (chunk === "VP8X") {
        const w = 1 + buffer.readUIntLE(24, 3);
        const h = 1 + buffer.readUIntLE(27, 3);
        return `${w}x${h}px`;
      }
      if (chunk === "VP8 " && buffer.length >= 30) {
        const w = buffer.readUInt16LE(26) & 0x3fff;
        const h = buffer.readUInt16LE(28) & 0x3fff;
        if (w > 0 && h > 0) return `${w}x${h}px`;
      }
      if (chunk === "VP8L" && buffer.length >= 25) {
        const bits = buffer.readUInt32LE(21);
        const w = (bits & 0x3fff) + 1;
        const h = ((bits >> 14) & 0x3fff) + 1;
        return `${w}x${h}px`;
      }
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function validateAndInspectUploadedImage(filePath: string): {
  buffer: Buffer;
  detectedMime: "image/jpeg" | "image/png" | "image/webp";
  dimensions?: string;
} {
  if (!fs.existsSync(filePath)) {
    throw new ImageValidationError("Uploaded file could not be found on server.", 400);
  }
  const buffer = fs.readFileSync(filePath);
  if (buffer.length === 0) {
    fs.unlinkSync(filePath);
    throw new ImageValidationError("Uploaded image file is empty (0 bytes).", 400);
  }
  const detectedMime = detectImageSignature(buffer);
  if (!detectedMime) {
    fs.unlinkSync(filePath);
    throw new ImageValidationError(
      "Invalid or corrupted image content. File bytes do not match JPG, PNG, or WEBP.",
      400
    );
  }
  const dimensions = readImageDimensions(buffer, detectedMime);
  return { buffer, detectedMime, dimensions };
}
