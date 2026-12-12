// Canvas rendering: the lantern-lit maze, fog-of-war, minimap, HUD and
// overlay screens. Everything is drawn with paths and gradients — no
// images — so the game works offline from static files.

import { DIRS } from './maze.js';
import { formatTime, scoreFor, starsFor, totalMs, isExplored } from './state.js';
import { cellHash } from './random.js';
import { LEVELS } from './levels.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;
const MAZE_BOX = { x: 24, y: 84, w: 928, h: 612 };
const SIDE_X = 972;
const SIDE_W = 284;

const FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';

export function mazeGeometry(maze) {
  const cell = Math.floor(Math.min(MAZE_BOX.w / maze.cols, MAZE_BOX.h / maze.rows));
  const w = cell * maze.cols;
  const h = cell * maze.rows;
  return {
    cell,
    ox: MAZE_BOX.x + Math.floor((MAZE_BOX.w - w) / 2),
    oy: MAZE_BOX.y + Math.floor((MAZE_BOX.h - h) / 2),
    w, h,
  };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function chip(ctx, x, y, label, value, accent) {
  ctx.font = `600 13px ${FONT}`;
  const labelW = ctx.measureText(label).width;
  ctx.font = `700 20px ${FONT}`;
  const valueW = ctx.measureText(value).width;
  const w = labelW + valueW + 34;
  roundRect(ctx, x, y, w, 40, 10);
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = `600 13px ${FONT}`;
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + 12, y + 21);
  ctx.fillStyle = accent;
  ctx.font = `700 20px ${FONT}`;
  ctx.fillText(value, x + 20 + labelW, y + 21);
  return x + w + 10;
}

function drawKeyIcon(ctx, cx, cy, s, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = s * 0.16;
  ctx.beginPath();
  ctx.arc(cx - s * 0.28, cy, s * 0.3, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.02, cy);
  ctx.lineTo(cx + s * 0.55, cy);
  ctx.moveTo(cx + s * 0.34, cy);
  ctx.lineTo(cx + s * 0.34, cy + s * 0.3);
  ctx.moveTo(cx + s * 0.55, cy);
  ctx.lineTo(cx + s * 0.55, cy + s * 0.38);
  ctx.stroke();
  ctx.restore();
}

