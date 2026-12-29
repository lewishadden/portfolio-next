import { useMemo } from 'react';

import { qrCode } from '@/utils/live/qr';

/** Light squares a scanner needs round the code */
const margin = 3;

/** A web address as a QR code. Always dark on white, whatever the theme: some scanners can't read the reverse */
export function QrCode({ text, label }: { text: string; label: string }) {
  const { path, size } = useMemo(() => {
    const grid = qrCode(text) ?? [];
    let d = '';
    grid.forEach((row, y) => {
      row.forEach((on, x) => {
        // One stroke per run of dark squares
        if (!on || row[x - 1]) return;
        let end = x;
        while (row[end + 1]) end += 1;
        d += `M${x + margin} ${y + margin}h${end - x + 1}v1h-${end - x + 1}z`;
      });
    });
    return { path: d, size: grid.length + margin * 2 };
  }, [text]);

  if (!path) return null;
  return (
    <svg
      className="live-panel__qr"
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
    >
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#05060d" />
    </svg>
  );
}
