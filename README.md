# GAME LAB

[![Pages](https://img.shields.io/badge/Live%20on-GitHub%20Pages-orange)](https://xanthanl.github.io/game-lab/)

A personal pile of frontend things — games mostly, plus a few sites and small tools
I wrote because I wanted them to exist. Everything you can click in the [live index](https://xanthanl.github.io/game-lab/)
runs straight in the browser: no install, no account, no build step on your side.

It is also a scratchpad for a recurring question — *how far can one HTML file go?*
The horror game, one survivor and one of the stage plays are each a single file with
zero dependencies, and eleven plays were each directed by a *different* coding agent from the
same one-line brief.

🔗 **<https://xanthanl.github.io/game-lab/>** · [中文说明](README.zh-CN.md)

---

## Play

| | What it is | Path |
|---|---|---|
| **奇点回响**<br>*Singularity Echo* | Inertia-drift asteroid-belt survival roguelike: three starting hulls, rocks split when shattered, twenty enemy types — including tadpole swarms that turn faster, hit harder and arrive in bigger clumps every wave — and a build picked one-of-three per level from 27 modules that level up to LV6, each maxing into a gold breakthrough upgrade; boost, repair and overdrive pickups spawn on the field. Offscreen targets glow as faint same-color dots on the screen edge; ESC opens a pause panel with the full build and stats plus a restart; runs auto-cache and resume after a refresh or close. A colossus boss — Mother Rock, Void Eye, Twin Rocks, Hydra Prime, Orbital Warden or Nemesis — rises every 5th wave; clearing wave 30 opens endless drift. A 260 KB page with procedural WebAudio, a vendored particle engine and an adapted WebGL fluid nebula that sheds its own layers when a GPU can't keep up; keyboard + mouse or touch. | [`/singularity-echo/`](https://xanthanl.github.io/game-lab/singularity-echo/) |
| **微软大战代码**<br>*Microsoft vs. Code* | A meme-born PvZ parody with the whole meta-game ported to programmer lore: 5 chapters × 2 levels, each chapter a computing scenario (offline mode, merge-conflict waterway, legacy-code fog, a CORS wall where only lobbed bug reports work), 11 cards, 11 enemies, star drops, an npm shop run by the rubber duck, a side-project garden watered with `git commit`, a per-row Ctrl+Z rescue, and a mobile card dock. | [`/microsoft-vs-code/`](https://xanthanl.github.io/game-lab/microsoft-vs-code/) |
| **植物大战僵尸**<br>*Plants vs Zombies* | Full recreation: 23 levels, 6 worlds, 26 plants, 17 zombies, 2 bosses, sun economy and wave pacing. Every sprite is drawn in vector code — not one game image in the folder. | [`/PVZ/`](https://xanthanl.github.io/game-lab/PVZ/) |
| **强渡火星**<br>*Forcing Mars* | Slay-the-Spire-like deckbuilder: 30 cards, 12 relics, 6 potions, 4 classes, descending 3 layers from the Martian surface to a 2,000 m core. Real ending, bilingual. | [`/forcing-mars/`](https://xanthanl.github.io/game-lab/forcing-mars/) |
| **咒 · 怨宅**<br>*JYU / Cursed House* | First-person Chinese horror. 5 chapters / 6 maps, a DDA raycaster, and a ghost with BFS pathfinding, view cones and hearing that sharpens as the ritual progresses. Wardrobe hiding, breath-holding, procedural WebAudio. Ships with touch controls. | [`/cursed-house/`](https://xanthanl.github.io/game-lab/cursed-house/) |
| **欧陆风云 · 1444**<br>*Europa 1444* | Browser grand strategy on a hand-drawn Europe / North Africa / Anatolia map: 60+ countries at the 1444 bookmark, economy, diplomacy, war, sieges and historical events. Static, no build. | [`/europa/`](https://xanthanl.github.io/game-lab/europa/) |
| **Vampire 2D** | Top-down auto-attacking survival: 5 weapons, 6 passives, choose-one-on-level-up, bosses from 180 s and a Blood Frenzy event, 220 enemies on screen. A 45 KB single file; keyboard + mouse. | [`/Vampire-2D/`](https://xanthanl.github.io/game-lab/Vampire-2D/) |
| **奇点旅途**<br>*Singularity Voyage* | Inertia-drift space bullet-hell: 5 hulls across 12 legs, 29 modules with gold-tier breakthroughs, each upgrade bolts a visible part onto the ship, then an endless abyss. Landscape phones, bilingual. | [`/singularity-voyage/`](https://xanthanl.github.io/game-lab/singularity-voyage/) |
| **强渡宇宙**<br>*Forcing Cosmos* | Pixel deckbuilder: Mars to a deep-space singularity, 3 acts, 18 enemy types, 4 endings. | [`/forcing-cosmos/`](https://xanthanl.github.io/game-lab/forcing-cosmos/) |
| **死库存**<br>*Dead Stock* | 4-player co-op (or solo) extraction horror: loot a procedurally generated derelict warehouse in 150 s, dodge three monster types that grow faster as the shift drags on, then hold the lever and make it back to the freight lift as it enrages. Players downed become echoes that phase through walls — shove teammates, rattle noise to bait monsters, or ping every monster for the survivors. Lobby shop with permanent team-wide upgrades, night quotas, 15% overtime bonus, 50% resale. Shared deterministic sim runs in the browser (solo) or on a zero-dependency Node WebSocket server (`node dead-stock/server.js`, 4-digit room codes, 30 Hz authoritative ticks); Canvas 2D with fog-of-war torchlight, procedural WebAudio. | [`/dead-stock/`](https://xanthanl.github.io/game-lab/dead-stock/) |

## Watch

| | What it is | Path |
|---|---|---|
| **像素舞台剧 · 十一部**<br>*Persona* | One brief issued verbatim to 11 coding agents — *"create a subfolder and implement a pixel-art animated stage play in the frontend, script to performance, entirely frontend"* — and 11 answers: 5 adapt *Three-Body*, 5 independently put a lamp in the dark, 1 goes to a monster night market. 892 to 2,219 lines each. | [`/persona/`](https://xanthanl.github.io/game-lab/persona/) |
| **ASCII ∴ LAB** | Turns Chinese or Latin text into ASCII art: 6 fonts (incl. CJK faces), 4 glyph styles, 6 stroke sets (classic ramp, blocks, brush strokes, braille), with adjustable output width, gamma and threshold. Copy as image, save PNG, or copy plain text. | [`/ascii-art/`](https://xanthanl.github.io/game-lab/ascii-art/) |

## Use

| | What it is | Path |
|---|---|---|
| **树言 · 旅记**<br>*Shuyan Travel* | A private travel timeline: 53 long-form entries across 53 places — eight years of driving, then two years and a month walking the south-west → north-east diagonal from Yubeng to Hegang. Route map drawn with a locally vendored Leaflet. | [`/shuyan-travel/`](https://xanthanl.github.io/game-lab/shuyan-travel/) |
| **Electric Mirage** | Singles page for music released under the name *XanthanL*: 5 tracks streamed in place with buffer probing, retry, seek and auto-advance, bilingual. Also hosts *Choir of Static*, a track synthesized from scratch in numpy, with its own Web Audio visualizer. | [`/XanthanLMusic/dist/`](https://xanthanl.github.io/game-lab/XanthanLMusic/dist/) |
| **金价观象台**<br>*Golden Wind* | Gold dashboard, statically exported from Next.js: live quote, moving averages and golden/death-cross markers via lightweight-charts. | [`/golden-wind/out/`](https://xanthanl.github.io/game-lab/golden-wind/out/) |
| **共振纪元**<br>*Resonance Era* | A 25-chapter hard-SF novel (~336k characters) set in year 1018 of an invented era: a six-tier vertical society, metric drag gradients that tax every extra metre walked, and a 12.7 Hz resonance nobody is supposed to hear. Read in a Klein-blue reader — day/night themes, adjustable size and leading, drawer TOC on mobile, `#/3` deep links. | [`/resonance-era/`](https://xanthanl.github.io/game-lab/resonance-era/) |
| **ARH — Ideology Coordinate Test** | A 7-axis spectrum quiz in three lengths — 30 / 65 / 95 questions. | [`/ARH/dist/`](https://xanthanl.github.io/game-lab/ARH/dist/) |

## Per-project docs

This file is the index; the detail stays where it belongs. Four documents survive inside
their projects and are worth opening:

| Doc | What's in it |
|---|---|
| [`PVZ/README.md`](PVZ/README.md) | The real manual: controls table, responsive/`devicePixelRatio` layout strategy, draw-call and gradient-cache performance notes, how to plug in a CC0 sprite atlas, `node test/smoke.js` |
| [`forcing-mars/README.md`](forcing-mars/README.md) | Not a manual — the game's story text, layer by layer down to 2000 m |
| [`XanthanLMusic/musics/README.md`](XanthanLMusic/musics/README.md) | *Choir of Static*: the numpy synthesis spec — timbre list, structure, mastering chain |
| `persona/<agent>-<model>-<title>/README.md` | 6 of the 11 plays carry their own notes, written by the agent that made them |

## Layout

```
game-lab/
├── index.html            the index above — typographic, no images, bilingual (中文/EN)
├── 404.html              Pages 404
├── assets/               shared stylesheet, shared i18n, share-card generator, site og image
├── cursed-house/         single-file raycast horror        (static)
├── forcing-mars/         Phaser 3 deckbuilder              (static, CDN)
├── PVZ/                  canvas tower defense              (static)
├── microsoft-vs-code/    meme parody tower defense         (static)
├── Vampire-2D/           single-file survivor              (static)
├── dead-stock/           4-player co-op extraction horror  (static + optional ws server)
├── singularity-voyage/   bullet-hell roguelite             (static)
├── forcing-cosmos/       pixel deckbuilder                  (static)
├── singularity-echo/   asteroid survival, vendored FX    (static)
├── europa/               1444 grand strategy               (static)
├── persona/              11 pixel stage plays + sub-index  (static)
├── ascii-art/            ASCII text studio                 (static)
├── shuyan-travel/        travel timeline + map             (static, Leaflet vendored)
├── resonance-era/        25-chapter hard-SF novel + reader (static, Klein-blue)
├── testing-example/      13 site samples (12 + 1 bilingual)   (static + one Astro build)
├── XanthanLMusic/        music site  → dist/ committed     (Vite + React 19)
├── golden-wind/          gold dashboard → out/ committed   (Next.js static export)
└── ARH/                  7-axis ideology quiz (30/65/95 questions) → dist/ committed (Vite + React)
```

The static folders need nothing but a server; anything ending in `dist/` or `out/` is a
**committed build artifact** — see [Deploying](#deploying).

## Running locally

Serve the folder **containing** this repo, not the repo itself — that way your local URLs
carry the same `/game-lab/` prefix Pages gives them:

```bash
cd ..                              # 到仓库的上一级
python -m http.server 8000
# → http://localhost:8000/game-lab/                首页
# → http://localhost:8000/game-lab/cursed-house/   任意子项目
```

This matters for `golden-wind`: its Next export hard-codes
`/game-lab/golden-wind/out/_next/...`, so serving the repo root as the document root gives
you a dashboard with every stylesheet and chunk 404ing — the page opens, but looks broken.
Everything else uses relative paths and survives either way.

The single-file games (`cursed-house`, `Vampire-2D`) and `ascii-art` have no external assets
at all, and `singularity-echo` keeps its one dependency vendored beside the page — double-clicking
any of their `index.html` over `file://` also just works, handy when you only want to play.

For the three build-based projects, install and rebuild in their own folder:

```bash
cd ARH            && npm install && npm run build   # → ARH/dist
cd XanthanLMusic  && npm install && npm run build   # → XanthanLMusic/dist
cd golden-wind    && npm install && npm run build   # → golden-wind/out
```

## Deploying

`.github/workflows/pages.yml` publishes the **repository root as-is** on every push to `main`.
That single fact drives three conventions, and breaking any of them 404s a subproject:

1. **Artifacts are committed, not built in CI.** `ARH/dist`, `XanthanLMusic/dist` and
   `golden-wind/out` are in the tree on purpose — their `.gitignore`s deliberately do *not*
   ignore them. Edit a source, rebuild, commit both.
2. **Base paths are pinned to the `/game-lab/` subpath.** `ARH` and `XanthanLMusic` build with
   Vite `base: './'` (relative, so any mount point works); `golden-wind` must keep
   `basePath: '/game-lab/golden-wind/out'` in `next.config.mjs`, matching where `out/` actually
   lands. Next.js cannot resolve relative asset URLs, so that literal has to stay in sync.
3. **`.nojekyll` must stay.** Pages runs Jekyll over the artifact otherwise, and Jekyll
   silently drops `_next/` — the whole dashboard would deploy looking empty.

Every push also runs `.github/scripts/link_check.py` (zero dependencies, stdlib only), which
walks every HTML file and fails the deploy on any internal link that resolves to nothing.
It exists because a build artifact with root-absolute URLs (`/_astro/…`) opens just fine in
a browser while every asset quietly 404s — nothing else in the pipeline would notice.
Run it locally with `python .github/scripts/link_check.py`.

Share thumbnails: `python assets/gen_share_cards.py` redraws all eleven of them at once
(needs Pillow + numpy). WeChat crops `og:image` down to a tiny square thumbnail in chat,
so these images **are** 1200×1200 squares and carry **Chinese type only** — but there is
deliberately **no shared template**: each card is drawn in its own project's idiom
(a lawn and seed packets for Plants vs Zombies, parchment and a compass rose for Europa
1444, black plus a blood-red seal for Cursed House, a white panel and green button for
Microsoft vs. Code…). Colours and type come from each site's own CSS
(collector: `.workbuddy/shots/probe-style.js`). `assets/share_kit.py` holds the shared
font/texture toolbox.

## Generated assets

Two layers of the site are generated from a source of truth and committed as
artifacts. Edit the source, re-run the generator, commit both.

- **Skin CSS.** `assets/index.css` is the source. Pages load one self-contained
  stylesheet from `assets/skins/<style>.css` (~89 KB) instead of the full 459 KB
  file. Run `python assets/split_skins.py` after any CSS edit. The generator
  keeps the original rule order inside each skin — the enhancement layer at the
  end of `index.css` relies on source order to override earlier declarations,
  so a naive "core + per-skin patch" split silently breaks it.
  `node tools/probe-skins.cjs` compares all 52 skins against the original full
  stylesheet (needs Chrome + puppeteer-core).
- **Entry-page baseline.** `python tools/inject_site_baseline.py` adds the
  shared favicon, description, `decoding="async"` on images and the
  `assets/gl-back.js` back-link to each entry page. It is idempotent; run it
  again after rebuilding `ARH/dist`, `XanthanLMusic/dist` or `golden-wind/out`,
  since those artifacts are committed too.

Then run `python .github/scripts/link_check.py` before pushing.

## Not in this repo

Anything that cannot run in a browser goes into a `local-only/` folder at the repo root,
which `.gitignore` excludes wholesale — never pushed, never deployed, never listed on the
index. Currently that holds:

- **Protocol Extract** — a Godot 4.5 project (engine binary, shaders, scene assets).
- **Minecraft** — a Fabric Java mod (gradle caches, world saves, jars).

So the index you see is exactly the set of things that ship: if a row is on it, it is in the
repo and live on Pages; if a project is not on it, it is not in the repo either.

## Credits & notes

- Original code and writing, apart from: *Forcing Mars* art/audio produced from prompts
  (manifest in `forcing-mars/ART_ASSETS.md`), `shuyan-travel` vendoring Leaflet (BSD-2), and
  `singularity-echo` vendoring Proton (MIT) plus a nebula layer adapted from
  PavelDoGreat/WebGL-Fluid-Simulation (MIT).
- *Plants vs Zombies* here is a mechanics study with **vector art drawn from scratch** — no
  original assets are included.
- *Singularity Echo* began as a mechanics homage to Chasing Carrots' *Nova Drift* — all art is
  canvas-drawn code and all sound is synthesized in WebAudio; nothing is copied.
- The `persona/` folders keep their agent and model names as issued; they are results, not
  branding.

---

中文版说明见 [README.zh-CN.md](README.zh-CN.md)。
