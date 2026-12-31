// Фото с телефона весят 3–10 МБ: уменьшаем до 2048 px и заново кодируем (заодно уходят EXIF и геометка).
const MAX_SIDE = 2048;

export async function preparePhoto(file: File): Promise<{ blob: Blob; ext: "png" | "jpg" }> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bmp.width * k));
  canvas.height = Math.max(1, Math.round(bmp.height * k));
  const g = canvas.getContext("2d")!;
  const encode = (type: string) => new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("encode"))), type, 0.88));
  g.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  // Скриншоты остаются PNG (чёткий текст, прозрачность), если не тяжёлые.
  if (file.type === "image/png") {
    const png = await encode("image/png");
    if (png.size < 3_000_000) return { blob: png, ext: "png" };
  }
  g.globalCompositeOperation = "destination-over";
  g.fillStyle = "#fff";
  g.fillRect(0, 0, canvas.width, canvas.height);
  return { blob: await encode("image/jpeg"), ext: "jpg" };
}
