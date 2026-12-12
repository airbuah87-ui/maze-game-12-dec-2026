// Ember Lantern Maze — boot, game loop and screen flow.
// Logic lives in state.js/maze.js/levels.js, drawing in render.js,
// sound in audio.js, raw events in input.js. This file wires them up.

import { createRun, tryMove, stepWisps, revealAround, isExplored, scoreFor } from './state.js';
import { findPath } from './maze.js';
import { LEVELS } from './levels.js';
import { drawGame, mazeGeometry, VIEW_W, VIEW_H } from './render.js';
import { attachInput } from './input.js';
import { sfx, setMuted, isMuted } from './audio.js';

const canvas = document.getElementById('game');
canvas.width = VIEW_W;
canvas.height = VIEW_H;
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const baseSeed = Number(params.get('seed')) || 20261212;

const view = {
  run: null,
  screen: 'title', // title | playing | paused | help | ended
  t: 0,
  buttons: [],
  particles: [],
  floaters: [],
  pathDots: [],
  totalScore: 0,
  muted: false,
  geo: null,
};

let moveQueue = []; // pending click-to-move steps
let lastStepAt = 0;
let lastWispAt = 0;
let dashQueued = false;
let helpReturn = 'playing';
const STEP_MS = 118;

function newRun(levelIndex, seed = baseSeed + levelIndex * 101) {
  view.run = createRun(levelIndex, seed);
  moveQueue = [];
  view.pathDots = [];
  view.particles = [];
  view.floaters = [];
  lastStepAt = 0;
  lastWispAt = 0;
  announce(`Level ${levelIndex + 1}: ${view.run.cfg.name}. Find the brass key.`);
}

function announce(text) {
  if (status) status.textContent = text;
}

function burst(x, y, color, count = 16) {
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
    view.particles.push({
      x, y,
      vx: Math.cos(angle) * (0.6 + Math.random() * 1.4),
      vy: Math.sin(angle) * (0.6 + Math.random() * 1.4) - 0.5,
      life: 1,
      color,
    });
  }
}

function floater(x, y, text, color = '#ffd95e') {
  view.floaters.push({ x, y, text, color, life: 1.4 });
}

function applyMove(dx, dy) {
  const run = view.run;
  const event = tryMove(run, dx, dy);
  if (event === 'blocked') {
    sfx('bump');
    return event;
  }
  if (event === 'locked') {
    sfx('locked');
    return event;
  }
  sfx('step');
  if (event === 'shard') {
    sfx('shard');
    burst(run.player.x, run.player.y, run.cfg.theme.accent);
    floater(run.player.x, run.player.y, '+100');
    if (run.shardsGot === 4) {
      run.message = 'Four shards — your lantern light grows wider!';
      run.messageUntil = run.elapsedMs + 3000;
    }
  } else if (event === 'key') {
    sfx('key');
    burst(run.player.x, run.player.y, '#ffd95e', 26);
    floater(run.player.x, run.player.y, 'KEY! +150');
    announce('Brass key found. Reach the exit portal.');
  } else if (event === 'trap') {
    sfx('trap');
    burst(run.player.x, run.player.y, '#ff9a6b', 10);
    floater(run.player.x, run.player.y, '+3s', '#ff9a6b');
  } else if (event === 'won') {
    sfx('win');
    burst(run.player.x, run.player.y, '#fff3cf', 40);
    view.screen = 'ended';
    announce('You escaped the maze.');
  }
  return event;
}

function startLevel(levelIndex, keepTotal = false) {
  if (!keepTotal) view.totalScore = 0;
  newRun(levelIndex);
  view.screen = 'playing';
}

function handleButton(id) {
  sfx('click');
  const run = view.run;
  if (id === 'start') startLevel(0);
  else if (id.startsWith('level-')) startLevel(Number(id.slice(6)));
  else if (id === 'pause') {
    if (view.screen === 'playing') view.screen = 'paused';
    else if (view.screen === 'paused') view.screen = 'playing';
  } else if (id === 'resume') view.screen = 'playing';
  else if (id === 'help') { helpReturn = view.screen; view.screen = 'help'; }
  else if (id === 'close-help') view.screen = helpReturn === 'help' ? 'playing' : helpReturn;
  else if (id === 'restart' || id === 'retry' || id === 'replay') {
    newRun(run.levelIndex, run.seed);
    view.screen = 'playing';
  } else if (id === 'next') {
    view.totalScore += scoreOf(run);
    startLevel(Math.min(run.levelIndex + 1, LEVELS.length - 1), true);
  } else if (id === 'restart-game') startLevel(0);
  else if (id === 'title') { newRun(0); view.screen = 'title'; }
  else if (id === 'mute') {
    view.muted = !view.muted;
    setMuted(view.muted);
  }
}

