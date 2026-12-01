import { ART } from '@/square/art';
import { treeSlots, type SlotPoint } from '@/square/slots';

export interface TreeGeometry { slots: SlotPoint[]; w: number; h: number }

let cached: Promise<TreeGeometry> | null = null;

/** Места на картинке общей ёлки — те же, что на экране площади (по альфе картинки). Считаются один раз на страницу. */
export function treeGeometry(): Promise<TreeGeometry> {
  cached ??= new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      const ctx = c.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0);
      const px = ctx.getImageData(0, 0, c.width, c.height).data;
      const slots = treeSlots({ width: c.width, height: c.height, solid: (x, y) => x >= 0 && y >= 0 && x < c.width && y < c.height && px[(y * c.width + x) * 4 + 3]! > 200 });
      resolve({ slots, w: c.width, h: c.height });
    };
    img.onerror = reject;
    img.src = ART.tree;
  });
  return cached;
}
