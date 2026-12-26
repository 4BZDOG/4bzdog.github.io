# 4bzdog.github.io

The landing page for everything on [github.com/4BZDOG](https://github.com/4BZDOG): a catalogue of the games, classroom tools and study guides, each with its own live, interactive plate.

**Live:** https://4bzdog.github.io/

## How it works

```
projects.json          hand-written copy for each project (title, blurb, features, accent colour, scene)
data/stats-snapshot.json   last known GitHub numbers, used if the API can't be reached
scripts/build.mjs      merges the two, renders src/index.html → dist/
src/                   the page: HTML template, CSS, JS, one scene module per project
.github/workflows/     builds and deploys to GitHub Pages
```

The build is plain Node (20+) with no dependencies. It pulls each repo's commit count, start date and last push from the GitHub API and writes them into the page, so the page never goes stale by hand. It also writes `robots.txt` and `sitemap.xml` to `dist/`.

GitHub Actions rebuilds and deploys the site:

- on every push to `main`
- early every morning (Sydney time), so the stats stay current
- whenever you press **Run workflow** on the Actions tab

The build also stamps every CSS and JS file with a content hash (`?v=…`) and adds an import map, so the modules that `main.js` loads are versioned too. A file that hasn't changed keeps its hash and stays cached, and a changed file gets a new one. That way a deploy never mixes new HTML with stale scripts.

**New repos show up by themselves.** Any public repo that isn't in `projects.json` appears in a *Lab* chapter with its GitHub description and a generated constellation. To give it a proper plate, add an entry to `projects.json`.

> GitHub pauses scheduled workflows in a public repo after 60 days with no commits. If the daily rebuild stops, push any change (or run the workflow by hand) to restart it.

## Editing

| To change… | Edit |
|---|---|
| A project's words, colour, order or button text | `projects.json` |
| Chapter titles and blurbs (Play / Work / Lab) | `groups` in `projects.json` |
| The hero line, About section or footer | `src/index.html` |
| Look and feel | `src/css/site.css` |
| How each card is composed (wide stage, or a stage beside the text) | `LAYOUTS` in `scripts/build.mjs`, and the *Exhibit compositions* section of `src/css/site.css` |
| The typefaces | `src/css/fonts.css`, with the files in `src/fonts/` (Latin subsets, SIL Open Font License, see `src/fonts/OFL.txt`) |
| A project's animated plate | `src/js/scenes/<scene>.js` |

To hide a repo from the page completely, add its name to `exclude` in `projects.json`.

Each project entry looks like this:

```json
{
  "repo": "trusscraft",
  "group": "play",
  "title": "TrussCraft",
  "kind": "Game",
  "subject": "Physics · Statics",
  "scene": "truss",
  "accent": "#5aa9ff",
  "tagline": "Build a bridge. Run the load test. Watch the forces.",
  "description": "…",
  "features": ["…"],
  "stack": ["Vanilla JS", "Canvas"],
  "cta": "Play TrussCraft",
  "caption": "What the animated plate is showing.",
  "alt": "A text description of the plate for screen readers."
}
```

`url` is optional. It defaults to the repo's GitHub Pages address.

Add `"pricing": {"model": "free", "note": "…"}` for a Free badge, or `{"model": "paid", "note": "…", "tiers": [{"name", "price", "period", "features": [], "highlight": true}]}` for tier cards. The top-level `bundle` object renders the Teacher Toolkit card under the Work chapter. Specs for porting three of the plates into their own projects are in `docs/specs/`.

### Motion, the toybox and getting around

Five optional layers sit on top of the page. If any of them fails to load, the page still works.

| File | What it does |
|---|---|
| `src/js/motion.js`, `src/css/motion.css` | Scroll-progress bar, cursor spotlight tinted by the project under the pointer, magnetic buttons, heading scramble, staggered entrances, the scroll-reactive project marquee, drifting background grid and a pixel burst on the logo |
| `src/js/toybox.js`, `src/css/toybox.css` | The Toybox: every project is a block in a small 2D rigid-body world. Drag, fling, shake or reset them, and tap one to jump to its plate. Touch-safe, keyboard reachable through a hidden link list, and a static grid under reduced motion |
| `src/js/nav.js`, `src/css/nav.css` | Getting around: **Fetch**, a quick-jump palette (press `/` or Ctrl/Cmd+K, or use the Fetch button), a wayfinder rail of ticks down the right edge on desktop, and a now-viewing pill with previous and next. `j` / `k` step between plates. On a phone, Fetch opens as a bottom sheet |
| `src/js/capybara.js`, `src/css/capybara.css` | The capybara: a small jointed figure, drawn with canvas paths, with a yuzu on its head (tinted with the project on screen). It ambles along the top of the window as the scroll-progress marker, planting each foot, bounds along with dust on a fast scroll and swings round when it changes direction. Resting, it settles into a loaf and nibbles grass, sniffs, looks about, tosses and catches its fruit, flaps its ears, stretches, yawns and dozes off; birds (blue tit, robin, canary) and a butterfly drop in. At the bottom of the page it soaks in a steaming hot spring, and shakes itself dry on the way out. A fast scroll startles it awake; hovering pets it, or makes it popcorn if it was asleep. Clicking squeaks, tosses the fruit and opens Fetch. Actions set targets for the joints in `REST`, which ease towards them, so any action can be interrupted. One requestAnimationFrame loop runs only while something moves and stops once it is asleep, and reduced motion gets one still frame |
| `src/js/glass.js`, `src/css/glass.css` | Liquid Glass on the floating navigation: the top bar capsules, the now-viewing pill and the Fetch button and palette. A frosted pane everywhere; Chromium on a desktop also refracts through a vendored copy of [glascii](https://github.com/myalydev/glascii) (MIT). Solid surfaces stay where `backdrop-filter` is missing or reduced transparency or more contrast is asked for |

All of them are generated from the same project list as the rest of the page, so new repos join the marquee, the toybox and Fetch automatically. Without JavaScript, the index near the top and the previous / next links under every plate still get you everywhere.

### Scenes

Every plate is a small module in `src/js/scenes/` that exports `(host, { reduced, accent, seed }) => ({ start, stop })`. The page loads a scene only when its plate scrolls near the screen, and pauses it again when it scrolls away or the tab is hidden. When the visitor prefers reduced motion, `reduced` is `true` and every scene draws a single still frame instead of animating.

| Scene | Plate |
|---|---|
| `truss` | Spring-mass Pratt truss with a truck crossing it; members coloured by axial force; draggable joints |
| `terms` | A working match-three engine on a tilting 3D board, simplifying each line of like terms |
| `noise` | Gauge, creature and spectrum ring on a simulated classroom, with opt-in live microphone |
| `band6` | A typed HSC answer marked in red pen, capped at Band 3, then rewritten to Band 5 |
| `maths` | Seeded worksheet generator with a rolling seed odometer and SVG diagrams |
| `puzzle` | Word search generated from a vocab list, then solved word by word |
| `sudoku` | A Sudoku generated with symmetric clue removal that keeps exactly one solution, then solved cell by cell with its row, column and box lit |
| `softeng` | Linear search traced through a flowchart, NESA pseudocode and an array |
| `entcomp` | A small data set collected, cleaned and charted, with the tallest bar called out as the insight |
| `comptech` | A robot reads a sensor, decides and drives, shown as a live Input → Process → Output chart and pseudocode; click the grid to place walls and it re-plans with BFS |
| `cluck` | A pixel-art valley on a day and night cycle; click a floor to call the lift, click the chicken for a Cluckcoin |
| `yatzy` | Five dice with the exact best-play odds of four hands; click a die to hold it, click the table to roll |
| `constellation` | Default for new repos: a constellation seeded from the repo name |

## Local preview

```bash
npm run dev          # build from the snapshot (no network) and serve at http://localhost:8080
npm run build        # build with live GitHub stats
npm run snapshot     # build with live stats and refresh data/stats-snapshot.json
```

No `npm install` is needed. The scripts use only Node's standard library.
