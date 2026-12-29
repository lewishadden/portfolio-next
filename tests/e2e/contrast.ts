import sharp from 'sharp';

import type { Page } from '@playwright/test';

/* ------------------------------------------------------------------
   Contrast of copy set straight on the 3D scene, measured on what is
   really behind it. axe can't: to it, text over a canvas has no
   background. Each line of text on screen is found, the text is made
   transparent (its shadow stays, as it is part of the background it
   reads against), a screenshot is taken, and the pixels under each line
   are compared with the text's colour.
   ------------------------------------------------------------------ */

export interface Line {
  text: string;
  /** Contrast against the worst twentieth of the pixels behind the line, so a lone star doesn't decide it */
  contrast: number;
  /** WCAG AA for its size */
  needed: number;
}

interface Found {
  text: string;
  colour: number[];
  large: boolean;
  box: { x: number; y: number; width: number; height: number };
}

const linear = (channel: number) => {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = (r: number, g: number, b: number) =>
  0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

/** Every line of text on screen that has no surface of its own under it */
function findLines(): Found[] {
  const surfaces =
    '.glass, .btn, .chip, [role="dialog"], .mobile-menu, .boot, .sr-only, .page-ghost';
  const found: Found[] = [];
  // A canvas turns any CSS colour (oklab from color-mix too) into sRGB bytes
  const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const bytes = (colour: string) => {
    probe.clearRect(0, 0, 1, 1);
    probe.fillStyle = colour;
    probe.fillRect(0, 0, 1, 1);
    return [...probe.getImageData(0, 0, 1, 1).data];
  };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const parent = node.parentElement;
    if (!parent || !node.textContent?.trim() || parent.closest(surfaces)) continue;
    if (!parent.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const style = getComputedStyle(parent);
    const size = parseFloat(style.fontSize);
    const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const rect of range.getClientRects()) {
      const x = Math.max(0, rect.left);
      const y = Math.max(0, rect.top);
      const width = Math.min(window.innerWidth, rect.right) - x;
      const height = Math.min(window.innerHeight, rect.bottom) - y;
      // Whole lines only: one half off the screen is on its way in or out
      if (width < 4 || height < rect.height - 1) continue;
      // Under the header copy fades out behind the bar's shade
      if (!parent.closest('.header') && y < 120 && window.scrollY > 24) continue;
      // Something else over it (a screenshot, a panel)
      const top = document.elementFromPoint(x + width / 2, y + height / 2);
      if (top && !top.contains(parent) && !parent.contains(top)) continue;
      found.push({
        text: node.textContent.trim().slice(0, 60),
        colour: bytes(style.color),
        large,
        box: { x, y, width, height },
      });
    }
  }
  return found;
}

/** The contrast of every line of copy on screen against the scene behind it */
export async function measureCopy(page: Page): Promise<Line[]> {
  const found = await page.evaluate(findLines);
  const clear = await page.addStyleTag({
    content: `*, *::before, *::after {
      -webkit-text-fill-color: transparent !important;
      transition: none !important;
    }`,
  });
  // The screenshot takes whatever was last drawn: be sure that is without the text
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      })
  );
  const image = await page.screenshot();
  await clear.evaluate((el) => (el as Element).remove());

  const { data, info } = await sharp(image)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const scale = info.width / page.viewportSize()!.width;
  return found.map(({ text, colour, large, box }) => {
    const ink = luminance(colour[0], colour[1], colour[2]);
    const contrasts: number[] = [];
    const [left, top, right, bottom] = [box.x, box.y, box.x + box.width, box.y + box.height].map(
      (edge) => Math.floor(edge * scale)
    );
    for (let y = top; y < Math.min(bottom, info.height); y += 2) {
      for (let x = left; x < Math.min(right, info.width); x += 2) {
        const at = (y * info.width + x) * 3;
        const paper = luminance(data[at], data[at + 1], data[at + 2]);
        contrasts.push((Math.max(ink, paper) + 0.05) / (Math.min(ink, paper) + 0.05));
      }
    }
    contrasts.sort((a, b) => a - b);
    return {
      text,
      contrast: Number((contrasts[Math.floor(contrasts.length / 20)] ?? 21).toFixed(2)),
      needed: large ? 3 : 4.5,
    };
  });
}
