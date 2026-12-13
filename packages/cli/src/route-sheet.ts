import { readFile, writeFile } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { imageType } from './png.js';

export interface Panel { path: string; label: string }

/** An isolated blank page decodes local rasters. Never send references to the game. */
export async function sheet(page: Page, panels: Panel[], output: string) {
  const images = [];
  for (const { path, label } of panels) {
    const data = await readFile(path), type = imageType(data);
    if (!type) throw new Error(`Use a PNG, JPEG or WebP for ${path}.`);
    images.push({ src: `data:image/${type};base64,${data.toString('base64')}`, label });
  }
  const png = await page.evaluate<string>(`(async () => {
    const panels = ${JSON.stringify(images)};
    const gap = 16, caption = 36;
    const maxWidth = Math.min(1200, Math.floor(4000 / panels.length));
    let height = 0, width = gap;
    for (const panel of panels) {
      const image = new Image();
      image.src = panel.src;
      await image.decode();
      const scale = Math.min(1, maxWidth / image.width, 840 / image.height);
      panel.image = image;
      panel.w = Math.max(1, Math.round(image.width * scale));
      panel.h = Math.max(1, Math.round(image.height * scale));
      panel.column = Math.max(176, panel.w);
      width += panel.column + gap;
      height = Math.max(height, panel.h);
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height + caption + gap * 2;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#13171e';
    ctx.fillRect(0, 0, width, canvas.height);
    ctx.fillStyle = '#eef1f7';
    ctx.font = '16px monospace';
    ctx.textAlign = 'center';
    ctx.imageSmoothingQuality = 'high';
    let x = gap;
    for (const { image, w, h, column, label } of panels) {
      ctx.drawImage(image, x + Math.floor((column-w)/2), gap + Math.floor((height-h)/2), w, h);
      ctx.fillText(label, x + column/2, gap + height + 26, column);
      x += column + gap;
    }
    return canvas.toDataURL('image/png').split(',')[1];
  })()`);
  await writeFile(output, png, 'base64');
}
