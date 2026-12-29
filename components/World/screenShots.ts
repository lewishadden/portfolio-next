import { SRGBColorSpace, Texture } from 'three';

import { decodeImage } from './imageDecoder';
import { prefetch } from './routes';
import { setUniform } from './utils';
import { queueUpload } from './warmup';
import { worldStore } from './worldStore';

import type { ShaderMaterial, WebGLRenderer } from 'three';
import type { WorldContent } from './types';

/* ------------------------------------------------------------------
   What a project screen shows. Every shot has a small working copy; a
   screen that will be seen up close also gets sharp ones, made as wide as
   it will be on the canvas. All of it is fetched through the image
   endpoint, decoded and scaled in a worker, and uploaded one per frame.
   ------------------------------------------------------------------ */

export type ScreenProject = WorldContent['projects'][number];
type Shot = ScreenProject['images'][number];

/** How a shot sits on its screen, as the project gallery shows it (see frameShot in ProjectScreen) */
export type Fit = 'page' | 'logo' | 'whole';
/** Wider than this (width / height) is a logo (isLogo in ProjectBody) */
const logoAspect = 2.2;
/** Width of every screen's working copy of its shots */
export const shotWidth = 640;
/**
 * The widths the image endpoint serves (`deviceSizes` in next.config.js):
 * a shot is fetched at the next one up and scaled to the size it needs
 */
const imageWidths = [640, 750, 828, 1080, 1200, 1920, 2048, 3840];
/** Widest a sharp copy gets: a full-page capture at this width is ~60MB on the GPU */
export const maxSharpWidth = 2048;
/** Sharp copies decoded and uploaded at once, across every screen, lowest priority number first */
const maxSharpLoads = 3;
/**
 * How many screens away from the one in front keep a sharp copy, and how
 * many away let go of theirs: a full page is tens of megabytes on the GPU.
 * The rest are only downloaded, so they are quick when their turn comes
 */
const sharpNear = 3;
const sharpFar = 5;

/** Optimised (and cached) through the Next.js image endpoint, at the next width it serves */
function optimisedImage(src: string, width: number) {
  const served = imageWidths.find((w) => w >= width) ?? imageWidths[imageWidths.length - 1];
  return `/_next/image?url=${encodeURIComponent(src)}&w=${served}&q=75`;
}

/**
 * Loads a screenshot `width` pixels wide (or the source's width, if
 * narrower), decoded and scaled off the main thread, and uploads it on a
 * coming frame. It is scaled here as well as by the image endpoint, which
 * can hand back the full-size original instead (up to 3024 × 8206):
 * uploading those blocked the first flight to the station for over a second
 */
async function loadShot(
  gl: WebGLRenderer,
  shot: Shot,
  width: number,
  /** Holds the upload back until it resolves */
  beforeUpload?: () => Promise<void>
) {
  const bitmap = await decodeImage(optimisedImage(shot.url, width), {
    imageOrientation: 'flipY',
    premultiplyAlpha: 'none',
    ...(shot.width > width && { resizeWidth: width, resizeQuality: 'high' }),
  });
  const texture = new Texture(bitmap);
  // Flipped as it was decoded
  texture.flipY = false;
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  const fit: Fit = shot.tall
    ? 'page'
    : bitmap.width / bitmap.height > logoAspect
      ? 'logo'
      : 'whole';
  texture.userData.fit = fit;
  await beforeUpload?.();
  await queueUpload(gl, texture);
  return texture;
}

/**
 * Resolves on the first frame with no flight under way: sharp copies load
 * mid-flight but wait to upload (uploads mid-flight made the first flight
 * to the station lag)
 */
function landed() {
  return new Promise<void>((resolve) => {
    const check = () => (worldStore.flight.active ? requestAnimationFrame(check) : resolve());
    check();
  });
}

/* ---- Sharp copies waiting their turn, whichever screen they are for ---- */

interface Job {
  priority: number;
  run: () => Promise<void>;
}

const waiting = new Map<string, Job>();
let running = 0;
let queued = false;

function pump() {
  queued = false;
  while (running < maxSharpLoads && waiting.size) {
    let next = '';
    let best = Infinity;
    for (const [key, job] of waiting)
      if (job.priority < best) {
        best = job.priority;
        next = key;
      }
    const job = waiting.get(next)!;
    waiting.delete(next);
    running += 1;
    void job.run().finally(() => {
      running -= 1;
      pump();
    });
  }
}

/** Queues a load; the ones asked for in the same frame are sorted before any of them starts */
function enqueue(key: string, job: Job) {
  waiting.set(key, job);
  if (queued) return;
  queued = true;
  setTimeout(pump, 0);
}

let screenIds = 0;

/**
 * One screen's shots: the first loads up front, the rest the first time the
 * screen plays. Asked to (`sharpen`), it also keeps a sharp copy of the shot
 * it shows and, while it plays, of the next one, so it is never soft up close
 */
export class ScreenShots {
  /** Which shot is up, and which is fading in (-1 for none) */
  index = 0;
  next = -1;
  private textures = new Map<number, Texture>();
  private loading = new Set<number>();
  private sharp = new Map<number, Texture>();
  private sharpLoading = new Set<number>();
  /** Width the sharp copies are made at, 0 before the first */
  private sharpWidth = 0;
  /** Sharp copies that failed to load, not tried again */
  private failed = new Set<number>();
  /** Changes when it stops, so loads still on their way are thrown out */
  private run = 0;
  private id = (screenIds += 1);

