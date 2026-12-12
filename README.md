# Ember Lantern Maze

Carry a lantern through five dark labyrinths. Find the brass key, gather
ember shards, dodge the hunting wisps, and escape through the ember gate —
while your map fills in tile by tile as you explore.

A complete offline browser game: plain HTML, CSS and ES modules on a
canvas, synthesised WebAudio sound, no libraries, no network requests,
no image or audio files.

## How to play

- **Move:** WASD or arrow keys (hold to keep walking)
- **Dash:** Shift or Space — two tiles, short cooldown
- **Mouse:** click any tile you have already explored to walk there;
  all buttons are clickable
- **Pause:** P or Esc · **Help:** H · **Restart:** R · **Mute:** M

The exit portal is locked by an ember gate: you need the brass key first.
Ember shards score 100 each, and collecting four widens your lantern
light. Blue wisps hunt a nearby lantern — a touch costs one heart and
adds 5 seconds. Cracked tiles add 3 seconds. Lose all three hearts and
the run ends. Finishing a level earns 1–3 stars based on time and steps
against the par route, and the five depths grow larger, darker and more
crowded as you descend (First Embers → Violet Hollow → Mosslight Deep →
Crimson Dusk → The Gilded Dark). Every maze is generated from a seed, so
a level is always solvable and the key is always reachable without
entering the locked exit — both properties are covered by tests.

## Run locally

```sh
node serve.ts        # then open http://localhost:8080
```

Or open `game/index.html` in a desktop browser. Add `?seed=12345` for a
different set of mazes, or `?shot=play|start|deep|end` for the frozen
demo scenes used for the screenshots in `screenshots/`.

## Tests and hand-in check

```sh
node --test tests/maze.test.mjs   # solvability, walls, key reachability,
                                  # fog, movement, scoring, stars
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` (Node 22+, standard library only) copies `game/` and
`screenshots/` to the output directory and writes `dossier.json` via the
vendored `vendor/makefun-game.ts`.

## Layout

| File | Job |
| --- | --- |
| `game/index.html`, `game/styles.css` | Page shell, scaling stage |
| `game/src/maze.js` | Seeded maze generation, BFS paths |
| `game/src/levels.js` | Five depths, key/shard/trap/wisp placement |
| `game/src/state.js` | Rules: movement, fog, gate, wisps, score, stars |
| `game/src/render.js` | Canvas art: maze, fog-of-war, minimap, HUD, screens |
| `game/src/input.js` | Keyboard and mouse intents |
| `game/src/audio.js` | Synthesised WebAudio effects |
| `game/src/random.js` | Deterministic seeded PRNG |
| `game/src/main.js` | Boot, loop, screen flow, demo scenes |
| `tests/maze.test.mjs` | Acceptance tests for the pure logic |
| `main.ts`, `serve.ts` | Hand-in program, local static server |

## Acceptance map

- Maze clearly visible with a marked, gated exit — `render.js`, cover shot
- Map that fills as you explore (fog-of-war + minimap) — `state.js`, `render.js`
- Timed, step-counted, scored runs with stars — `state.js`, HUD in `render.js`
- Keyboard + mouse, pause/help/restart, win and lose screens — `input.js`, `main.js`
- Offline static files, no network — `game/` has no external references
- Always winnable, no key/gate soft-lock — proven in `tests/maze.test.mjs`

MIT licensed. Built for the make.fun "Make the best maze game" bounty.
