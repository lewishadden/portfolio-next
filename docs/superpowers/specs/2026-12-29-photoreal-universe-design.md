# Photoreal universe

Branch `claude/photoreal-universe`, cut from `main` (27d9923). PR 70 (`claude/world-immersion-rpta9t`) was closed because it did not look good. Nothing visual is ported from it. Its non-visual fixes may be, one at a time.

Lewis picked these from the ranked list of 29 December 2026: 1–6, 9–29, 31–34. Left out on purpose: 7 (his face and voice), 8 (long case studies), 30 (timeline gap).

## Art direction: documentary space

The world should look photographed, not rendered. Reference: Webb and Hubble mosaics, NASA EVA photography, The Martian, Gravity.

1. **One hard sun.** A warm key from the left, deep shadows, a cool dim fill from the nebula. No object is lit from everywhere.
2. **Neon is a practical, never a surface.** Cyan and violet appear as small lamps, screen edges and UI. No glowing shells, no additive halo discs behind objects, no fresnel "force field" planets.
3. **Real materials.** Woven fabric, crinkled foil, painted aluminium, scuffs. Roughness varies. Wear is subtle.
4. **Every station has its own sky and light.** You know where you are from colour alone.
5. **Dark, quiet left third.** Page copy sits there. Plates are painted that way, so copy stays readable without boxes or a heavy veil.
6. **Restraint in the UI.** Fewer cards, more type and space. One primary action per view. Chrome is quiet until used.

| Station    | Sky (dark theme)                       | Key light    | Accent (`--accent-station`) |
| ---------- | -------------------------------------- | ------------ | --------------------------- |
| home       | teal space, amber and rose dust cliffs | warm white   | amber                       |
| about      | golden reflection nebula, umber dust   | honey        | gold                        |
| experience | pillars, emerald and copper            | pale gold    | sea green                   |
| projects   | steel blue veils, low contrast         | neutral cool | ice blue                    |
| skills     | magenta and burgundy, indigo space     | rose white   | rose                        |
| contact    | clean Milky Way, black                 | neutral      | sky blue                    |
| lost       | ember supernova threads, almost empty  | dim orange   | ember                       |

**Light theme = dawn orbit.** A bright high-altitude sunrise: cloud sea and curved horizon low in frame, peach to powder blue above. Same models, low golden sun. Never a white void.

## Foundation (done first; everything else builds on it)

- `skies.ts`: plate per station and theme, colour script, light rig values. Plates are WebP, loaded for the current and next station only.
- `Nebula.tsx`: the dome shows the station's plate over a dark procedural base with stars, crossfades during a flight, and builds one environment map per station so metal reflects its own sky.
- `Lighting.tsx`: key, fill and shadow box per station. The shadow box covers the hull and the hero.
- `Landmarks.tsx`: the corner planet becomes a huge lit limb.
- Hero models: hd and sd builds, KTX2, `scripts/optimize-heroes.mjs`.

## Lanes

Each lane works in its own worktree and branch, owns the files listed, and is merged here one at a time.

| Lane       | Items                | Owns                                                                         |
| ---------- | -------------------- | ---------------------------------------------------------------------------- |
| foundation | 1, 3, 14             | sky, light, landmarks, hero pipeline, Home, About and Lost stations          |
| fixes      | 33, 34, live defects | API routes, contact form, headers, analytics, dependencies, scroll restore   |
| seo        | 28, 29, 31, 32       | metadata, share cards, sitemap, `content.json` copy, `llms.txt`, CV          |
| projects   | 4, 16, 22, 25, 27    | `ProjectsStation`, `components/Projects`                                     |
| contact    | 10                   | `ContactStation`, `components/Contact`                                       |
| skills     | 11                   | `SkillsStation`, `components/Skills`                                         |
| experience | 12                   | `ExperienceStation`, `components/Experience`                                 |
| atmosphere | 13, 20, 26           | `GasClouds`, `Asteroids`, `hull.ts`, `Shards`                                |
| interface  | 17, 19, 21, 24, 25   | Header, HUD, Footer, PageHead, NavRadar, RoamButton, BootScreen, global SCSS |
| home film  | 5                    | `components/Home`, home camera poses                                         |
| opening    | 2, 23                | cold open, AR model                                                          |
| photo      | 18                   | photo mode, viewpoint links                                                  |
| xray       | 6                    | x-ray mode, "How this world works" case study                                |
| roles      | 9                    | `/for` links and their builder                                               |
| live crew  | 15                   | phone controller, other visitors                                             |

## Rules for every lane

- CLAUDE.md applies, above all: warm-up, no pass added or dropped per tier, clamped `pow()` bases, no shader relink on a theme change, three.js kept out of the main bundle, copy without em-dashes, British spelling.
- Nothing may depend on motion, WebGL or JavaScript to be readable. Check world off, reduced motion and phone.
- WCAG 2.1 AA. New controls are 44px on touch.
- Look at screenshots of your own work, in both themes and at phone size, before calling it done.
- Do not edit `AGENTS.md`, `CLAUDE.md` or `README.md`. Put doc notes in your report; they are written once at the end.
- Facts about Lewis come only from `content.json` and the repo. Never invent results, dates, clients or numbers. LinkedIn recommendations are quoted, never reworded.

## Budgets

- Desktop home: at most 9 MB transferred by the time the loading screen lifts, 60fps at the high tier on an M-series Mac.
- Phone home: at most 4 MB, no shadows, sd models.
- LCP: under 1.5s desktop, under 3s on a 4x-throttled phone.
- Higgsfield: about 600 credits in all.