function scoreOf(run) {
  return scoreFor(run);
}

const input = attachInput(canvas, {
  onDirection(dx, dy, shift) {
    if (view.screen !== 'playing') return;
    moveQueue = [];
    view.pathDots = [];
    if (shift) dashQueued = true;
    pendingDir = [dx, dy];
  },
  onDash() {
    if (view.screen === 'playing') dashQueued = true;
  },
  onPause() {
    if (view.screen === 'playing') view.screen = 'paused';
    else if (view.screen === 'paused') view.screen = 'playing';
  },
  onHelp() {
    if (view.screen === 'help') view.screen = helpReturn;
    else { helpReturn = view.screen; view.screen = 'help'; }
  },
  onRestart() {
    if (view.screen === 'playing' || view.screen === 'paused' || view.screen === 'ended') {
      newRun(view.run.levelIndex, view.run.seed);
      view.screen = 'playing';
    }
  },
  onMute() {
    view.muted = !isMuted();
    setMuted(view.muted);
  },
  onConfirm() {
    if (view.screen === 'title') startLevel(0);
    else if (view.screen === 'ended' && view.run.phase === 'won'
      && view.run.levelIndex < LEVELS.length - 1) handleButton('next');
    else if (view.screen === 'ended') handleButton('retry');
    else if (view.screen === 'paused') view.screen = 'playing';
  },
  onClick(x, y) {
    const hit = [...view.buttons].reverse()
      .find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
    if (hit) {
      handleButton(hit.id);
      return;
    }
    if (view.screen !== 'playing') return;
    // Click a known tile to walk there along the shortest known route.
    const geo = view.geo ?? mazeGeometry(view.run.maze);
    const cx = Math.floor((x - geo.ox) / geo.cell);
    const cy = Math.floor((y - geo.oy) / geo.cell);
    const { maze } = view.run;
    if (cx < 0 || cy < 0 || cx >= maze.cols || cy >= maze.rows) return;
    if (!isExplored(view.run, cx, cy)) {
      view.run.message = 'That tile is still in darkness — explore toward it.';
      view.run.messageUntil = view.run.elapsedMs + 2200;
      return;
    }
    const path = findPath(maze, view.run.player, { x: cx, y: cy });
    if (path && path.length > 1) {
      moveQueue = path.slice(1);
      view.pathDots = [...moveQueue];
      sfx('click');
    }
  },
});

let pendingDir = null;

