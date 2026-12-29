/* ------------------------------------------------------------------
   A QR code for a web address, made here so no service ever sees the
   pairing code in it. Only what that takes: bytes, error correction
   level M (15% of it can be lost) and versions 1 to 10, enough for an
   address of 213 characters. Follows ISO/IEC 18004.
   ------------------------------------------------------------------ */

/** Per version at level M: error correction codewords per block, and [blocks, data codewords] groups */
const layouts: { ec: number; groups: [count: number, data: number][] }[] = [
  { ec: 10, groups: [[1, 16]] },
  { ec: 16, groups: [[1, 28]] },
  { ec: 26, groups: [[1, 44]] },
  { ec: 18, groups: [[2, 32]] },
  { ec: 24, groups: [[2, 43]] },
  { ec: 16, groups: [[4, 27]] },
  { ec: 18, groups: [[4, 31]] },
  {
    ec: 22,
    groups: [
      [2, 38],
      [2, 39],
    ],
  },
  {
    ec: 22,
    groups: [
      [3, 36],
      [2, 37],
    ],
  },
  {
    ec: 26,
    groups: [
      [4, 43],
      [1, 44],
    ],
  },
];

/** Centres of the small alignment squares, per version */
const alignments = [
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50],
];

/* ----------------- Reed-Solomon over GF(256) ----------------- */

const exp = new Uint8Array(512);
const log = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  exp[i] = x;
  exp[i + 255] = x;
  log[x] = i;
  x <<= 1;
  if (x & 256) x ^= 0x11d;
}
const times = (a: number, b: number) => (a && b ? exp[log[a] + log[b]] : 0);

/** The generator polynomial's coefficients below its leading 1, highest power first */
function generator(degree: number) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = [...poly, 0];
    poly.forEach((value, j) => {
      next[j + 1] ^= times(value, exp[i]);
    });
    poly = next;
  }
  return poly.slice(1);
}

function remainder(data: number[], divisor: number[]) {
  const result = divisor.map(() => 0);
  for (const byte of data) {
    const factor = byte ^ (result.shift() as number);
    result.push(0);
    divisor.forEach((value, i) => {
      result[i] ^= times(value, factor);
    });
  }
  return result;
}

/* ----------------- Data ----------------- */

/** The message as codewords, padded, split into blocks, each with its correction, interleaved */
function codewords(bytes: Uint8Array, version: number) {
  const { ec, groups } = layouts[version - 1];
  const capacity = groups.reduce((sum, [count, data]) => sum + count * data, 0);
  const bits: number[] = [];
  const push = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  push(0b0100, 4);
  push(bytes.length, version < 10 ? 8 : 16);
  bytes.forEach((byte) => push(byte, 8));
  push(0, Math.min(4, capacity * 8 - bits.length));
  push(0, (8 - (bits.length % 8)) % 8);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    data.push(bits.slice(i, i + 8).reduce((byte, bit) => (byte << 1) | bit, 0));
  }
  for (let pad = 0xec; data.length < capacity; pad ^= 0xec ^ 0x11) data.push(pad);

  const divisor = generator(ec);
  const blocks: number[][] = [];
  let at = 0;
  for (const [count, size] of groups) {
    for (let i = 0; i < count; i++) {
      blocks.push(data.slice(at, at + size));
      at += size;
    }
  }
  const corrections = blocks.map((block) => remainder(block, divisor));
  const out: number[] = [];
  const longest = Math.max(...blocks.map((block) => block.length));
  for (let i = 0; i < longest; i++) {
    for (const block of blocks) if (i < block.length) out.push(block[i]);
  }
  for (let i = 0; i < ec; i++) for (const block of corrections) out.push(block[i]);
  return out;
}

/* ----------------- The grid ----------------- */

const masks: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** Appends `degree` check bits to `value` (BCH) */
function checked(value: number, degree: number, divisor: number) {
  let rest = value;
  for (let i = 0; i < degree; i++) rest = (rest << 1) ^ ((rest >>> (degree - 1)) * divisor);
  return (value << degree) | rest;
}

type Grid = boolean[][];

