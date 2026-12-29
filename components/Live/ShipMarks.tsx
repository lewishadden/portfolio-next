import { useEffect, useRef } from 'react';

import { marks } from '@/utils/live/sector';

/** Clear space kept from the HUD's bar (top), its corners (bottom) and the sides */
const inset = { top: 92, bottom: 112, side: 40 };
/** Nearer than this a ship speaks for itself (world units) */
const near = 26;

/**
 * Where the other ships are: they are small, and the world is large. A tick
 * and a distance over each one in view, and an arrow at the edge towards the
 * nearest when none is. World/Visitors writes the places every frame.
 */
export function ShipMarks() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const nodes = [...root.children] as HTMLElement[];
    let frame = 0;
    const place = () => {
      frame = requestAnimationFrame(place);
      const [w, h] = [window.innerWidth, window.innerHeight];
      const anyInView = marks.some((mark) => mark.on && mark.inView);
      let nearest = -1;
      if (!anyInView) {
        marks.forEach((mark, i) => {
          if (mark.on && (nearest < 0 || mark.distance < marks[nearest].distance)) nearest = i;
        });
      }
      nodes.forEach((node, i) => {
        const mark = marks[i];
        const edge = i === nearest;
        const shown = mark.on && (edge || (mark.inView && mark.distance > near));
        node.style.opacity = shown ? '1' : '0';
        if (!shown) return;
        let x = ((mark.x + 1) / 2) * w;
        let y = ((1 - mark.y) / 2) * h;
        if (edge) {
          const [dx, dy] = [mark.x, -mark.y];
          const reachX = dx ? (w / 2 - inset.side) / Math.abs(dx) : Infinity;
          const down = dy > 0 ? h / 2 - inset.bottom : h / 2 - inset.top;
          const reach = Math.min(reachX, dy ? down / Math.abs(dy) : Infinity);
          x = w / 2 + dx * reach;
          y = h / 2 + dy * reach;
          node.style.setProperty('--turn', `${Math.atan2(dy, dx)}rad`);
        }
        node.toggleAttribute('data-edge', edge);
        node.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
        const label = `${Math.round(mark.distance)} km`;
        const text = node.lastElementChild;
        if (text && text.textContent !== label) text.textContent = label;
      });
    };
    frame = requestAnimationFrame(place);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div ref={ref} className="ship-marks" aria-hidden="true">
      {marks.map((_, i) => (
        <span key={i} className="ship-mark">
          <span className="ship-mark__tick" />
          <span className="ship-mark__km" />
        </span>
      ))}
    </div>
  );
}