function update(dtMs) {
  const run = view.run;
  // Smooth sprite positions toward their grid cells.
  const ease = Math.min(1, dtMs / 70);
  run.player.px += (run.player.x - run.player.px) * ease;
  run.player.py += (run.player.y - run.player.py) * ease;
  for (const wisp of run.wisps) {
    wisp.px += (wisp.x - wisp.px) * Math.min(1, dtMs / 220);
    wisp.py += (wisp.y - wisp.py) * Math.min(1, dtMs / 220);
  }
  for (const p of view.particles) {
    p.x += p.vx * dtMs / 1000;
    p.y += p.vy * dtMs / 1000;
    p.vy += dtMs / 1000 * 1.6;
    p.life -= dtMs / 750;
  }
  view.particles = view.particles.filter((p) => p.life > 0);
  for (const f of view.floaters) {
    f.y -= dtMs / 1000 * 0.55;
    f.life -= dtMs / 1000;
  }
  view.floaters = view.floaters.filter((f) => f.life > 0);

  if (view.screen !== 'playing' || shot) return;
  if (run.phase === 'playing') run.elapsedMs += dtMs;

  // Movement: held key / queued direction / click path, one cell per tick.
  if (run.elapsedMs - lastStepAt >= STEP_MS || run.phase === 'ready') {
    const held = input.heldDirection() ?? pendingDir;
    if (held) {
      const event = applyMove(held[0], held[1]);
      lastStepAt = run.elapsedMs;
      if (dashQueued && event !== 'blocked' && event !== 'locked'
        && run.elapsedMs >= run.dashReadyAt) {
        sfx('dash');
        applyMove(held[0], held[1]);
        run.dashReadyAt = run.elapsedMs + 1400;
      }
      dashQueued = false;
      pendingDir = null;
    } else if (moveQueue.length > 0) {
      const next = moveQueue[0];
      const dx = next.x - run.player.x;
      const dy = next.y - run.player.y;
      if (Math.abs(dx) + Math.abs(dy) !== 1) {
        moveQueue = [];
        view.pathDots = [];
      } else {
        const event = applyMove(dx, dy);
        lastStepAt = run.elapsedMs;
        if (event === 'blocked' || event === 'locked') {
          moveQueue = [];
          view.pathDots = [];
        } else {
          moveQueue.shift();
          view.pathDots = [...moveQueue];
        }
      }
    }
  }

  // Wisps hunt on their own clock, faster in deeper levels.
  const wispMs = 540 - run.levelIndex * 45;
  if (run.phase === 'playing' && run.elapsedMs - lastWispAt >= wispMs) {
    lastWispAt = run.elapsedMs;
    if (stepWisps(run) === 'hurt') {
      sfx('hurt');
      burst(run.player.x, run.player.y, '#6ebeff', 18);
      floater(run.player.x, run.player.y, '-♥ +5s', '#9fd0ff');
      if (run.phase === 'lost') {
        sfx('lose');
        view.screen = 'ended';
        announce('Your lantern went out.');
      }
    }
  }
}

// ---- Deterministic demo scenes for screenshots (?shot=play etc.) -------
// These walk real routes through the real rules, then freeze the clock,
// so every screenshot is an honest render of actual gameplay state.
function walkPath(run, path, stopBeforeEnd = 0) {
  const end = path.length - stopBeforeEnd;
  for (let i = 1; i < end; i++) {
    tryMove(run, path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
  }
  run.player.px = run.player.x;
  run.player.py = run.player.y;
}

function setupShot(name) {
  if (name === 'start') {
    newRun(0);
    const { maze } = view.run;
    revealAround(view.run, Math.floor(maze.cols / 2), Math.floor(maze.rows / 2), 99);
    view.screen = 'title';
  } else if (name === 'play') {
    newRun(0);
    const run = view.run;
    walkPath(run, findPath(run.maze, run.maze.start, run.key));
    walkPath(run, findPath(run.maze, run.key, run.maze.exit), 4);
    run.elapsedMs = 74000;
    run.phase = 'playing';
    run.message = 'Key in hand — the ember gate is open. Run!';
    run.messageUntil = run.elapsedMs + 999999;
    // Park a wisp a few tiles away so the danger reads in the shot.
    if (run.wisps[0]) {
      const near = findPath(run.maze, run.player, run.maze.start);
      const cell = near[Math.min(5, near.length - 1)];
      Object.assign(run.wisps[0], { x: cell.x, y: cell.y, px: cell.x, py: cell.y });
      revealAround(run, cell.x, cell.y, 1);
    }
    burst(run.player.x, run.player.y, run.cfg.theme.accent, 12);
    view.screen = 'playing';
  } else if (name === 'deep') {
    newRun(2);
    const run = view.run;
    const toKey = findPath(run.maze, run.maze.start, run.key);
    walkPath(run, toKey, Math.floor(toKey.length * 0.35));
    run.elapsedMs = 132000;
    run.phase = 'playing';
    run.message = 'Mosslight Deep — the key is still out there…';
    run.messageUntil = run.elapsedMs + 999999;
    view.screen = 'playing';
  } else if (name === 'end') {
    newRun(0);
    const run = view.run;
    walkPath(run, findPath(run.maze, run.maze.start, run.key));
    run.elapsedMs = 56000;
    walkPath(run, findPath(run.maze, run.key, run.maze.exit));
    run.elapsedMs = 58000;
    view.totalScore = 0;
    view.screen = 'ended';
  }
  view.t = 2600; // fixed animation phase for repeatable shots
}

if (shot) setupShot(shot);
else {
  newRun(0);
  view.screen = 'title';
}

let lastFrame = performance.now();
function frame(now) {
  const dt = Math.min(100, now - lastFrame);
  lastFrame = now;
  if (!shot) view.t += dt;
  update(dt);
  drawGame(ctx, view);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