function drawShard(ctx, cx, cy, s, t, color) {
  const bob = Math.sin(t / 420 + cx * 0.05) * s * 0.06;
  ctx.save();
  ctx.translate(cx, cy + bob);
  ctx.rotate(Math.sin(t / 700 + cy * 0.04) * 0.25);
  const grad = ctx.createLinearGradient(0, -s, 0, s);
  grad.addColorStop(0, '#fff6d8');
  grad.addColorStop(0.5, color);
  grad.addColorStop(1, '#b45f16');
  ctx.fillStyle = grad;
  ctx.shadowColor = color;
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.moveTo(0, -s);
  ctx.lineTo(s * 0.55, 0);
  ctx.lineTo(0, s);
  ctx.lineTo(-s * 0.55, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawWisp(ctx, cx, cy, s, t) {
  const flicker = 1 + Math.sin(t / 90 + cx) * 0.08;
  ctx.save();
  const grad = ctx.createRadialGradient(cx, cy, 1, cx, cy, s * flicker);
  grad.addColorStop(0, 'rgba(220,240,255,0.95)');
  grad.addColorStop(0.35, 'rgba(110,190,255,0.75)');
  grad.addColorStop(1, 'rgba(60,110,255,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, s * flicker, 0, Math.PI * 2);
  ctx.fill();
  // Eyes
  ctx.fillStyle = '#0b1c33';
  const eo = s * 0.22;
  ctx.beginPath();
  ctx.arc(cx - eo, cy - s * 0.05, s * 0.11, 0, Math.PI * 2);
  ctx.arc(cx + eo, cy - s * 0.05, s * 0.11, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawPlayer(ctx, cx, cy, s, t, facing, hurtFlash) {
  const bob = Math.sin(t / 160) * s * 0.04;
  ctx.save();
  ctx.translate(cx, cy + bob);
  // Cloak
  const cloak = ctx.createLinearGradient(0, -s, 0, s);
  cloak.addColorStop(0, hurtFlash ? '#ff9a8a' : '#ffb454');
  cloak.addColorStop(1, hurtFlash ? '#c0392b' : '#c75b16');
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.95);
  ctx.quadraticCurveTo(s * 0.78, -s * 0.2, s * 0.62, s * 0.85);
  ctx.quadraticCurveTo(0, s * 0.55, -s * 0.62, s * 0.85);
  ctx.quadraticCurveTo(-s * 0.78, -s * 0.2, 0, -s * 0.95);
  ctx.fill();
  // Hood + face
  ctx.fillStyle = '#5b3413';
  ctx.beginPath();
  ctx.arc(0, -s * 0.42, s * 0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd9ae';
  ctx.beginPath();
  ctx.arc(facing * s * 0.07, -s * 0.38, s * 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#33200f';
  ctx.beginPath();
  ctx.arc(facing * s * 0.16, -s * 0.42, s * 0.055, 0, Math.PI * 2);
  ctx.arc(facing * s * 0.34, -s * 0.42, s * 0.055, 0, Math.PI * 2);
  ctx.fill();
  // Lantern in front hand
  const lx = facing * s * 0.72;
  const ly = s * 0.28 + Math.sin(t / 210) * s * 0.05;
  ctx.strokeStyle = '#3a2a16';
  ctx.lineWidth = s * 0.09;
  ctx.beginPath();
  ctx.moveTo(facing * s * 0.4, s * 0.05);
  ctx.lineTo(lx, ly - s * 0.32);
  ctx.stroke();
  const lamp = ctx.createRadialGradient(lx, ly, 1, lx, ly, s * 0.55);
  lamp.addColorStop(0, '#fffbe8');
  lamp.addColorStop(0.4, '#ffd95e');
  lamp.addColorStop(1, 'rgba(255,160,40,0)');
  ctx.fillStyle = lamp;
  ctx.beginPath();
  ctx.arc(lx, ly, s * 0.55, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#6b4a1f';
  ctx.lineWidth = s * 0.07;
  roundRect(ctx, lx - s * 0.17, ly - s * 0.24, s * 0.34, s * 0.48, s * 0.08);
  ctx.stroke();
  ctx.restore();
}

function drawPortal(ctx, cx, cy, s, t, locked, accent) {
  ctx.save();
  ctx.translate(cx, cy);
  for (let ring = 3; ring >= 1; ring--) {
    const r = (s * ring) / 3;
    const grad = ctx.createRadialGradient(0, 0, 1, 0, 0, r);
    grad.addColorStop(0, ring === 1 ? '#ffffff' : accent);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.5 + (3 - ring) * 0.22;
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#fffbe8';
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.3, 0, Math.PI * 2);
  ctx.fill();
  // Swirling arcs
  ctx.strokeStyle = '#fff3cf';
  ctx.lineWidth = Math.max(2, s * 0.09);
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const start = t / 480 + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.62, start, start + 1.5);
    ctx.stroke();
  }
  // Stone arch
  ctx.strokeStyle = '#8a93a3';
  ctx.lineWidth = s * 0.2;
  ctx.beginPath();
  ctx.arc(0, s * 0.15, s * 0.95, Math.PI * 1.02, Math.PI * 1.98);
  ctx.stroke();
  if (locked) {
    // Ember gate bars
    ctx.strokeStyle = '#d8b25e';
    ctx.lineWidth = Math.max(2.5, s * 0.13);
    for (const fx of [-0.55, -0.18, 0.18, 0.55]) {
      ctx.beginPath();
      ctx.moveTo(fx * s, -s * 0.78);
      ctx.lineTo(fx * s, s * 0.82);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(-s * 0.75, 0);
    ctx.lineTo(s * 0.75, 0);
    ctx.stroke();
    // Padlock
    ctx.fillStyle = '#e8c268';
    roundRect(ctx, -s * 0.3, -s * 0.05, s * 0.6, s * 0.52, s * 0.1);
    ctx.fill();
    ctx.strokeStyle = '#e8c268';
    ctx.lineWidth = s * 0.13;
    ctx.beginPath();
    ctx.arc(0, -s * 0.05, s * 0.24, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = '#4a3410';
    ctx.beginPath();
    ctx.arc(0, s * 0.18, s * 0.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawMaze(ctx, view, geo) {
  const { run, t } = view;
  const { maze, cfg } = run;
  const theme = cfg.theme;
  const { cell, ox, oy } = geo;
  const px = ox + (run.player.px + 0.5) * cell;
  const py = oy + (run.player.py + 0.5) * cell;

  // Board backdrop
  roundRect(ctx, ox - 10, oy - 10, geo.w + 20, geo.h + 20, 16);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.stroke();

  // Floors
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const explored = isExplored(run, x, y);
      ctx.fillStyle = (x + y) % 2 === 0 ? theme.floorA : theme.floorB;
      ctx.globalAlpha = explored ? 1 : 0.55;
      ctx.fillRect(ox + x * cell, oy + y * cell, cell, cell);
      ctx.globalAlpha = 1;
      // Speckle stones on explored floor
      if (explored && cellHash(x, y, 7) > 0.72) {
        ctx.fillStyle = 'rgba(255,255,255,0.10)';
        const sx = ox + (x + 0.2 + cellHash(x, y, 8) * 0.6) * cell;
        const sy = oy + (y + 0.2 + cellHash(x, y, 9) * 0.6) * cell;
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(1.5, cell * 0.045), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Start marker
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.font = `700 ${Math.max(11, cell * 0.3)}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('START', ox + (maze.start.x + 0.5) * cell, oy + (maze.start.y + 0.82) * cell);
  ctx.textAlign = 'left';

  // Traps (cracked tiles)
  for (const trap of run.traps) {
    if (!isExplored(run, trap.x, trap.y)) continue;
    const cx = ox + (trap.x + 0.5) * cell;
    const cy = oy + (trap.y + 0.5) * cell;
    ctx.strokeStyle = trap.sprung ? 'rgba(255,120,90,0.8)' : 'rgba(255,180,120,0.42)';
    ctx.lineWidth = Math.max(1.5, cell * 0.045);
    ctx.beginPath();
    ctx.moveTo(cx - cell * 0.32, cy - cell * 0.1);
    ctx.lineTo(cx - cell * 0.05, cy + cell * 0.08);
    ctx.lineTo(cx + cell * 0.3, cy - cell * 0.16);
    ctx.moveTo(cx - cell * 0.05, cy + cell * 0.08);
    ctx.lineTo(cx + cell * 0.08, cy + cell * 0.34);
    ctx.stroke();
  }

  // Shards and key
  for (const shard of run.shards) {
    if (shard.taken || !isExplored(run, shard.x, shard.y)) continue;
    drawShard(ctx, ox + (shard.x + 0.5) * cell, oy + (shard.y + 0.5) * cell, cell * 0.3, t, theme.accent);
  }
  if (!run.hasKey && isExplored(run, run.key.x, run.key.y)) {
    const kx = ox + (run.key.x + 0.5) * cell;
    const ky = oy + (run.key.y + 0.5) * cell + Math.sin(t / 380) * cell * 0.05;
    const halo = ctx.createRadialGradient(kx, ky, 1, kx, ky, cell * 0.62);
    halo.addColorStop(0, 'rgba(255,220,120,0.55)');
    halo.addColorStop(1, 'rgba(255,220,120,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(kx, ky, cell * 0.62, 0, Math.PI * 2);
    ctx.fill();
    drawKeyIcon(ctx, kx, ky, cell * 0.85, '#ffd95e');
  }

  // Exit portal (always faintly beaconed, bright once seen)
  const ex = ox + (maze.exit.x + 0.5) * cell;
  const ey = oy + (maze.exit.y + 0.5) * cell;
  ctx.save();
  if (!run.seenExit) ctx.globalAlpha = 0.35;
  drawPortal(ctx, ex, ey, cell * 0.46, t, !run.hasKey, theme.accent);
  ctx.restore();
  ctx.fillStyle = run.seenExit ? '#fff3cf' : 'rgba(255,243,207,0.45)';
  ctx.font = `800 ${Math.max(11, cell * 0.32)}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('EXIT', ex, maze.exit.y === 0 ? ey + cell * 0.68 : ey - cell * 0.62);
  ctx.textAlign = 'left';

  // Walls: thick segments with a lit top edge
  ctx.lineCap = 'round';
  const wallW = Math.max(4, cell * 0.17);
  const drawWallSeg = (x1, y1, x2, y2, lit) => {
    ctx.strokeStyle = theme.wall;
    ctx.lineWidth = wallW;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.strokeStyle = lit ? theme.wallTop : 'rgba(255,255,255,0.10)';
    ctx.lineWidth = Math.max(1.5, wallW * 0.38);
    ctx.beginPath();
    ctx.moveTo(x1, y1 - wallW * 0.22);
    ctx.lineTo(x2, y2 - wallW * 0.22);
    ctx.stroke();
  };
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const bits = maze.walls[y * maze.cols + x];
      const lit = isExplored(run, x, y);
      const cx0 = ox + x * cell;
      const cy0 = oy + y * cell;
      if (bits & DIRS.N.bit) drawWallSeg(cx0, cy0, cx0 + cell, cy0, lit);
      if (bits & DIRS.W.bit) drawWallSeg(cx0, cy0, cx0, cy0 + cell, lit);
      if (x === maze.cols - 1 && (bits & DIRS.E.bit)) drawWallSeg(cx0 + cell, cy0, cx0 + cell, cy0 + cell, lit);
      if (y === maze.rows - 1 && (bits & DIRS.S.bit)) drawWallSeg(cx0, cy0 + cell, cx0 + cell, cy0 + cell, lit);
    }
  }

  // Wisps (only where the map is known, or close by)
  for (const wisp of run.wisps) {
    const near = Math.hypot(wisp.px - run.player.px, wisp.py - run.player.py) <= 4.2;
    if (!near && !isExplored(run, wisp.x, wisp.y)) continue;
    drawWisp(ctx, ox + (wisp.px + 0.5) * cell, oy + (wisp.py + 0.5) * cell, cell * 0.42, t);
  }

  // Fog-of-war: unexplored cells sink into darkness (walls stay as faint
  // silhouettes), explored-but-far cells dim, the lantern pool stays clear.
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const d = Math.hypot(x - run.player.px, y - run.player.py);
      let alpha;
      if (!isExplored(run, x, y)) alpha = 0.64;
      else if (d <= 2.6) alpha = 0;
      else if (d <= 4.2) alpha = 0.12 + (d - 2.6) * 0.11;
      else alpha = 0.3;
      if (x === maze.exit.x && y === maze.exit.y) alpha = Math.min(alpha, 0.35);
      if (alpha > 0.01) {
        ctx.fillStyle = `rgba(3,6,10,${alpha.toFixed(2)})`;
        ctx.fillRect(ox + x * cell - 1, oy + y * cell - 1, cell + 2, cell + 2);
      }
    }
  }

  // Lantern glow
  const glowR = cell * (run.shardsGot >= 4 ? 4.4 : 3.7);
  const glow = ctx.createRadialGradient(px, py, cell * 0.3, px, py, glowR);
  glow.addColorStop(0, 'rgba(255,205,120,0.30)');
  glow.addColorStop(0.6, 'rgba(255,170,80,0.12)');
  glow.addColorStop(1, 'rgba(255,160,60,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(px, py, glowR, 0, Math.PI * 2);
  ctx.fill();

  // Click-to-move path dots
  if (view.pathDots?.length) {
    ctx.fillStyle = 'rgba(255,240,200,0.85)';
    for (const p of view.pathDots) {
      ctx.beginPath();
      ctx.arc(ox + (p.x + 0.5) * cell, oy + (p.y + 0.5) * cell, Math.max(2, cell * 0.07), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const hurtFlash = run.elapsedMs < run.invulnerableUntil && Math.floor(t / 120) % 2 === 0;
  drawPlayer(ctx, px, py, cell * 0.46, t, run.player.facing, hurtFlash);

  // Particles and floating labels
  for (const p of view.particles) {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(ox + (p.x + 0.5) * cell, oy + (p.y + 0.5) * cell, Math.max(1.5, cell * 0.06 * p.life), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.font = `800 ${Math.max(14, cell * 0.42)}px ${FONT}`;
  ctx.textAlign = 'center';
  for (const f of view.floaters) {
    ctx.globalAlpha = Math.max(0, Math.min(1, f.life));
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, ox + (f.x + 0.5) * cell, oy + (f.y + 0.1) * cell);
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';
}

function drawMinimap(ctx, view) {
  const { run } = view;
  const { maze, cfg } = run;
  const x0 = SIDE_X;
  const y0 = 118;
  const cell = Math.min(SIDE_W / maze.cols, 210 / maze.rows);
  const w = cell * maze.cols;
  const h = cell * maze.rows;
  const ox = x0 + (SIDE_W - w) / 2;

  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = `700 15px ${FONT}`;
  ctx.textBaseline = 'middle';
  ctx.fillText('MAP — fills as you explore', x0, 100);

  roundRect(ctx, ox - 6, y0 - 6, w + 12, h + 12, 10);
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.stroke();

  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (!isExplored(run, x, y)) {
        ctx.fillStyle = 'rgba(0,0,0,0.4)';
        ctx.fillRect(ox + x * cell, y0 + y * cell, cell, cell);
        continue;
      }
      ctx.fillStyle = cfg.theme.wallTop;
      ctx.globalAlpha = 0.78;
      ctx.fillRect(ox + x * cell, y0 + y * cell, cell, cell);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.lineWidth = Math.max(1, cell * 0.18);
      const bits = maze.walls[y * maze.cols + x];
      ctx.beginPath();
      if (bits & DIRS.N.bit) { ctx.moveTo(ox + x * cell, y0 + y * cell); ctx.lineTo(ox + (x + 1) * cell, y0 + y * cell); }
      if (bits & DIRS.W.bit) { ctx.moveTo(ox + x * cell, y0 + y * cell); ctx.lineTo(ox + x * cell, y0 + (y + 1) * cell); }
      if (bits & DIRS.E.bit) { ctx.moveTo(ox + (x + 1) * cell, y0 + y * cell); ctx.lineTo(ox + (x + 1) * cell, y0 + (y + 1) * cell); }
      if (bits & DIRS.S.bit) { ctx.moveTo(ox + x * cell, y0 + (y + 1) * cell); ctx.lineTo(ox + (x + 1) * cell, y0 + (y + 1) * cell); }
      ctx.stroke();
    }
  }

  const dot = (cx, cy, r, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(ox + (cx + 0.5) * cell, y0 + (cy + 0.5) * cell, r, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const shard of run.shards) {
    if (!shard.taken && isExplored(run, shard.x, shard.y)) dot(shard.x, shard.y, Math.max(2, cell * 0.22), cfg.theme.accent);
  }
  if (!run.hasKey && run.seenKey) dot(run.key.x, run.key.y, Math.max(2.5, cell * 0.3), '#ffd95e');
  if (run.seenExit) {
    dot(maze.exit.x, maze.exit.y, Math.max(3.5, cell * 0.42), '#ffffff');
    dot(maze.exit.x, maze.exit.y, Math.max(2.2, cell * 0.28), cfg.theme.accent);
  }
  dot(run.player.x, run.player.y, Math.max(3, cell * 0.36), '#ffcf8a');
  ctx.strokeStyle = '#7a4416';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(ox + (run.player.x + 0.5) * cell, y0 + (run.player.y + 0.5) * cell, Math.max(3, cell * 0.36), 0, Math.PI * 2);
  ctx.stroke();
  return y0 + h + 22;
}

function button(ctx, view, id, x, y, w, h, label, primary = false) {
  roundRect(ctx, x, y, w, h, 11);
  ctx.fillStyle = primary ? view.run.cfg.theme.accent : 'rgba(255,255,255,0.09)';
  ctx.fill();
  ctx.strokeStyle = primary ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.2)';
  ctx.stroke();
  ctx.fillStyle = primary ? '#241505' : '#f3ede0';
  ctx.font = `800 16px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2 + 1);
  ctx.textAlign = 'left';
  view.buttons.push({ id, x, y, w, h });
}

function drawSidebar(ctx, view) {
  const { run } = view;
  let y = drawMinimap(ctx, view);

  // Objective
  roundRect(ctx, SIDE_X, y, SIDE_W, 64, 12);
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.stroke();
  ctx.fillStyle = run.cfg.theme.accent;
  ctx.font = `800 14px ${FONT}`;
  ctx.fillText(run.hasKey ? 'OBJECTIVE: REACH THE EXIT' : 'OBJECTIVE: FIND THE BRASS KEY', SIDE_X + 14, y + 20);
  ctx.fillStyle = 'rgba(255,255,255,0.78)';
  ctx.font = `500 14px ${FONT}`;
  ctx.fillText(run.hasKey
    ? 'Gate open — run for the portal!'
    : 'Gate locked. Explore the dark.', SIDE_X + 14, y + 44);
  y += 78;

  // Legend
  ctx.font = `600 14.5px ${FONT}`;
  const legend = [
    ['#ffd95e', 'Brass key — opens the gate'],
    [run.cfg.theme.accent, 'Ember shard — +100, brighter light'],
    ['#6ebeff', 'Wisp — touch costs a heart +5s'],
    ['#ffb478', 'Cracked tile — +3s if stepped on'],
  ];
  for (const [color, text] of legend) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(SIDE_X + 8, y + 8, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.fillText(text, SIDE_X + 24, y + 9);
    y += 26;
  }
  y += 8;

  const bw = (SIDE_W - 10) / 2;
  button(ctx, view, 'pause', SIDE_X, y, bw, 42, view.screen === 'paused' ? '▶ Resume' : '❚❚ Pause');
  button(ctx, view, 'help', SIDE_X + bw + 10, y, bw, 42, '? Help');
  y += 52;
  button(ctx, view, 'restart', SIDE_X, y, bw, 42, '↻ Restart');
  button(ctx, view, 'mute', SIDE_X + bw + 10, y, bw, 42, view.muted ? '♪ Sound: off' : '♪ Sound: on');
  y += 58;
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = `500 13.5px ${FONT}`;
  ctx.fillText('WASD / arrows move · Shift or Space dash', SIDE_X, y);
  ctx.fillText('Click a known tile to walk there · R restart', SIDE_X, y + 20);
}

function drawTopBar(ctx, view) {
  const { run } = view;
  const theme = run.cfg.theme;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff6e0';
  ctx.font = `900 26px ${FONT}`;
  ctx.fillText('Ember Lantern Maze', 24, 30);
  ctx.fillStyle = theme.accent;
  ctx.font = `700 16px ${FONT}`;
  ctx.fillText(`Level ${run.levelIndex + 1} of 5 — ${run.cfg.name}`, 24, 58);

  let x = 400;
  x = chip(ctx, x, 14, 'TIME', formatTime(totalMs(run)), '#ffffff');
  x = chip(ctx, x, 14, 'STEPS', String(run.steps), '#ffffff');
  x = chip(ctx, x, 14, 'SHARDS', `${run.shardsGot}/${run.shards.length}`, theme.accent);
  x = chip(ctx, x, 14, 'KEY', run.hasKey ? 'YES' : '—', run.hasKey ? '#ffd95e' : 'rgba(255,255,255,0.5)');
  x = chip(ctx, x, 14, 'SCORE', String(view.totalScore + scoreFor(run)), '#ffffff');

  // Hearts
  ctx.font = `700 22px ${FONT}`;
  let hx = 1170;
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i < run.hearts ? '#ff6b5e' : 'rgba(255,255,255,0.18)';
    ctx.fillText('♥', hx + i * 28, 35);
  }
}

function panel(ctx, w, h) {
  const x = (VIEW_W - w) / 2;
  const y = (VIEW_H - h) / 2;
  ctx.fillStyle = 'rgba(4,8,12,0.62)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  roundRect(ctx, x, y, w, h, 22);
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, '#1d2b33');
  grad.addColorStop(1, '#101a20');
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,200,120,0.45)';
  ctx.lineWidth = 2;
  ctx.stroke();
  return { x, y, w, h };
}

function drawTitle(ctx, view) {
  const p = panel(ctx, 760, 520);
  const cx = VIEW_W / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  drawPlayer(ctx, cx, p.y + 86, 44, view.t, 1, false);
  ctx.fillStyle = '#fff3cf';
  ctx.font = `900 54px ${FONT}`;
  ctx.fillText('Ember Lantern Maze', cx, p.y + 168);
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.font = `500 19px ${FONT}`;
  ctx.fillText('Carry your lantern through five dark labyrinths.', cx, p.y + 212);
  ctx.fillText('Find the brass key, dodge the wisps, escape through the ember gate.', cx, p.y + 240);
  ctx.font = `600 16.5px ${FONT}`;
  ctx.fillStyle = 'rgba(255,255,255,0.68)';
  ctx.fillText('WASD / arrow keys move · Shift or Space dash · click a known tile to walk', cx, p.y + 282);
  ctx.fillText('Your map fills in as you explore. Shards brighten your light.', cx, p.y + 308);
  button(ctx, view, 'start', cx - 150, p.y + 336, 300, 56, '▶  Start Level 1', true);
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = `600 14px ${FONT}`;
  ctx.fillText('or jump to a depth:', cx, p.y + 420);
  const bw = 118;
  const gap = 12;
  const totalW = LEVELS.length * bw + (LEVELS.length - 1) * gap;
  LEVELS.forEach((level, i) => {
    button(ctx, view, `level-${i}`, cx - totalW / 2 + i * (bw + gap), p.y + 440, bw, 44, `${i + 1}. ${['First', 'Violet', 'Mosslight', 'Crimson', 'Gilded'][i]}`);
  });
  ctx.textAlign = 'left';
}

function drawHelp(ctx, view) {
  const p = panel(ctx, 680, 500);
  const cx = VIEW_W / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff3cf';
  ctx.font = `900 40px ${FONT}`;
  ctx.fillText('How to play', cx, p.y + 56);
  ctx.textAlign = 'left';
  ctx.font = `500 18px ${FONT}`;
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  const lines = [
    '•  Move with WASD or the arrow keys. Hold to keep walking.',
    '•  Click any tile you have already explored to walk there.',
    '•  Shift / Space dashes two tiles (short cooldown).',
    '•  The exit portal is locked by an ember gate — get the key.',
    '•  Ember shards score 100; four of them widen your light.',
    '•  Blue wisps hunt nearby lanterns: a touch costs ♥ and +5s.',
    '•  Cracked tiles add +3s. Lose all hearts and the run ends.',
    '•  Stars reward a fast escape in few steps. P pause · R restart.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, p.x + 56, p.y + 118 + i * 36));
  ctx.textAlign = 'center';
  button(ctx, view, 'close-help', cx - 130, p.y + 424, 260, 52, 'Back to the maze', true);
  ctx.textAlign = 'left';
}

function drawEnd(ctx, view) {
  const { run } = view;
  const won = run.phase === 'won';
  const p = panel(ctx, 640, 470);
  const cx = VIEW_W / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = won ? '#fff3cf' : '#ffb4a3';
  ctx.font = `900 46px ${FONT}`;
  ctx.fillText(won ? 'You escaped the dark!' : 'Your lantern went out', cx, p.y + 64);
  if (won) {
    const stars = starsFor(run);
    ctx.font = `900 58px ${FONT}`;
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < stars ? '#ffd95e' : 'rgba(255,255,255,0.16)';
      ctx.fillText('★', cx + (i - 1) * 74, p.y + 138);
    }
  }
  ctx.font = `600 20px ${FONT}`;
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  const rows = [
    `Level ${run.levelIndex + 1} — ${run.cfg.name}`,
    `Time ${formatTime(totalMs(run))}   ·   Steps ${run.steps} (par ${run.parSteps})`,
    `Shards ${run.shardsGot}/${run.shards.length}   ·   Hearts left ${run.hearts}`,
    `Level score ${scoreFor(run)}   ·   Total ${view.totalScore + scoreFor(run)}`,
  ];
  rows.forEach((row, i) => ctx.fillText(row, cx, p.y + 206 + i * 36));
  if (won && run.levelIndex < LEVELS.length - 1) {
    button(ctx, view, 'next', cx - 260, p.y + 368, 250, 54, `▶ Next: ${LEVELS[run.levelIndex + 1].name}`, true);
    button(ctx, view, 'replay', cx + 10, p.y + 368, 250, 54, '↻ Replay level');
  } else if (won) {
    ctx.fillStyle = '#ffd95e';
    ctx.font = `800 22px ${FONT}`;
    ctx.fillText('All five depths cleared — lantern master!', cx, p.y + 356);
    button(ctx, view, 'restart-game', cx - 150, p.y + 386, 300, 54, '↻ Play again', true);
  } else {
    button(ctx, view, 'retry', cx - 260, p.y + 368, 250, 54, '↻ Try again', true);
    button(ctx, view, 'title', cx + 10, p.y + 368, 250, 54, 'Title screen');
  }
  ctx.textAlign = 'left';
}

function drawPaused(ctx, view) {
  const p = panel(ctx, 440, 300);
  const cx = VIEW_W / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff3cf';
  ctx.font = `900 42px ${FONT}`;
  ctx.fillText('Paused', cx, p.y + 70);
  button(ctx, view, 'resume', cx - 140, p.y + 118, 280, 52, '▶ Resume', true);
  button(ctx, view, 'restart', cx - 140, p.y + 184, 280, 52, '↻ Restart level');
  ctx.textAlign = 'left';
}

/** Draw one full frame. view.buttons is refilled with clickable rects. */
export function drawGame(ctx, view) {
  const { run } = view;
  view.buttons.length = 0;
  const bg = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  bg.addColorStop(0, run.cfg.theme.bg);
  bg.addColorStop(1, '#05090c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Ember motes in the background
  for (let i = 0; i < 46; i++) {
    const mx = (cellHash(i, 3, 21) * VIEW_W + Math.sin(view.t / 1600 + i) * 14) % VIEW_W;
    const my = (cellHash(i, 5, 22) * VIEW_H + view.t / 90 * (0.4 + cellHash(i, 6, 23))) % VIEW_H;
    ctx.globalAlpha = 0.12 + cellHash(i, 7, 24) * 0.25;
    ctx.fillStyle = run.cfg.theme.accent;
    ctx.beginPath();
    ctx.arc(mx, VIEW_H - my, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  drawTopBar(ctx, view);
  const geo = mazeGeometry(run.maze);
  view.geo = geo;
  drawMaze(ctx, view, geo);
  drawSidebar(ctx, view);

  // Toast message over the maze
  if (run.message && run.elapsedMs < run.messageUntil && view.screen === 'playing') {
    ctx.font = `700 19px ${FONT}`;
    const w = ctx.measureText(run.message).width + 44;
    const x = geo.ox + (geo.w - w) / 2;
    const y = geo.oy + geo.h - 58;
    roundRect(ctx, x, y, w, 44, 12);
    ctx.fillStyle = 'rgba(10,16,20,0.88)';
    ctx.fill();
    ctx.strokeStyle = run.cfg.theme.accent;
    ctx.stroke();
    ctx.fillStyle = '#fff3cf';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(run.message, x + w / 2, y + 23);
    ctx.textAlign = 'left';
  }

  if (view.screen === 'title') drawTitle(ctx, view);
  else if (view.screen === 'help') drawHelp(ctx, view);
  else if (view.screen === 'paused') drawPaused(ctx, view);
  else if (view.screen === 'ended') drawEnd(ctx, view);
}
