'use client';

import { useEffect, useRef } from 'react';

import { stationForPath, stationNames, stationPositions, navigableStations } from './routes';
import { worldMode } from './worldMode';
import { onFlight, worldStore } from './worldStore';

import type { StationKey } from './routes';

/* ------------------------------------------------------------------
   Sector map: the world in miniature, drawn in 3D and to scale. A
   compass ring lies on the plane under the stations, ticked every ten
   degrees, with a notch where the camera is heading; each station
   stands on a stalk above it, the course is the real flight curve (what
   has been flown is solid, what is left is dotted), and the camera is an
   open arrow pointing the way it looks. It sways a little so it reads as
   3D.

   It is on screen only while there is no copy for it to compete with:
   while the camera flies between two pages, until the next page's copy
   arrives, and throughout the tour and free roam.
   ------------------------------------------------------------------ */

const width = 260;
const height = 212;
const pad = 26;
/** Map view: turned so the line of stations runs corner to corner, looking down */
const baseYaw = 0.62;
const sway = 0.14;
const tilt = 0.88;
/** One world unit reads as a kilometre */
const unit = 'km';

const points = navigableStations.map((key) => stationPositions[key]);
const centre = [0, 1, 2].map(
  (axis) => (Math.min(...points.map((p) => p[axis])) + Math.max(...points.map((p) => p[axis]))) / 2
);
const groundY = Math.min(...points.map((p) => p[1])) - 12;
/** The compass ring takes in every station with a little to spare */
const ringRadius =
  Math.max(...points.map(([x, , z]) => Math.hypot(x - centre[0], z - centre[2]))) + 12;
const scale = (width / 2 - pad) / ringRadius;

interface View {
  cos: number;
  sin: number;
}
type Point = [x: number, y: number, z: number];

/** Orthographic projection: [screen x, screen y, depth (bigger is nearer)] */
function project(view: View, [x, y, z]: Point): Point {
  const dx = x - centre[0];
  const dy = y - centre[1];
  const dz = z - centre[2];
  const rx = dx * view.cos - dz * view.sin;
  const rz = dx * view.sin + dz * view.cos;
  return [
    width / 2 + rx * scale,
    height / 2 - 12 + (rz * Math.sin(tilt) - dy * Math.cos(tilt)) * scale,
    rz * Math.cos(tilt) + dy * Math.sin(tilt),
  ];
}

const onRing = (angle: number, radius: number): Point => [
  centre[0] + Math.sin(angle) * radius,
  groundY,
  centre[2] - Math.cos(angle) * radius,
];

interface Ink {
  line: string;
  text: string;
  muted: string;
  accent: string;
  shade: string;
  sans: string;
  mono: string;
}

