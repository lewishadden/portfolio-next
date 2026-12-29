# Portfolio Next.js

This repo contains the code for my online web portfolio, live at
[portfolio.lewishadden.com](https://portfolio.lewishadden.com). It is built using
[Next.js](https://nextjs.org/) (v16), React 19, TypeScript, SCSS and
[three.js](https://threejs.org/).

## Setup local development

### Pre-requisites

- Ensure you are running Node 26 (`v26.13.0`, see `.nvmrc`). If you have NVM installed, you can simply run `nvm use`
- Copy `.env.SAMPLE` to `.env` and configure your environment variables

### Install project dependencies

- Run `npm install`

### Run the development server

- Run `npm run dev` to start the dev server.
- Make any required code changes. The dev server watches for changes and rebuilds in real-time.

## Design & 3D world

The world is meant to look photographed rather than rendered: painted skies, one hard sun, real
materials, and page copy set straight on the scene. The light theme is a dawn orbit. The design is
written down in `docs/superpowers/specs/2026-12-29-photoreal-universe-design.md`.

A single persistent WebGL canvas (three.js + React Three Fiber, `components/World`) sits behind every
page. Each route is a station in space with its own sky, light and colour; navigating flies the camera
between them and page scroll moves it within a station.

- **Home**: an astronaut typing in front of a gate onto another sky, then three projects on
  cinema-sized screens. On a phone you can stand the astronaut in your own room
- **About**: the same astronaut on a spacewalk
- **Experience**: a tower with a module for every role, which you can climb
- **Projects**: a helix of screens held out by robot arms. Every project has its own page at
  `/projects/<slug>`; from the ride it opens in a dialog at that same URL (Back closes it, a refresh
  shows the full page), and some sites can be used live on their screens
- **Skills**: a ringed gas giant with the toolkit in its rings, each skill linked to the work that used it
- **Contact**: the Earth, lit as it is right now

You can also take a guided tour, fly the world yourself in free roam (with a keyboard, a touch screen or
your phone as the flight stick, among other visitors' ships), take photos that link back to their exact
view, and press Alt+Shift+X to see how any scene is made.

None of it is needed to read the site. Every page is there before the 3D starts and works without
JavaScript, without WebGL, with Save-Data and with `prefers-reduced-motion`. The cube button in the header
switches 3D off (remembered), and a still of each station takes its place. The rendering steps between
three quality tiers as the frame rate allows, and phones and touch devices get lighter models.

`AGENTS.md` describes every part of the site in detail, and why it is built the way it is. `CLAUDE.md` is
the short version.

### Other visitors and the phone flight stick

Free roam's live layer (`utils/live`) passes on a ship's position and heading, and a phone's controls. It
stores nothing, and visitors can switch it off. On Vercel it runs behind a function; `npm run dev` and
`npm run start` start a small WebSocket server beside the site. Set `LIVE=off` to switch it off.

### 3D models and pictures

The raw models (image to 3D) and painted skies are not in the repo. The scripts below turn them into what
the site loads: compressed models and textures in a desktop and a lighter build. A model that fails to
load is replaced by a simple hologram, so the site never breaks on a failed download.

- `node scripts/optimize-skies.mjs <raw-dir>`: sky plates
- `node scripts/optimize-heroes.mjs <raw-dir>`: the astronaut, gate, courier, satellite, asteroid and
  tower modules
- `node scripts/optimize-stations.mjs <raw-dir>`: station hulls
- `node scripts/bake-occlusion.mjs <file.glb …>`: shadow in the models' seams, after either of those two
- `node scripts/drop-top-mip.mjs <file.glb …>`: halves a model's textures by leaving out their largest size, without re-encoding
- `node scripts/optimize-earth.mjs <raw-dir>` and `node scripts/optimize-giant.mjs <giant.png>`: the
  Earth's and the gas giant's maps

### Generated files

- `node scripts/generate-iconify-bundle.mjs`: offline icon bundle (run after adding icon names;
  dev builds warn in the console about any icon missing from it)
- `node scripts/generate-brand-icons.mjs`: favicon and app icons, from the logo's geometry
- `node scripts/generate-og-skies.mjs <plates-dir>`: the skies behind the Open Graph images (`app/_og`);
  every route has an `opengraph-image.tsx` built on the shared `app/_og/OgImage.tsx`
- `node scripts/generate-ar-model.mjs`: the astronaut for augmented reality
- `node scripts/generate-stills.mjs`: the pictures shown when 3D is off
- `node scripts/capture-laptop.mjs`: the page shown on the astronaut's laptop as the home page opens

### Contact form

`app/api/sendmail/route.ts` validates the payload with the same rules as the form
(`utils/contactValidation.ts`), caps the body size, drops bots (hidden honeypot field + minimum fill
time) with a fake success, and rate limits each IP to 5 messages per 10 minutes. The limiter is
in-memory, so it is per server instance and resets on deploy: use a shared store (e.g. Redis) if that ever
matters. SMTP settings come from `SMTP_HOST`, `SMTP_PORT`, `SMTP_EMAIL` and `SMTP_PASS` (port 465 uses TLS
from the start; any other port upgrades to it).

## Contributing

### Add a new feature

- Create a new branch from `main`
- Make any code changes following Next.js best practices.
- Add or update end-to-end tests in `tests/e2e`
- Run `npm run verify` and `npm run test:e2e` before opening a pull request (CI runs both)
- Update `AGENTS.md` when behaviour changes

### Deployment

- Vercel builds a preview for every pull request
- Merging into `main` (as a squash merge) deploys to production

## npm scripts

### Build and dev scripts

- `dev`: start Next.js dev server
- `build`: production build (`next build`)
- `start`: serve the production build (`next start`; the site needs a Node server for its API routes)
- `analyze`: analyzes application bundle with [@next/bundle-analyzer](https://www.npmjs.com/package/@next/bundle-analyzer)
- `purgecss`: removes unused CSS from the `.next` output

### Testing scripts

- `verify`: full check suite: prettier:check + lint + typecheck
- `test:e2e`: Playwright end-to-end suite (accessibility, contrast, project routes, 3D fallbacks, free roam's
  live layer, job links, contact API, SEO). Runs against a production build: `npm run build && npm run test:e2e`
  starts `next start` on port 3100 for you. First run `npx playwright install chromium`; set
  `PLAYWRIGHT_BASE_URL` to test an already running server, or `PLAYWRIGHT_CHROMIUM_PATH` to use an existing Chromium
- `typecheck`: checks TypeScript types
- `lint`: runs ESLint + Stylelint
- `prettier:check`: checks files with Prettier

### Other scripts

- `prettier:write`: formats all files with Prettier
- `lint:fix`: auto-fix ESLint + Stylelint issues
- `indexnow`: tells search engines which live pages have changed, after a production deploy
  (`npm run indexnow -- --dry` previews it)
