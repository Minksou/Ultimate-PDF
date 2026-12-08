import { drawCentered, encodable, isolate, openForStamp, visualSize } from './stamp';

export interface WatermarkOptions {
  text: string;
  /** Taille relative à la page : 0,5 = la moitié de la diagonale. */
  scale: number;
  color: [number, number, number];
  opacity: number;
  layout: 'diagonal' | 'horizontal' | 'mosaic';
  bold: boolean;
}

export async function addWatermark(bytes: Uint8Array, o: WatermarkOptions) {
  const { doc, font } = await openForStamp(bytes, o.bold);
  const text = encodable(font, o.text.trim() || ' ');
  const unit = font.widthOfTextAtSize(text, 1) || 1;
  for (const page of doc.getPages()) {
    const { w, h } = visualSize(page);
    isolate(doc, page);
    if (o.layout === 'mosaic') {
      const size = Math.max(8, (Math.min(w, h) * 0.35 * o.scale) / unit);
      const stepX = unit * size * 1.6;
      const stepY = size * 5;
      let row = 0;
      for (let y = stepY / 2; y < h + stepY; y += stepY, row++) {
        for (let x = (row % 2) * (stepX / 2); x < w + stepX; x += stepX) {
          drawCentered(page, font, text, x, y, { size, color: o.color, opacity: o.opacity, rotate: 30 });
        }
      }
    } else {
      const diagonal = o.layout === 'diagonal';
      const angle = diagonal ? (Math.atan2(h, w) * 180) / Math.PI : 0;
      const span = diagonal ? Math.hypot(w, h) : w;
      const size = Math.min((span * 0.9 * o.scale) / unit, h * 0.4);
      drawCentered(page, font, text, w / 2, h / 2, { size, color: o.color, opacity: o.opacity, rotate: angle });
    }
  }
  return doc.save();
}

/** Filigrane sur une photo (JPG, PNG…) : même rendu que sur un PDF. */
export async function watermarkImage(file: File, o: WatermarkOptions): Promise<Blob> {
  const bmp = await createImageBitmap(file); // orientation EXIF appliquée
  const w = bmp.width;
  const h = bmp.height;
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d')!;
  const png = file.type === 'image/png' || /\.png$/i.test(file.name);
  if (!png) {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
  }
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  const text = o.text.trim() || ' ';
  const family = 'Arial, Helvetica, sans-serif';
  const weight = o.bold ? 'bold ' : '';
  ctx.font = `${weight}100px ${family}`;
  const unit = ctx.measureText(text).width / 100 || 1;
  ctx.fillStyle = `rgb(${o.color.map((c) => Math.round(c * 255)).join(',')})`;
  ctx.globalAlpha = o.opacity;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const draw = (x: number, y: number, size: number, angle: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((-angle * Math.PI) / 180);
    ctx.font = `${weight}${size}px ${family}`;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  };
  if (o.layout === 'mosaic') {
    const size = Math.max(8, (Math.min(w, h) * 0.35 * o.scale) / unit);
    const stepX = unit * size * 1.6;
    const stepY = size * 5;
    let row = 0;
    for (let y = stepY / 2; y < h + stepY; y += stepY, row++) {
      for (let x = (row % 2) * (stepX / 2); x < w + stepX; x += stepX) draw(x, h - y, size, 30);
    }
  } else {
    const diagonal = o.layout === 'diagonal';
    const angle = diagonal ? (Math.atan2(h, w) * 180) / Math.PI : 0;
    const span = diagonal ? Math.hypot(w, h) : w;
    const size = Math.min((span * 0.9 * o.scale) / unit, h * 0.4);
    draw(w / 2, h / 2, size, angle);
  }
  return canvas.convertToBlob(png ? { type: 'image/png' } : { type: 'image/jpeg', quality: 0.92 });
}
