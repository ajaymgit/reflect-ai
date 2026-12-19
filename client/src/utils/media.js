/**
 * Client-side media processing for journal photos & videos.
 * Compresses images before encoding to base64 Data URLs so uploads stay fast,
 * and validates video size and format.
 */

const MAX_IMAGE_DIMENSION = 1600;
const IMAGE_QUALITY = 0.85;
const MAX_VIDEO_BYTES = 25 * 1024 * 1024; // 25 MB max for video
const MAX_TOTAL_MEDIA = 12;

export function compressImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Failed to read image file "${file.name}"`));
    reader.onload = (e) => {
      const img = new Image();
      img.onerror = () => reject(new Error(`Could not load image "${file.name}"`));
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        if (width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION) {
          if (width > height) {
            height = Math.round((height * MAX_IMAGE_DIMENSION) / width);
            width = MAX_IMAGE_DIMENSION;
          } else {
            width = Math.round((width * MAX_IMAGE_DIMENSION) / height);
            height = MAX_IMAGE_DIMENSION;
          }
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);

        const mime = file.type === "image/png" ? "image/png" : "image/jpeg";
        const dataUrl = canvas.toDataURL(mime, IMAGE_QUALITY);
        resolve({
          type: "image",
          url: dataUrl,
          name: file.name,
          mimeType: mime,
        });
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

export function readVideo(file) {
  return new Promise((resolve, reject) => {
    if (file.size > MAX_VIDEO_BYTES) {
      return reject(new Error(`Video "${file.name}" exceeds the 25MB limit.`));
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Failed to read video file "${file.name}"`));
    reader.onload = (e) => {
      resolve({
        type: "video",
        url: e.target.result,
        name: file.name,
        mimeType: file.type || "video/mp4",
      });
    };
    reader.readAsDataURL(file);
  });
}

export async function processMediaFiles(files, existingCount = 0) {
  const fileList = Array.from(files || []);
  const remainingSlots = Math.max(0, MAX_TOTAL_MEDIA - existingCount);
  const toProcess = fileList.slice(0, remainingSlots);

  const errors = [];
  const results = [];

  if (fileList.length > remainingSlots) {
    errors.push(`Maximum of ${MAX_TOTAL_MEDIA} media items allowed per entry.`);
  }

  for (const file of toProcess) {
    try {
      if (file.type.startsWith("image/")) {
        const item = await compressImage(file);
        results.push(item);
      } else if (file.type.startsWith("video/")) {
        const item = await readVideo(file);
        results.push(item);
      } else {
        errors.push(`"${file.name}" is not a supported photo or video.`);
      }
    } catch (err) {
      errors.push(err.message || `Failed to process "${file.name}".`);
    }
  }

  return { items: results, errors };
}
