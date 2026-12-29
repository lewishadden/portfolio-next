# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Lewis Hadden's portfolio: Next.js 16 (App Router), React 19, TypeScript, SCSS. Six routes (`/`, `/about`, `/experience`, `/projects`, `/skills`, `/contact`), a statically generated page per project (`/projects/[slug]`) and a 404 share one header and closing view. Behind every page sits one persistent three.js world (React Three Fiber): each route is a "station" in space under its own painted sky, navigating flies the camera between them, and scrolling moves the camera within a station. Two kinds of page sit outside the navigation and outside search: `/for/<company>` (made for one job application, built at `/for/new`) and `/fly` (a phone as the flight stick for free roam). Portfolio content is static (`content/content.json`) and every page is prerendered except `/for` and `/for/<company>`, which read their link. At runtime the server also runs `app/api/sendmail` (contact form), `app/api/geo` (the visitor's rough location for Google Analytics), `app/api/live` (the live layer) and `next/image` optimisation, so the site needs a Node server (deployed on Vercel).

**AGENTS.md is the exhaustive reference.** It describes every subsystem feature by feature (loading, header, flights, tours, free roam, photo mode, X-ray, the live layer, job links, each station) and records _why_ things are built the way they are; most of those choices fixed a specific jank, perf or a11y bug. Read the relevant paragraph there before changing a subsystem, and update it in the same PR when behaviour changes. This file is the map; AGENTS.md is the detail. The visual design ("documentary space": photographed, not rendered; one hard sun; type on the scene; no neon) is specified in `docs/superpowers/specs/2026-12-29-photoreal-universe-design.md`. The two older specs beside it are superseded.

## Commands

