import { CanvasTexture, SRGBColorSpace } from 'three';

/** The sheet's colours, near and far, one pair a tone (`--ground` / `--ground-far` in ProjectArt.scss) */
const grounds = [
  ['#1b2b3a', '#0c141c'],
  ['#1a3334', '#0a1617'],
  ['#33263a', '#150e19'],
];
const ink = (alpha: number) => `rgba(206, 226, 246, ${alpha})`;

/**
 * The screen of a project with no screenshots, drawn like its ProjectArt on
 * the page: the project's icon on a drafted sheet, with the circles and
 * centre lines it was set out on. `tone` is the project's number, `aspect`
 * the screen's proportions
 */
export function drawProjectArt(svg: string | null, tone: number, aspect: number) {
  const width = 1280;
  const height = Math.round(width / aspect);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  const ctx = canvas.getContext('2d');
  if (!ctx) return texture;
  const cx = width / 2;
  const cy = height / 2;

  const [near, far] = grounds[tone % grounds.length];
  const ground = ctx.createRadialGradient(
    width * 0.3,
    height * 0.1,
    0,
    width * 0.3,
    height * 0.1,
    width
  );
  ground.addColorStop(0, near);
  ground.addColorStop(1, far);
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, width, height);

  // Fine squares, and a heavier line every fifth, set out from the middle
  const square = height * 0.05;
  const rule = (every: number, alpha: number) => {
    ctx.strokeStyle = ink(alpha);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    const step = square * every;
    for (let x = cx % step; x < width; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let y = cy % step; y < height; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();
  };
  rule(1, 0.045);
  rule(5, 0.09);

  const circle = (share: number, alpha: number, dash: number[]) => {
    ctx.strokeStyle = ink(alpha);
    ctx.lineWidth = 2;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.arc(cx, cy, (height * share) / 2, 0, Math.PI * 2);
    ctx.stroke();
  };
  circle(0.62, 0.34, []);
  circle(0.46, 0.26, [9, 7]);
  // Centre lines: long, short, long, as a draughtsman draws them
  ctx.strokeStyle = ink(0.34);
  ctx.setLineDash([22, 7, 4, 7]);
  ctx.beginPath();
  ctx.moveTo(cx - height * 0.45, cy);
  ctx.lineTo(cx + height * 0.45, cy);
  ctx.moveTo(cx, cy - height * 0.4);
  ctx.lineTo(cx, cy + height * 0.4);
  ctx.stroke();
  ctx.setLineDash([]);

  if (svg) {
    const icon = new Image();
    icon.onload = () => {
      const size = height * 0.3;
      ctx.drawImage(icon, cx - size / 2, cy - size / 2, size, size);
      texture.needsUpdate = true;
    };
    icon.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }
  return texture;
}