  constructor(
    private gl: WebGLRenderer,
    private project: ScreenProject,
    private material: ShaderMaterial,
    /** Something new to show: draw a frame (they are only drawn on demand with reduced motion) */
    private changed: () => void
  ) {}

  get count() {
    return this.project.images.length;
  }

  start() {
    this.load(0);
  }

  load(index: number) {
    const image = this.project.images[index];
    if (!image || this.textures.has(index) || this.loading.has(index)) return;
    this.loading.add(index);
    const { run } = this;
    loadShot(this.gl, image, shotWidth)
      .then((texture) => {
        if (run !== this.run) {
          texture.dispose();
          return;
        }
        this.loading.delete(index);
        this.textures.set(index, texture);
        if (index === this.index && !this.sharp.has(index)) this.show(texture);
      })
      .catch(() => this.loading.delete(index));
  }

  /** A project with no screenshots shows `art` (its ProjectArt) as its only shot */
  placeholder(art: Texture) {
    if (this.textures.has(0)) {
      art.dispose();
      return;
    }
    art.userData.fit = 'whole' satisfies Fit;
    this.textures.set(0, art);
    this.show(art);
  }

  private show(texture: Texture) {
    setUniform(this.material, 'uMap', texture);
    setUniform(this.material, 'uHasMap', 1);
    this.changed();
  }

  /** The best copy of a shot there is: the sharp one, else the working copy */
  copy(index: number) {
    return this.sharp.get(index) ?? this.textures.get(index);
  }

  ready(index: number) {
    return this.textures.has(index);
  }

  /** Whether a shot's sharp copy is in, or it needs none (its source is no wider than the working copy) */
  sharpReady(index: number) {
    const image = this.project.images[index];
    return this.sharp.has(index) || !image || image.width <= shotWidth || this.failed.has(index);
  }

  /** The shots it wants sharp: the one up, the one fading in, and while it plays the next */
  private wanted(playing: boolean) {
    const wanted = [this.index];
    if (this.next >= 0) wanted.push(this.next);
    else if (playing && this.count > 1) wanted.push((this.index + 1) % this.count);
    return wanted;
  }

  /**
   * Keeps it sharp ahead of the camera: copies `width` wide of the shots it
   * wants, loaded in turn with every other screen's and swapped in as they
   * land. `priority` is how many screens it is from the one in front: nearest
   * first, and far ones are only fetched. Copies of shots it has moved on
   * from are dropped
   */
  sharpen(width: number, priority: number, playing: boolean) {
    // Made for a smaller canvas (the window has grown since): start again
    if (this.sharpWidth && width > this.sharpWidth * 1.15) this.soften();
    if (!this.sharpWidth) this.sharpWidth = width;
    const wanted = this.wanted(playing);
    for (const [index, texture] of this.sharp)
      if (!wanted.includes(index) || priority > sharpFar) this.drop(index, texture);
    for (const index of wanted) {
      const image = this.project.images[index];
      if (!image || image.width <= shotWidth || this.failed.has(index)) continue;
      if (this.sharp.has(index)) continue;
      // All of them download now, at low priority, so none waits on the
      // network (or the image endpoint's first resize) when its turn comes
      prefetch(optimisedImage(image.url, this.sharpWidth));
      if (priority > sharpNear + 0.5) continue;
      const key = `${this.id}:${index}`;
      const job = waiting.get(key);
      if (job) job.priority = priority;
      else if (!this.sharpLoading.has(index)) {
        this.sharpLoading.add(index);
        const { run } = this;
        enqueue(key, { priority, run: () => this.loadSharp(index, image, run) });
      }
    }
  }

  private async loadSharp(index: number, image: Shot, run: number) {
    const width = this.sharpWidth;
    // Stopped, or moved on, while it waited its turn
    if (run !== this.run) return;
    if (!this.wanted(true).includes(index)) {
      this.sharpLoading.delete(index);
      return;
    }
    try {
      const texture = await loadShot(this.gl, image, width, landed);
      if (run !== this.run) {
        texture.dispose();
        return;
      }
      this.sharpLoading.delete(index);
      // Remade at another size since
      if (this.sharpWidth !== width) {
        texture.dispose();
        return;
      }
      this.sharp.set(index, texture);
      if (this.index === index) this.show(texture);
      if (this.next === index) setUniform(this.material, 'uMapB', texture);
    } catch {
      if (run !== this.run) return;
      this.sharpLoading.delete(index);
      this.failed.add(index);
    }
  }

  /** Drops a sharp copy, putting the working copy back wherever it is showing */
  private drop(index: number, texture: Texture) {
    const { uniforms } = this.material;
    const working = this.textures.get(index) ?? null;
    if (uniforms.uMap.value === texture) uniforms.uMap.value = working;
    if (uniforms.uMapB.value === texture) uniforms.uMapB.value = working;
    texture.dispose();
    this.sharp.delete(index);
  }

  /** Back to the working copies, to sharpen again at a new size */
  private soften() {
    this.sharpWidth = 0;
    for (const [index, texture] of this.sharp) this.drop(index, texture);
  }

  /** Lets go of everything; `start` begins again from scratch */
  stop() {
    this.run += 1;
    for (const key of [...waiting.keys()]) if (key.startsWith(`${this.id}:`)) waiting.delete(key);
    this.textures.forEach((texture) => texture.dispose());
    this.sharp.forEach((texture) => texture.dispose());
    this.textures.clear();
    this.loading.clear();
    this.sharp.clear();
    this.sharpLoading.clear();
    this.sharpWidth = 0;
    this.index = 0;
    this.next = -1;
    setUniform(this.material, 'uHasMap', 0);
    setUniform(this.material, 'uMix', 0);
  }
}