Node 26 (`.nvmrc`), npm 12. Copy `.env.SAMPLE` to `.env` (`NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_GOOGLE_ANALYTICS_ID`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_EMAIL`, `SMTP_PASS`; `LIVE=off` switches the live layer off).

```sh
npm run dev               # dev server on :3000
npm run build             # production build
npm run start -- -p 3100  # serve the build (plain `npm run start` wants :3000)
npm run verify            # prettier:check + eslint + stylelint + tsc; run before committing
npm run lint              # eslint + stylelint only
npm run typecheck         # tsc --noEmit only
npm run prettier:write    # format everything (prettier:check skips .scss, so run this after SCSS edits)
npm run lint:fix          # eslint --fix + stylelint --fix
npm run analyze           # build with the bundle analyzer
```

`npm run purgecss` rewrites the built CSS in `.next/static/chunks` in place and isn't part of CI or deploys. `npm run indexnow` submits to IndexNow only the pages new, changed or removed since its last run: it fingerprints every live page in the production sitemap and records the run in `~/.local/state/indexnow`, outside the repo. It's a network side effect, so run it after a production deploy, never as a check; `npm run indexnow -- --dry` previews what it would submit (flags go after the `--`). `public/f01e788253de41b49344920789ed78b3.txt` is its ownership key, so don't delete it.

End-to-end tests (Playwright; there is no unit test runner, and plain modules such as the job link token or the live hub are tested directly inside the specs). CI (`.github/workflows/ci.yml`) runs `verify`, then `build`, then the e2e suite on every pull request.

```sh
npx playwright install chromium                    # once (or set PLAYWRIGHT_CHROMIUM_PATH)
npm run build && npm run test:e2e                  # starts `next start` on :3100 itself
npx playwright test tests/e2e/projects.spec.ts     # one file
npx playwright test -g "take over the page"        # tests whose title matches
npx playwright test --project=chromium-webgl       # only the @webgl tests
PLAYWRIGHT_BASE_URL=http://localhost:3000 npx playwright test   # against a running server
```

- `playwright.config.ts` has two projects. `chromium` runs everything not tagged `@webgl` and adds no WebGL flags, but Playwright's Chromium still exposes SwiftShader WebGL, so never assume WebGL is absent there: the fixtures switch the world off by default, and a test that needs "no WebGL" stubs `getContext` (see `world.spec.ts`). `chromium-webgl` runs only `@webgl` tests, with SwiftShader flags, one worker and a 3-minute timeout. Never add the SwiftShader flags to the default project: recent Chrome stalls navigations for seconds with them.
- Locally the config reuses any server already on :3100, so a stale `next start` there means you're testing old code.
- Tests run against the real `content.json`: Drive King, Sidenote, Audi Form Builder (a full-page shot), AirDoctor Webhook (a logo), the `ibm-2021` role and Alexander Romero's recommendation are used as fixtures, and `routes` in `tests/e2e/fixtures.ts` lists the six pages. Renaming, removing or re-flagging those breaks CI.
- `legibility.spec.ts` (`@webgl`) measures the contrast of page copy against what is really drawn behind it. Expect it to fail after a careless change to a sky, a station or a camera pose.
- Test-writing rules and what each spec relies on are in AGENTS.md › Component Structure and › Testing.
- Next 16 builds dev output into `.next/dev`, so `npm run build` and a production server on another port can run while `npm run dev` is up. Judge performance and loading behaviour on a production build: dev compiles routes and chunks on demand, which adds seconds the real site doesn't have.
- `.claude/launch.json` has preview configs `next-dev` (`npm run dev`, :3000 or the next free port) and `next-prod` (`next start -p 3100`, after a build).

Generators (run after changing their inputs; outputs are committed; AGENTS.md › Generators says what each needs and makes):

```sh
node scripts/generate-iconify-bundle.mjs   # offline icon bundle, after using any new icon name
node scripts/generate-brand-icons.mjs      # favicon / app icons from the brand mark geometry
node scripts/generate-og-skies.mjs <dir>   # skies behind the Open Graph cards
node scripts/optimize-skies.mjs <raw-dir>     # sky plates (hd/sd AVIF)
node scripts/optimize-heroes.mjs <raw-dir>    # hero GLBs (hd/sd): simplify + meshopt + KTX2
node scripts/optimize-stations.mjs <raw-dir>  # station hulls (hd/sd): the same
node scripts/bake-occlusion.mjs <file.glb …>  # shadow in seams, into vertex colours; after either of those
node scripts/drop-top-mip.mjs <file.glb …>    # halves a model's textures without re-encoding (--slots normal,orm)
node scripts/optimize-earth.mjs <raw-dir>     # contact's Earth maps and its still
node scripts/optimize-giant.mjs <giant.png>   # skills' gas giant map
node scripts/generate-ar-model.mjs         # the astronaut for AR (usdz + glb)
node scripts/generate-stills.mjs           # what shows with 3D off (home, about, experience)
node scripts/capture-laptop.mjs            # the page on the astronaut's laptop (opening shot)
```

## Architecture

### Pages and data

- `app/**/page.tsx` are server components: each calls `getPageContent()` (`utils/serverUtils.ts`, which reads the whole of `content/content.json`), takes the sections it needs and passes them as props to the page components in `components/<Name>/` (mostly client components; `Home` is a server component). The root layout, `utils/seo.ts`, `app/sitemap.ts` and the OG renderers import `content.json` directly instead.
- `content.json` is the single source for portfolio content (counts the copy quotes are written `{projectCount}` / `{skillCount}` and filled by `fillCounts()`, `utils/contentCounts.ts`); shared types are in `types/index.d.ts` (import from `@/types`). Each page's SEO title and description are constants in its `page.tsx` (a project's are its `seoTitle` and `seoDescription`), and OG card copy is in each `opengraph-image.tsx`. `about.recommendations` are quoted verbatim from LinkedIn: never reword them.
- Content that isn't derived from `content.json`: `public/llms.txt` is hand-written (update it when projects, roles or skills change; a test wants an entry with a `Details:` line for every project). `global.contentUpdated` is deliberately used instead of the build date as every sitemap URL's `lastModified` and the home JSON-LD's `dateModified`, so bump it when content meaningfully changes.
- SEO: inner routes set metadata with `pageMetadata()` (`utils/seo.ts`) and JSON-LD with `components/Seo/PageJsonLd`; the home page uses the root layout's `metadata` and its own inline ProfilePage JSON-LD; the layout adds Person + WebSite JSON-LD everywhere. Every route has an `opengraph-image.tsx` built on `app/_og/OgImage.tsx`.
- `app/layout.tsx` composes the shell. `ThemeScript` sits in `<head>` and runs before first paint. `ClientProviders` (theme context, `IconifyLoader`, Lenis, Framer `LazyMotion` + `MotionConfig reducedMotion="user"`; sets `html[data-hydrated]` on mount) wraps, in order: `BootScreen`, the skip link, `World`, `ScrollProgress`, `Header`, `<main id="main-content">` containing `PageTransition` (which wraps the page), `Footer`, `CommandPalette`, `StatsOverlay`, `RoamButton`. Everything but the main content is inside `SiteOnly`, which leaves it off `/fly`. The layout hands client code small serialisable slices of `content.json` (`WorldContent` for the world, `PaletteData` for the palette) rather than the whole file.
- `next.config.js` reads `config/securityHeaders.js` (headers and content policy; anything new the site loads belongs in it) and `config/assetVersions.js` (hashes 3D assets so browsers keep them for a year). Load 3D assets through three's loading manager or `prefetch()` in `routes.ts`, which add the hash, or the same file downloads twice.
- Projects: `/projects/[slug]` is SSG with `dynamicParams = false`. On `/projects`, "View details" is a real link; a plain click `history.pushState`s the URL and the modal opens from the pathname (`utils/projectPaths.ts`), so Back closes it and a refresh shows the full page. Modal and page share `components/Projects/ProjectBody`. The `/projects` page itself is a scroll runway that drives the camera down a helix of screens. A project with `"embed": true` can be used live on its own screen (`components/LiveSite`).
- Job links (`/for/<company>?t=<token>`): nothing is stored, so the token holds everything (`utils/roleToken.ts`, `utils/evidence.ts`). Project `slug`s, role `id`s and skill `name`s are part of links already sent: never rename one lightly.
- The live layer (`utils/live`, `app/api/live`, `/fly`): other visitors as ships and a phone as flight stick. It stores nothing. Off Vercel it runs a small `ws` server beside `next dev` / `next start`.

**Adding or changing a project** (the full checklist is in AGENTS.md): add an item to `content.json` `projects.items` with a unique `slug`, a `thumbnail` (Iconify `prefix:name`), `seoTitle` (35 to 45 characters), `seoDescription` (140 to 160) and `images[]`. Each image needs:

- a `url` under `/static/images/projects/<slug>/`;
- an `alt` (also its gallery caption);
- a `size` equal to the file's real pixels;
- `"fullPage": true` for top-to-bottom captures.

Screenshots are WebP (q90, or lossless when that's no bigger), never AVIF, and at most 8192px per side. Then:

- keep `helix.screens` in `components/World/stations.ts` at least the number of projects, or the last gets no 3D screen;
- add its entry to `public/llms.txt`, with a `Details:` line;
- for a live site, set `"embed": true` and add its host to `framedSites` in `config/securityHeaders.js`, once the site's own headers allow framing;
- regenerate the icon bundle for a new icon and bump `global.contentUpdated`.

The page, sitemap entry, OG card, palette entry, 3D screen and job link evidence all come from `content.json`.

### Where three.js may be imported

three.js is reached only through `next/dynamic`: `WorldCanvas` (loaded by `World.tsx` on `requestIdleCallback`, `ssr: false`) and the header logo's own small canvas `BrandMark3D` (loaded by `HeaderMark.tsx`). Everything the root layout imports statically must stay three-free. The DOM-safe world modules are:

- `components/World/routes.ts` (station keys, positions, paths, names, model, hull and map URLs, `liteQuery`)
- `worldStore.ts`, `worldMode.ts`, `pointerLock.ts`, `pageInputs.ts`, `tourFocus.ts`, `phoneStick.ts`
- `boot.ts`, `bootMemory.ts`, `signalStore.ts`, `skies.ts`, `tower.ts`, `climb.ts`, `liveScreen.ts`, `xray.ts`, `photo.ts`
- everything `World.tsx` imports statically: the overlays `NavRadar`, `WorldTooltip`, `TourOverlay`, `RoleTour`, `ExploreHud` (with `SignalsHud`, `Waypoints` and `PhotoMode`), `XrayOverlay` and `LaunchNotice`
- `StationFallback.tsx` (the pages import it)

`types.ts` and `bloomMask.ts` may only use `import type` from three. Check the split with `npm run analyze`.

### The world: DOM side and WebGL side

- **`World.tsx`** (in the root layout) decides whether the world runs, sets `html[data-world='on'|'off']` and lazy-loads `WorldCanvas`. Its inputs are `useWorldPreference`: WebGL support, Save-Data and the visitor's toggle. It wraps the canvas in an error boundary that is the real WebGL test (`reportWebGLUnavailable`), and mounts the DOM overlays and the page inputs (`pageInputs.ts`).
- **`worldStore.ts`** is the bus between the two sides: a plain mutable object plus small event emitters. DOM listeners write to it (scroll, pointer, which section / role / project is at the reading line, link-hover previews); `useFrame` callbacks read it every frame. Nothing re-renders React per frame. Its APIs include `onFlight` (subscribe to start / approach / end), `emitCue` (sound), `setPreview`, `focusOnPage` and `navigateTo`.
- **The page talks to the world through data attributes under `#main-content`:**
  - `data-world-section` is indexed against `companions[station]` in `stations.ts`, so adding, removing or reordering one on home, about or contact changes the camera poses (the footer's `closing` is outside `#main-content` and not counted);
  - `data-world-category` marks the skills categories;
  - `data-world-target="skill:<name>"|"role:<index>"` is where a click on a 3D object scrolls to, and what `#role-<n>` and `#skill-<name>` in an address lead to (`hooks/useWorldFocus.ts`).
- **`WorldCanvas.tsx`** is the world's single `<Canvas>`. Its `frameloop` is `'never'` until warm-up finishes, `'demand'` for reduced motion and `'always'` otherwise. Events come from `document.body` through `worldEvents` in `interaction.ts`, whose `filter` drops every hit unless the pointer is over open space (never page content, dialogs included). Don't give the Canvas an `eventPrefix`: R3F would swap in its own compute and skip that check.
- A station mounts when first visited, then stays mounted and hides itself when far away (`stationInRange`). The tour also pre-mounts its next stop, and free roam mounts the rest one at a time.

### How a navigation becomes a flight

1. When a flight will follow (world live in page mode, motion allowed, link to another station), a capture-phase click on an internal link clones `#main-content` (and the footer if on screen) into an inert, `aria-hidden` `.page-ghost`. So do `popstate` and `snapshotPage(href)` from code (the palette, `World`'s navigate handler). The code is in `components/PageTransition/pageSnapshot.ts`. The clone has ids, names and `data-world-*` stripped. `releaseSnapshot` shows it on the route change and it leaves the way the camera turns; it's dropped after 3s if no navigation follows.
2. On the next frame `CameraRig` plans a path from the camera's current pose (`planFlight` in `flight.ts`). It's either an "ahead" cubic Bézier (`planAhead`) whose view locks onto the destination, or, when the destination is behind and over 30 units away, an "about-turn" arc (`planAbout`). The rig writes `worldStore.flight` and fires `emitFlight('start', station)`, which `onFlight` listeners receive.
3. On final approach (`'approach'`) `PageTransition` reveals the new page's copy, so text arrives with the camera, and the destination station powers up (`power.tsx`). With sound on, a swell plays as the flight sets off, the `power` cue on approach, and clamps plus a chime on arrival (`'end'`).
4. Once docked, page scroll drives the camera: the DOM writes reading state into `worldStore` and `stationCamera()` in `stations.ts` turns it into a pose per station (`stationFraming` handles narrow, stacked layouts).

A link opens a page at its top; Back and Forward return to where it was left (`PageTransition/scrollMemory.ts`), and the camera flies straight there.

**Loading the world never blocks the page.** A full page load shows `BootScreen`, a hairline progress mark, while the world downloads and warms up behind copy that is already there (`reportBoot` / `readyBoot` / `finishBoot` in `boot.ts`). `ThemeScript` raises `html[data-boot='loading']` before first paint, and only when the world will run:

- not switched off;
- WebGL API present, no Save-Data;
- not a crawler, and not `/fly`;
- not loaded in the last 30 minutes (`bootMemory.ts`, localStorage `world-loaded-at`).

`useBooted()` / `whenBooted()` mean the world is ready and showing (or there is none), for things that belong to its opening. Never gate page copy or controls on them: use `useHydrated()`.

`worldMode.ts` holds the world's mode: `page`, `tour` or `explore` (free roam), mirrored to `html[data-world-mode]`. Start a mode with `launchWorldMode('tour' | 'explore', enableWorld)`, which switches the world on first if needed and, for explore, requests pointer lock inside the click or key press; `LaunchNotice` covers the wait. A third argument gives the tour its own stops (`RoleTour`). `worldMode.exit()` returns to `page`. Free roam also has photo mode (`photo.ts`; `/?view=<token>` opens at a view), and the X-ray (`xray.ts`) works in any mode.

### Stations

Each station is `components/World/stations/<Name>Station.tsx`:

- **Sky and light:** its plate, sun, skylight, fog, gas colour and shadow box, for both themes, in `skies.ts`. `sunDirection` (`sky.ts`) moves: read it every frame, never copy it at load.
- **Glow materials:** built by a module-level factory passed to `useThemedMaterials(factory, theme, station)` (`stationHooks.ts`).
- **Power:** the tree is wrapped in `<StationScope station>`.
- **Hull:** `<StationHull>`, `hd` on desktop and `sd` on lite devices, aged and lit by `hull.ts`.
- **Code-built parts:** from `parts.tsx`, or `piece()` / `assemble()` in `hardware.ts` for machinery.
- **Hero GLBs (optional):** `heroUrl()` via `<Model>`. The astronaut on home, about and the 404 is one model posed in code (`astronaut.ts`). `<Model>` loads with meshopt + KTX2 through the self-hosted Basis transcoder in `public/static/basis`. **No Draco**: it would fetch a decoder from a CDN. `<Model>` shows the procedural `HoloCore` while loading and if the GLB fails.

What is particular to each: home's gate, opening shot and film (`opening.ts`, `HomeFilm.tsx`); experience's tower (`tower.ts`, `climb.ts`); projects' robot arms and `ProjectScreen.tsx`; skills' ringed giant (`GasGiant.tsx`, `SkillDiscs.tsx`) and the evidence behind each skill (`utils/skillEvidence.ts`); contact's Earth, lit by the real sun (`Earth.tsx`, `earthSun.ts`), and its courier.

**A new route needs a new station:** `stationForPath()` sends unknown path segments to the 404 `lost` station. Adding a key to `stationKeys` (`routes.ts`; its order is the tour, radar and number-key order) makes tsc flag:

- the other `routes.ts` tables;
- `skies` and `shadowBoxes` in `skies.ts`;
- `shots` in `stations.ts`;
- `stationVoices` in `components/Sound/spatial.ts`.

These must be done by hand (AGENTS.md has the full list):

- `$stations` in `app/theme-variables.scss` (the page's colours);
- a sky plate, a hull GLB with baked occlusion, and a still for when 3D is off (`illustrations` in `StationFallback.tsx`);
- a `stationCamera` case unless the default static pose will do, plus optional `beaconHeights` / `companions` / `xrayNotes`;
- the mount in `WorldCanvas.tsx` (`has('<key>') && <Precompiled>…`);
- `stationSlots` in `components/BrandMark/markGeometry.ts`;
- the Open Graph card (`accents` in `app/_og/OgImage.tsx`, its sky in `app/_og/skies`);
- `global.navItems` and `tour.stops` in `content.json`;
- `app/sitemap.ts`;
- the e2e `routes` list and `pages` in `legibility.spec.ts`.

### Rules that are easy to break

Code comments and AGENTS.md record the bugs behind each of these.

- **Warm-up:** WebGL compiles a shader on first draw and blocks the main thread. Anything new must be compiled before it is drawn:
  - wrap it in `<Precompiled>`;
  - register async GPU work with `useWarmupTask()`;
  - upload textures through `queueUpload()` (one per frame);
  - composer passes are precompiled with `precompileComposer`.
- **Post-processing:** `Effects` builds the same three passes on every quality tier. Tiers (`quality.ts`; the current one is on `html[data-world-tier]`) only change four things: pixel ratio, bloom's internal resolution, whether colour fringes and sun shafts run (high only), and how many gas wisps draw. Adding or dropping a pass per tier rebuilds the composer and makes the world flicker. Renderer tone mapping is off: `HighlightRolloffEffect` is the only tone curve, and `toneMapped: false` on a material does nothing. The renderer isn't antialiased; SMAA is the antialiasing.
- **Bloom:** project screens are masked out of bloom (`maskBloom()`, `bloomMask.ts`); mask anything else that must keep its own brightness the same way. Keep the sky below the bloom threshold.
- **Shader NaNs:** clamp every `pow()` base to `[0, 1]`. `1.0 - abs(facing)` or `0.5 + 0.5 * sin(x)` can round just below 0, `pow()` of a negative base is NaN on Apple GPUs, and bloom's mip chain spreads one NaN pixel into a full-screen black flash.
- **React hooks lint rules:** eslint-config-next 16 enables eslint-plugin-react-hooks 7's React Compiler rules (`react-hooks/immutability`, `refs`, `purity`, …) as errors, though the compiler itself is off. They forbid mutating hook return values in components. Mutate uniforms per frame through module-level helpers (`setUniform()` in `components/World/utils.ts`) and keep per-frame state in plain objects or classes. Tag additive glow materials with `asGlow()` so the light theme can switch their blending.
- **Shadows** are decided once (off on lite devices): toggling them recompiles every lit material. So does adding a light as a station mounts (the tower's lamps are worked out in its materials instead), and a theme change must only write uniforms.
- **Copy sits on the scene**, with no panels under it. Plates are painted with a quiet left third and the veil (`--veil-copy`, `--veil-reading` in `World.scss`) adds only what measured contrast needs. Keep bright or moving things out of the copy's side of the frame (`behindCopy` in `Asteroids.tsx`, `lens` in `giantMaterials.ts`).
- **Camera:** never aim the camera at a point on its own path, or at fixed points from its moving position, without a rate limit. When changing `flight.ts` or `CameraRig.tsx`, simulate all 30 ordered pairs of the six navigable stations (turn rate, total rotation, clearance) at desktop and phone sizes, not just the flight that looked wrong. No harness is checked in: `flight.ts` (`planFlight`, `flightPosition`, `flightRotation`) is plain three.js maths, so write a throwaway script.
- **3D project screens** fetch shots through `/_next/image` but resize and flip them themselves in a worker (`imageDecoder.ts`), then upload via `queueUpload`. Don't rely on `/_next/image` to resize: it can return the full-size original.
- **DOM lookups of page content** must be scoped to `#main-content`: the outgoing page's ghost keeps its classes for about a second.

### Every feature must degrade

- **World off** (`html[data-world='off']`). Triggers: no WebGL API or the canvas fails to start, Save-Data, or the header's `WorldToggle` (localStorage `world` = `'off'`). Crawlers still get the world; they only skip the progress mark. With the world off, the station's painted sky and a 2D still of it (`.station-fallback`) replace the canvas, and the film and the projects ride still work with screenshots. A world that breaks down (a failed download, a WebGL context lost again and again) suspends itself for the visit and the toggle can try again.
- **No JavaScript:** content is semantic server-rendered HTML at full strength; `Reveal` only holds back what is below the fold, once the app runs. A few Framer entrances still render opacity 0 into the server HTML, so `ThemeScript` emits a `<noscript>` style that shows them. It also starts failsafe timers: if `html[data-hydrated]` hasn't appeared after 4s, it sets `html[data-failsafe]`, which reveals them; `PageTransition` removes it on the first route change. `tests/e2e/no-js.spec.ts` covers this.
- **Reduced motion:** the canvas renders on demand, the camera cuts instead of flying, ambient motion stops. A change with no scroll behind it has to ask for a frame.
- **No live layer** (`LIVE=off`, another host, an old page): free roam works as if it didn't exist, with nothing in the console.
- **Lite devices** (`liteQuery`: `(max-width: 760px), (pointer: coarse)`): sd hulls, fewer particles, no shadows, quality capped at medium.
- The canvas is `aria-hidden`; everything a visitor reads or operates stays in the DOM (WCAG 2.1 AA).

### Debugging aids

- `html` data attributes: `data-station`, `data-world`, `data-world-mode`, `data-world-tier`, `data-world-xray`, `data-world-photo`, `data-boot`, `data-hydrated`, `data-failsafe`, `data-closing`, `data-ride`, `data-live-site`, `data-climb`.
- localStorage: `world` (`'off'` disables the world), `theme`, `sound`, `signals` (free-roam finds), `visitors` (whether other visitors see you in free roam), `world-tilt`, `world-loaded-at` (remove it to see the progress mark and the opening shot again).
- ⌘K / Ctrl+K toggles the command palette: pages, projects, links, world modes (tour, free roam, 3D toggle), actions (sound, theme, copy email, CV) and a toy terminal.
- ⌥⇧X / Alt+Shift+X turns on the X-ray; in free roam `P` is photo mode and `F` pairs a phone.
- ⌥⇧S / Alt+Shift+S toggles the stats overlay: FPS and frame times, renderer counters from `StatsProbe` (draw calls, triangles, textures, programs, canvas size / DPR), quality tier, camera position and speed, mode and flight progress.

## Conventions

Code conventions are in AGENTS.md › Key Conventions and › Styling: import grouping, camelCase for every identifier including constants (never `SCREAMING_SNAKE_CASE`), BEM classes, one folder per component, theme tokens (`--accent-station` and `--accent-station-text` are the page's own colours) and the shared page system in `app/page.scss`. Nothing enforces import order, so follow the file you're in. Beyond those:

- **Copy:** no em-dashes in user-facing text (content.json, metadata, OG text, `llms.txt`, UI strings); use a colon, comma, parentheses or full stop (en-dashes in date ranges are fine). British spelling. Titles read `Section: Topic | Lewis Hadden` (`pageMetadata()` appends the name).
- **Smooth scroll is Lenis** (`ReactLenis root` in `ClientProviders`). A new dialog locks the page with `useScrollLock()` (`ProjectDetailsModal`, `LiveSite`), which is counted so nested dialogs work; inner scrollers get `data-lenis-prevent`; code scrolls with `lenis.scrollTo`.
- **Entrance animations** use `Reveal` / `RevealGroup` / `RevealItem` / `ScrambleText` from `components/Motion` (they only animate what is below the fold); anything else uses `m.*` rather than `motion.*`: `LazyMotion` loads only `domAnimation`, so the `layout` and `drag` features aren't loaded.

## Git and deployment

Vercel builds a preview for every pull request and deploys `main` to production; DigitalOcean only manages DNS. Work lands as squash-merged PRs into `main`. Commit and PR titles are plain-English sentences about the visible effect (e.g. "Keep the 3D world from reacting under page content (#64)"). Bodies say what was wrong, why, and what the fix does, with measurements for perf work.
