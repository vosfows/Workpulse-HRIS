import { MAX_ANNOUNCEMENT_IMAGE_DATA_URI_LENGTH } from "@/lib/constants";

const ALLOWED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
]);

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not read that image file"));
    img.src = src;
  });
}

export async function compressImageFileToDataUri(
  file: File,
  options?: { maxWidth?: number; quality?: number }
): Promise<string> {
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    throw new Error("Please select a PNG, JPEG, or WebP image file");
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error("Image file is too large (max 10 MB before compression)");
  }

  const maxWidth = options?.maxWidth ?? 1200;
  const initialQuality = options?.quality ?? 0.82;
  const objectUrl = URL.createObjectURL(file);

  try {
    const img = await loadImage(objectUrl);
    const scale = img.width > maxWidth ? maxWidth / img.width : 1;
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Your browser could not process that image");
    }

    // Fill soft white backdrop before drawing so transparent PNGs stay clean if JPEG encoded
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const attempts: Array<{ mime: string; quality: number }> = [
      { mime: "image/webp", quality: initialQuality },
      { mime: "image/jpeg", quality: initialQuality },
      { mime: "image/webp", quality: 0.68 },
      { mime: "image/jpeg", quality: 0.68 },
      { mime: "image/jpeg", quality: 0.55 },
    ];

    for (const attempt of attempts) {
      const dataUri = canvas.toDataURL(attempt.mime, attempt.quality);
      if (
        dataUri.startsWith("data:image/") &&
        dataUri.length <= MAX_ANNOUNCEMENT_IMAGE_DATA_URI_LENGTH
      ) {
        return dataUri;
      }
    }

    throw new Error(
      "Compressed image still exceeds size limit — try a smaller photo"
    );
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