/** How hard a grid would be to scan (the standard's four rules): lower is better */
function penalty(grid: Grid) {
  const size = grid.length;
  let score = 0;
  let dark = 0;
  const lines = [grid, grid.map((_, x) => grid.map((row) => row[x]))];
  for (const rows of lines) {
    for (const row of rows) {
      let run = 1;
      for (let x = 1; x <= size; x++) {
        if (x < size && row[x] === row[x - 1]) run += 1;
        else {
          if (run >= 5) score += run - 2;
          run = 1;
        }
      }
      // Anything like a finder pattern, with a light margin on either side
      const text = row.map((on) => (on ? '1' : '0')).join('');
      for (let x = 0; x + 11 <= size; x++) {
        const part = text.slice(x, x + 11);
        if (part === '10111010000' || part === '00001011101') score += 40;
      }
    }
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (grid[y][x]) dark += 1;
      if (x && y) {
        const on = grid[y][x];
        if (grid[y][x - 1] === on && grid[y - 1][x] === on && grid[y - 1][x - 1] === on) score += 3;
      }
    }
  }
  return score + Math.floor(Math.abs((dark * 100) / (size * size) - 50) / 5) * 10;
}

/** The code's squares, row by row, true for dark; null when the text is too long */
export function qrCode(text: string): Grid | null {
  const bytes = new TextEncoder().encode(text);
  const version =
    layouts.findIndex(({ groups }, i) => {
      const capacity = groups.reduce((sum, [count, data]) => sum + count * data, 0);
      return bytes.length + (i < 9 ? 2 : 3) <= capacity;
    }) + 1;
  if (!version) return null;

  const size = 17 + version * 4;
  const grid: Grid = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const fixed: Grid = grid.map((row) => [...row]);
  const set = (x: number, y: number, on: boolean) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    grid[y][x] = on;
    fixed[y][x] = true;
  };

  // Timing lines, then the three finder squares with their margins, then the alignment squares
  for (let i = 0; i < size; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  for (const [cx, cy] of [
    [3, 3],
    [size - 4, 3],
    [3, size - 4],
  ]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const ring = Math.max(Math.abs(dx), Math.abs(dy));
        set(cx + dx, cy + dy, ring !== 2 && ring !== 4);
      }
    }
  }
  const centres = alignments[version - 1];
  const last = centres.length - 1;
  centres.forEach((cy, j) => {
    centres.forEach((cx, i) => {
      if ((!i && !j) || (!i && j === last) || (i === last && !j)) return;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    });
  });

  // Which level and mask, twice over; and from version 7, which version
  const drawFormat = (mask: number) => {
    const bits = checked(mask, 10, 0x537) ^ 0x5412;
    const bit = (i: number) => ((bits >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6));
    set(8, 8, bit(7));
    set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, true);
  };
  drawFormat(0);
  if (version >= 7) {
    const bits = checked(version, 12, 0x1f25);
    for (let i = 0; i < 18; i++) {
      const on = ((bits >>> i) & 1) === 1;
      const [a, b] = [size - 11 + (i % 3), Math.floor(i / 3)];
      set(a, b, on);
      set(b, a, on);
    }
  }

  // The data, in a zigzag of two-wide columns from the right, stepping over the timing line
  const data = codewords(bytes, version);
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((right + 1) & 2) === 0;
    for (let step = 0; step < size; step++) {
      const y = upward ? size - 1 - step : step;
      for (const x of [right, right - 1]) {
        if (fixed[y][x] || i >= data.length * 8) continue;
        grid[y][x] = ((data[i >>> 3] >>> (7 - (i & 7))) & 1) === 1;
        i += 1;
      }
    }
  }

  // The mask that leaves the fewest shapes a scanner could trip over
  let best: Grid = grid;
  let lowest = Infinity;
  masks.forEach((flips, mask) => {
    drawFormat(mask);
    const masked = grid.map((row, y) =>
      row.map((on, x) => (fixed[y][x] ? on : on !== flips(x, y)))
    );
    const score = penalty(masked);
    if (score < lowest) {
      lowest = score;
      best = masked;
    }
  });
  return best;
}
