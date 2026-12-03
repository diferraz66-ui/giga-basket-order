export const PRODUCT_IMAGE_MAX_SIZE = 1200;
export const PRODUCT_IMAGE_QUALITY = 0.82;
export const PRODUCT_IMAGE_REDUCED_QUALITY = 0.72;
export const PRODUCT_IMAGE_TARGET_SIZE = 450 * 1024;
export const PRODUCT_IMAGE_MAX_UPLOAD_SIZE = 600 * 1024;
export const PRODUCT_IMAGE_SOURCE_MAX_SIZE = 20 * 1024 * 1024;

export function fitProductImage(width: number, height: number) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error("Dimensões de imagem inválidas");
  }
  const scale = Math.min(1, PRODUCT_IMAGE_MAX_SIZE / width, PRODUCT_IMAGE_MAX_SIZE / height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function loadImage(file: File) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Não foi possível ler a imagem"));
    };
    image.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, type: "image/webp" | "image/jpeg", quality: number) {
  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, type, quality);
  });
}

function drawCanvas(image: HTMLImageElement) {
  const dimensions = fitProductImage(image.naturalWidth, image.naturalHeight);
  const canvas = document.createElement("canvas");
  // Mantém o enquadramento quadrado e o fundo branco já usado no catálogo.
  canvas.width = PRODUCT_IMAGE_MAX_SIZE;
  canvas.height = PRODUCT_IMAGE_MAX_SIZE;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Este navegador não consegue otimizar a imagem");
  context.fillStyle = "#FFFFFF";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(
    image,
    Math.round((canvas.width - dimensions.width) / 2),
    Math.round((canvas.height - dimensions.height) / 2),
    dimensions.width,
    dimensions.height,
  );
  return canvas;
}

export async function optimizeProductImage(file: File) {
  if (!file.type.startsWith("image/")) throw new Error("Selecione um arquivo de imagem válido.");
  if (file.size > PRODUCT_IMAGE_SOURCE_MAX_SIZE) {
    throw new Error("A foto original deve ter até 20 MB.");
  }

  const image = await loadImage(file);
  try {
    const canvas = drawCanvas(image);
    let type: "image/webp" | "image/jpeg" = "image/webp";
    let blob = await canvasToBlob(canvas, type, PRODUCT_IMAGE_QUALITY);

    // Navegadores sem suporte real a WebP retornam outro MIME ou null.
    if (!blob || blob.type !== "image/webp") {
      type = "image/jpeg";
      blob = await canvasToBlob(canvas, type, PRODUCT_IMAGE_QUALITY);
    }
    if (!blob || blob.type !== type) throw new Error("Não foi possível converter a imagem.");

    if (blob.size > PRODUCT_IMAGE_TARGET_SIZE) {
      const reduced = await canvasToBlob(canvas, type, PRODUCT_IMAGE_REDUCED_QUALITY);
      if (reduced && reduced.type === type) blob = reduced;
    }

    const extensionIndex = file.name.lastIndexOf(".");
    const baseName = (extensionIndex > 0 ? file.name.slice(0, extensionIndex) : file.name) || "produto";
    const extension = type === "image/webp" ? "webp" : "jpg";
    return new File([blob], `${baseName}.${extension}`, { type, lastModified: Date.now() });
  } finally {
    image.src = "";
  }
}
