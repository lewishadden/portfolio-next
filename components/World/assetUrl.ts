/** Hashes of the 3D assets by address, set at build time (next.config.js); none in development */
const versions = JSON.parse(process.env.ASSET_VERSIONS || '{}') as Record<string, string>;

/**
 * The address a 3D asset (a model, the texture transcoder) is fetched at:
 * with its content's hash, so browsers can keep it for good. Everything
 * three.js loads goes through this (downloads.ts), and so must a prefetch,
 * or the same file downloads twice.
 */
export const assetUrl = (url: string) => (versions[url] ? `${url}?v=${versions[url]}` : url);