function readInk(): Ink {
  const style = getComputedStyle(document.documentElement);
  const get = (name: string) => style.getPropertyValue(name).trim();
  return {
    line: get('--text-primary'),
    text: get('--text-primary'),
    muted: get('--text-secondary'),
    accent: get('--accent-station-text'),
    shade: get('--shade'),
    sans: get('--font-geist') || 'system-ui',
    mono: get('--font-geist-mono') || 'ui-monospace',
  };
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Beside the dot, trying right, left, then above and below, until it fits clear */
function placeLabel(x: number, y: number, w: number, placed: Box[]) {
  const h = 11;
  const spots: Box[] = [
    { x: x + 7, y: y - h / 2, w, h },
    { x: x - 7 - w, y: y - h / 2, w, h },
    { x: x + 6, y: y - h - 5, w, h },
    { x: x + 6, y: y + 5, w, h },
    { x: x - 6 - w, y: y - h - 5, w, h },
    { x: x - 6 - w, y: y + 5, w, h },
  ];
  const inside = (b: Box) => b.x >= 0 && b.x + b.w <= width && b.y >= 0;
  const box =
    spots.find((b) => inside(b) && !placed.some((p) => overlaps(p, b))) ??
    spots.find(inside) ??
    spots[0];
  placed.push(box);
  return box;
}

function paint(ctx: CanvasRenderingContext2D, ink: Ink, now: number, still: boolean) {
  ctx.clearRect(0, 0, width, height);
  const yaw = still ? baseYaw : baseYaw + Math.sin(now / 5200) * sway;
  const view: View = { cos: Math.cos(yaw), sin: Math.sin(yaw) };
  const { flight, camera } = worldStore;
  const target = (flight.active ? flight.to : worldStore.autopilot) as StationKey | '';

  const stroke = (from: Point, to: Point) => {
    ctx.moveTo(from[0], from[1]);
    ctx.lineTo(to[0], to[1]);
  };

  // The compass ring and its ticks
  ctx.lineWidth = 1;
  ctx.strokeStyle = ink.line;
  ctx.globalAlpha = 0.32;
  ctx.beginPath();
  for (let i = 0; i <= 96; i++) {
    const [x, y] = project(view, onRing((i / 96) * Math.PI * 2, ringRadius));
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  }
  ctx.stroke();
  ctx.globalAlpha = 0.55;
  ctx.beginPath();
  for (let i = 0; i < 36; i++) {
    const angle = (i / 36) * Math.PI * 2;
    const long = i % 9 === 0;
    stroke(
      project(view, onRing(angle, ringRadius)),
      project(view, onRing(angle, ringRadius - (long ? 11 : 5)))
    );
  }
  ctx.stroke();
  // Where the camera is heading, on the ring
  ctx.globalAlpha = 1;
  ctx.strokeStyle = ink.accent;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  stroke(
    project(view, onRing(camera.heading, ringRadius + 7)),
    project(view, onRing(camera.heading, ringRadius - 7))
  );
  ctx.stroke();
  ctx.lineWidth = 1;

  // The course: solid as far as it has been flown, dotted on from there
  if (flight.active && flight.path.length) {
    const { path } = flight;
    const course: Point[] = [];
    for (let i = 0; i < path.length; i += 3)
      course.push(project(view, [path[i], path[i + 1], path[i + 2]]));
    const flown = Math.round(flight.progress * (course.length - 1));
    const draw = (from: number, to: number) => {
      ctx.beginPath();
      for (let i = from; i <= to; i++) {
        if (i === from) ctx.moveTo(course[i][0], course[i][1]);
        else ctx.lineTo(course[i][0], course[i][1]);
      }
      ctx.stroke();
    };
    ctx.strokeStyle = ink.accent;
    draw(0, flown);
    ctx.save();
    ctx.globalAlpha = 0.75;
    ctx.setLineDash([1, 3]);
    draw(flown, course.length - 1);
    ctx.restore();
  }

  // Stations, far to near, each on a stalk down to the plane
  const stations = navigableStations
    .map((key) => {
      const at = stationPositions[key];
      return { key, top: project(view, at), foot: project(view, [at[0], groundY, at[2]]) };
    })
    .sort((a, b) => a.top[2] - b.top[2]);
  ctx.font = `400 10.5px ${ink.sans}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const placed: Box[] = [];
  for (const { key, top, foot } of stations) {
    const isTarget = key === target;
    ctx.strokeStyle = ink.line;
    ctx.globalAlpha = 0.3;
    ctx.beginPath();
    stroke(foot, top);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = isTarget ? ink.accent : ink.line;
    ctx.beginPath();
    ctx.arc(top[0], top[1], isTarget ? 2.5 : 1.75, 0, Math.PI * 2);
    ctx.fill();
    if (isTarget) {
      ctx.strokeStyle = ink.accent;
      ctx.beginPath();
      ctx.arc(top[0], top[1], 6, 0, Math.PI * 2);
      ctx.stroke();
    }
    const label = stationNames[key].page;
    const box = placeLabel(top[0], top[1], ctx.measureText(label).width, placed);
    ctx.save();
    ctx.shadowColor = ink.shade;
    ctx.shadowBlur = 4;
    ctx.fillStyle = isTarget ? ink.text : ink.muted;
    ctx.fillText(label, box.x, box.y + box.h / 2);
    ctx.restore();
  }

  // The camera: an open arrow at its position, pointing the way it looks
  const eye = project(view, [camera.x, camera.y, camera.z]);
  const ahead = project(view, [
    camera.x + camera.fx * 20,
    camera.y + camera.fy * 20,
    camera.z + camera.fz * 20,
  ]);
  ctx.save();
  ctx.translate(
    Math.min(Math.max(eye[0], 8), width - 8),
    Math.min(Math.max(eye[1], 8), height - 30)
  );
  ctx.rotate(Math.atan2(ahead[0] - eye[0], -(ahead[1] - eye[1])));
  ctx.fillStyle = ink.shade;
  ctx.strokeStyle = ink.line;
  ctx.lineWidth = 1.25;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -6.5);
  ctx.lineTo(4, 5);
  ctx.lineTo(0, 2.5);
  ctx.lineTo(-4, 5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // What is left to the destination
  if (!target) return;
  const [tx, ty, tz] = stationPositions[target];
  const left = Math.round(Math.hypot(tx - camera.x, ty - camera.y, tz - camera.z));
  const y = height - 9;
  ctx.shadowColor = ink.shade;
  ctx.shadowBlur = 5;
  ctx.font = `500 13px ${ink.sans}`;
  ctx.fillStyle = ink.text;
  ctx.textAlign = 'left';
  ctx.fillText(stationNames[target].craft, 0, y);
  ctx.font = `400 13px ${ink.mono}`;
  ctx.fillStyle = ink.accent;
  ctx.textAlign = 'right';
  ctx.fillText(`${left} ${unit}`, width, y);
  ctx.shadowBlur = 0;
}

/**
 * A small 3D map of the world, for the times the camera is on the move and
 * the page is not there to read (see above)
 */
export function NavRadar() {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!root || !canvas || !ctx) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    ctx.scale(ratio, ratio);

    let frame = 0;
    let ink = readInk();
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    /** The station whose page is on screen: flying to it (the opening, coming
        back from the tour) means the copy is already there */
    let shown = stationForPath(window.location.pathname);
    /** In flight to a page that hasn't arrived yet */
    let between = false;
    let fading = 0;

    const tick = (now: number) => {
      const show = between || worldMode.get().mode !== 'page';
      root.classList.toggle('nav-radar--on', show);
      // Keep drawing while it fades
      if (show) fading = now + 400;
      if (now > fading) {
        frame = 0;
        return;
      }
      paint(ctx, ink, now, still);
      frame = requestAnimationFrame(tick);
    };
    const start = () => {
      ink = readInk();
      if (!frame) frame = requestAnimationFrame(tick);
    };

    const stopFlight = onFlight((event, to) => {
      if (event === 'start') {
        between = to !== shown;
        start();
      } else {
        between = false;
        // In a tour the camera moves on but the page behind it doesn't
        if (worldMode.get().mode === 'page') shown = to as StationKey;
      }
    });
    const stopMode = worldMode.subscribe(start);
    start();
    return () => {
      stopFlight();
      stopMode();
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div ref={rootRef} className="nav-radar" aria-hidden="true">
      <canvas ref={canvasRef} className="nav-radar__map" style={{ width, height }} />
    </div>
  );
}
