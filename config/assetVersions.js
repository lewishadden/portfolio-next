import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * The 3D assets browsers may keep for a year: each file's address gets its
 * content's hash (`?v=…`, added by components/World/assetUrl.ts), so a
 * changed file is a new address. Hashed at build time from what is in
 * public/, so there is nothing to regenerate when a model changes.
 */
const folders = ['static/models', 'static/basis', 'static/skies', 'static/earth', 'static/giant'];

/** Path under public/ (with its leading slash) → a short hash of the file */
export function assetVersions(root) {
  const publicDir = path.join(root, 'public');
  /** @type {Record<string, string>} */
  const versions = {};
  for (const folder of folders) {
    const files = readdirSync(path.join(publicDir, folder), {
      recursive: true,
      withFileTypes: true,
    });
    for (const file of files) {
      if (!file.isFile() || file.name.startsWith('.')) continue;
      const full = path.join(file.parentPath, file.name);
      const url = `/${path.relative(publicDir, full).split(path.sep).join('/')}`;
      versions[url] = createHash('sha256').update(readFileSync(full)).digest('hex').slice(0, 10);
    }
  }
  return versions;
}
