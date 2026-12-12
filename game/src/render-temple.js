// render-temple.js — drawing the sunken temple at dusk.
// Wet sandstone halls, deep teal floodwater, amber beacon light, and a
// white-gold gate: every system (maze, tide, atlas, timer, score) is drawn
// big enough to read in a thumbnail, because the map is the game.

import { drawAtlas, chartedPercent } from "./minimap.js";
import { isFlooded, isDeep, tideLabel, floodedCellCount } from "./flood.js";
import { litBeaconCount, sightRadius } from "./beacons.js";
import { liveScore, formatTime } from "./scoring.js";

export const VIEW = { width: 1280, height: 800 };
export const MAZE_RECT = { x: 28, y: 96, w: 872, h: 640 };
export const PANEL_RECT = { x: 924, y: 96, w: 328, h: 640 };
export const ATLAS_RECT = { x: 944, y: 168, w: 288, h: 216 };

export function mazeGeometry(chamber) {
  const cell = Math.min(MAZE_RECT.w / chamber.width, MAZE_RECT.h / chamber.height);
  const w = cell * chamber.width;
  const h = cell * chamber.height;
  return {
    cell,
    x: MAZE_RECT.x + (MAZE_RECT.w - w) / 2,
    y: MAZE_RECT.y + (MAZE_RECT.h - h) / 2,
    w,
    h,
  };
}

export function cellAtPixel(chamber, px, py) {
  const geo = mazeGeometry(chamber);
  const cx = Math.floor((px - geo.x) / geo.cell);
  const cy = Math.floor((py - geo.y) / geo.cell);
  if (cx < 0 || cy < 0 || cx >= chamber.width || cy >= chamber.height) return null;
  return { x: cx, y: cy };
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

function drawBackdrop(ctx, state) {
  const pal = paletteFor(state);
  const gradient = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  gradient.addColorStop(0, pal.backdrop[0]);
  gradient.addColorStop(0.45, pal.backdrop[1]);
  gradient.addColorStop(1, pal.backdrop[2]);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  // Dusk band and a low sun behind the temple silhouette.
  const dusk = ctx.createLinearGradient(0, 0, 0, 92);
  dusk.addColorStop(0, "#3d2c3a");
  dusk.addColorStop(0.7, "#7a4a3a");
  dusk.addColorStop(1, "rgba(122,74,58,0)");
  ctx.fillStyle = dusk;
  ctx.fillRect(0, 0, VIEW.width, 92);
}

function drawHeader(ctx, state) {
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#f7e3b0";
  ctx.font = "700 34px Georgia, 'Times New Roman', serif";
  ctx.textAlign = "left";
  ctx.fillText("THE DROWNING ATLAS", 28, 36);
  ctx.font = "600 15px system-ui, sans-serif";
  ctx.fillStyle = "#cfe3e2";
  ctx.fillText("Light the beacons. Ink the map. Outrun the flood.", 30, 68);
  const chips = [
    ["CHAMBER", `${state.chamberIndex + 1} / 3 · ${state.chamber.name}`],
    ["TIME", formatTime(state.time)],
    ["STEPS", String(state.steps)],
    ["SCORE", String(liveScore(state.ledger))],
  ];
  let chipX = 452;
  for (const [label, value] of chips) {
    const w = label === "CHAMBER" ? 272 : 112;
    roundRect(ctx, chipX, 16, w, 52, 10);
    ctx.fillStyle = "rgba(8,30,38,0.82)";
    ctx.fill();
    ctx.strokeStyle = "rgba(247,227,176,0.45)";
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = "#9fc4c2";
    ctx.font = "700 11px system-ui, sans-serif";
    ctx.fillText(label, chipX + 12, 30);
    ctx.fillStyle = "#ffffff";
    ctx.font = label === "CHAMBER" ? "800 18px system-ui, sans-serif" : "800 21px system-ui, sans-serif";
    ctx.fillText(value, chipX + 12, 52);
    chipX += w + 10;
  }
}

const GLYPHS = ["𓂀", "𓆣", "𓇋", "𓏏", "𓊵"];

// One palette per chamber so a screenshot says where you are at a glance:
// mossy pale-green reeds, gold/bronze gallery, deep-blue gate hall.
// Floodwater stays the same saturated teal in all three for contrast.
const PALETTES = [
  {
    floor: [190, 210, 150], floorShade: "rgba(52,74,34,0.20)", glyph: "rgba(46,74,36,0.38)",
    wallShadow: "#26331a", wall: "#5a6b3f", wallHi: "#a8bc78", frame: "#1e2b16",
    backdrop: ["#1d3326", "#14261e", "#0b1a14"],
  },
  {
    floor: [196, 158, 102], floorShade: "rgba(90,62,32,0.18)", glyph: "rgba(101,70,36,0.35)",
    wallShadow: "#3d2b1a", wall: "#6e5133", wallHi: "#a37c4c", frame: "#241a10",
    backdrop: ["#17303a", "#10262e", "#0a1c24"],
  },
  {
    floor: [66, 92, 134], floorShade: "rgba(10,24,48,0.28)", glyph: "rgba(190,216,246,0.34)",
    wallShadow: "#101f33", wall: "#2e4a6b", wallHi: "#6d97bd", frame: "#0d1a2a",
    backdrop: ["#14263e", "#0e1e33", "#081426"],
  },
];

function paletteFor(state) {
  return PALETTES[Math.min(PALETTES.length - 1, Math.max(0, state.chamberIndex || 0))];
}

// Is this cell inked into the atlas yet? The atlas module owns the ink
// store; accept its common shapes (Set/Map of "x,y", flat or nested
// arrays, cell objects) so the board can mirror the minimap's charting.
function cellCharted(state, x, y) {
  const atlas = state.atlas;
  if (!atlas) return true;
  const { width, height } = state.chamber;
  const key = `${x},${y}`;
  const truthy = (v) => {
    if (v === true || v === 1) return true;
    if (v && typeof v === "object") {
      if ("inked" in v) return !!v.inked;
      if ("charted" in v) return !!v.charted;
      if ("known" in v) return !!v.known;
      if ("revealed" in v) return !!v.revealed;
      return true;
    }
    return !!v;
  };
  const probe = (store) => {
    if (!store) return undefined;
    if (store instanceof Set) return store.has(key) || store.has(y * width + x);
    if (store instanceof Map) return truthy(store.get(key) ?? store.get(y * width + x));
    if (Array.isArray(store)) {
      if (Array.isArray(store[y])) return truthy(store[y][x]);
      if (Array.isArray(store[x])) return truthy(store[x][y]);
      if (store.length >= width * height) return truthy(store[y * width + x]);
      return store.some((c) => c && typeof c === "object" && c.x === x && c.y === y && truthy(c));
    }
    if (typeof store === "object") {
      if (key in store) return truthy(store[key]);
      const flat = y * width + x;
      if (flat in store) return truthy(store[flat]);
    }
    return undefined;
  };
  for (const name of ["inked", "charted", "known", "revealed", "explored", "visited", "ink", "cells", "grid", "map", "data"]) {
    const result = probe(atlas[name]);
    if (result !== undefined) return result;
  }
  const direct = probe(atlas);
  if (direct !== undefined) return direct;
  // Fallback: the cartographer's own sight and lit beacons are charted.
  if (Math.abs(x - state.player.cx) + Math.abs(y - state.player.cy) <= 2) return true;
  return state.chamber.beacons.some((b) => b.lit && Math.abs(x - b.x) + Math.abs(y - b.y) <= 4);
}

function drawFloorAndWater(ctx, state, geo, t) {
  const { chamber, flood } = state;
  const pal = paletteFor(state);
  for (const cell of chamber.cells) {
    const px = geo.x + cell.x * geo.cell;
    const py = geo.y + cell.y * geo.cell;
    const warm = 0.9 + cell.tone * 0.18;
    const r = Math.round(pal.floor[0] * warm);
    const g = Math.round(pal.floor[1] * warm);
    const b = Math.round(pal.floor[2] * warm);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(px, py, geo.cell + 0.5, geo.cell + 0.5);
    ctx.fillStyle = pal.floorShade;
    ctx.fillRect(px, py + geo.cell - 3, geo.cell, 3);
    if (cell.glyph === 0 && geo.cell > 24) {
      ctx.fillStyle = pal.glyph;
      ctx.font = `${Math.round(geo.cell * 0.42)}px Georgia, serif`;
      ctx.textAlign = "center";
      ctx.fillText(GLYPHS[(cell.x + cell.y) % GLYPHS.length], px + geo.cell / 2, py + geo.cell / 2 + 1);
    }
    if (isFlooded(cell, flood.tide)) {
      const deep = isDeep(cell, flood.tide);
      ctx.fillStyle = deep ? "rgba(10,92,116,0.86)" : "rgba(22,138,158,0.58)";
      ctx.fillRect(px, py, geo.cell + 0.5, geo.cell + 0.5);
      ctx.strokeStyle = "rgba(220,250,252,0.55)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      const waveY = py + geo.cell * (0.38 + 0.14 * Math.sin(t * 2.2 + cell.x * 1.3 + cell.y));
      ctx.moveTo(px + 3, waveY);
      ctx.quadraticCurveTo(px + geo.cell / 2, waveY - 4, px + geo.cell - 3, waveY);
      ctx.stroke();
      if (deep) {
        ctx.fillStyle = "rgba(4,44,60,0.5)";
        ctx.fillRect(px, py + geo.cell * 0.62, geo.cell, geo.cell * 0.38);
      }
    }
  }
}

function drawWalls(ctx, state, geo) {
  const { chamber } = state;
  const pal = paletteFor(state);
  const thickness = Math.max(5, geo.cell * 0.22);
  ctx.lineCap = "square";
  for (const cell of chamber.cells) {
    const px = geo.x + cell.x * geo.cell;
    const py = geo.y + cell.y * geo.cell;
    const segments = [];
    if (cell.walls[0]) segments.push([px, py, px + geo.cell, py]);
    if (cell.walls[1]) segments.push([px + geo.cell, py, px + geo.cell, py + geo.cell]);
    if (cell.walls[2]) segments.push([px, py + geo.cell, px + geo.cell, py + geo.cell]);
    if (cell.walls[3]) segments.push([px, py, px, py + geo.cell]);
    for (const [x1, y1, x2, y2] of segments) {
      ctx.strokeStyle = pal.wallShadow;
      ctx.lineWidth = thickness + 3;
      ctx.beginPath();
      ctx.moveTo(x1, y1 + 2);
      ctx.lineTo(x2, y2 + 2);
      ctx.stroke();
      ctx.strokeStyle = pal.wall;
      ctx.lineWidth = thickness;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.strokeStyle = pal.wallHi;
      ctx.lineWidth = Math.max(2, thickness * 0.34);
      ctx.beginPath();
      ctx.moveTo(x1, y1 - thickness * 0.22);
      ctx.lineTo(x2, y2 - thickness * 0.22);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = pal.wallShadow;
  ctx.lineWidth = 6;
  ctx.strokeRect(geo.x - 3, geo.y - 3, geo.w + 6, geo.h + 6);
}

// The atlas made visible on the board itself: charted halls stay bright
// and warm, uncharted halls sink into dark shadow with their walls only
// faintly readable — so inking the map is something you see happen.
function drawChartingShade(ctx, state, geo) {
  const { chamber } = state;
  for (const cell of chamber.cells) {
    const px = geo.x + cell.x * geo.cell;
    const py = geo.y + cell.y * geo.cell;
    if (cellCharted(state, cell.x, cell.y)) {
      ctx.fillStyle = "rgba(255,216,150,0.16)";
      ctx.fillRect(px, py, geo.cell + 0.5, geo.cell + 0.5);
      ctx.strokeStyle = "rgba(255,236,190,0.20)";
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 0.5, py + 0.5, geo.cell - 1, geo.cell - 1);
    } else {
      ctx.fillStyle = "rgba(3,16,24,0.55)";
      ctx.fillRect(px, py, geo.cell + 0.5, geo.cell + 0.5);
    }
  }
}

function drawGlow(ctx, px, py, radius, color) {
  const gradient = ctx.createRadialGradient(px, py, 2, px, py, radius);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(px, py, radius, 0, Math.PI * 2);
  ctx.fill();
}

function drawBeacons(ctx, state, geo, t) {
  for (const beacon of state.chamber.beacons) {
    const px = geo.x + (beacon.x + 0.5) * geo.cell;
    const py = geo.y + (beacon.y + 0.5) * geo.cell;
    const s = geo.cell;
    // A lit beacon throws a big warm pool of light over the dark halls;
    // an unlit one still glimmers so its goal reads in a thumbnail.
    if (beacon.lit) drawGlow(ctx, px, py - s * 0.25, s * 3.8, "rgba(245,166,35,0.50)");
    else drawGlow(ctx, px, py - s * 0.2, s * 1.15, "rgba(190,225,230,0.20)");
    // Stone pillar with a carved bowl, drawn well past one cell wide.
    ctx.fillStyle = "#54402a";
    ctx.fillRect(px - s * 0.27, py - s * 0.02, s * 0.54, s * 0.58);
    ctx.strokeStyle = "#1d1409";
    ctx.lineWidth = 2.4;
    ctx.strokeRect(px - s * 0.27, py - s * 0.02, s * 0.54, s * 0.58);
    ctx.fillStyle = "#8a683e";
    ctx.fillRect(px - s * 0.45, py - s * 0.22, s * 0.9, s * 0.22);
    ctx.strokeRect(px - s * 0.45, py - s * 0.22, s * 0.9, s * 0.22);
    // Flame: amber and tall when lit, a pale ember when waiting.
    const flicker = 1 + 0.14 * Math.sin(t * 9 + beacon.x * 2.1 + beacon.y);
    const flameH = (beacon.lit ? s * 1.02 : s * 0.42) * flicker;
    ctx.beginPath();
    ctx.moveTo(px, py - s * 0.2 - flameH);
    ctx.quadraticCurveTo(px + s * 0.3, py - s * 0.3, px + s * 0.15, py - s * 0.16);
    ctx.quadraticCurveTo(px, py - s * 0.02, px - s * 0.15, py - s * 0.16);
    ctx.quadraticCurveTo(px - s * 0.3, py - s * 0.3, px, py - s * 0.2 - flameH);
    ctx.fillStyle = beacon.lit ? "#f5a623" : "#c4dde0";
    ctx.fill();
    ctx.strokeStyle = beacon.lit ? "#8a4d00" : "#47666b";
    ctx.lineWidth = 2;
    ctx.stroke();
    if (beacon.lit) {
      ctx.beginPath();
      ctx.arc(px, py - s * 0.3, s * 0.14, 0, Math.PI * 2);
      ctx.fillStyle = "#fff3c4";
      ctx.fill();
    }
  }
}

function drawRelicsAndKey(ctx, state, geo, t) {
  for (const relic of state.chamber.relics) {
    if (relic.taken) continue;
    const px = geo.x + (relic.x + 0.5) * geo.cell;
    const py = geo.y + (relic.y + 0.5) * geo.cell + Math.sin(t * 2.6 + relic.x) * 2;
    const s = geo.cell * 0.3;
    drawGlow(ctx, px, py, geo.cell * 0.9, "rgba(142,91,214,0.30)");
    ctx.beginPath();
    ctx.moveTo(px, py - s);
    ctx.lineTo(px + s * 0.72, py);
    ctx.lineTo(px, py + s);
    ctx.lineTo(px - s * 0.72, py);
    ctx.closePath();
    ctx.fillStyle = "#8e5bd6";
    ctx.fill();
    ctx.strokeStyle = "#e6d4ff";
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  const key = state.chamber.key;
  if (key && !key.taken) {
    const px = geo.x + (key.x + 0.5) * geo.cell;
    const py = geo.y + (key.y + 0.5) * geo.cell;
    drawGlow(ctx, px, py, geo.cell * 1.1, "rgba(255,217,77,0.38)");
    ctx.strokeStyle = "#ffd94d";
    ctx.lineWidth = Math.max(3, geo.cell * 0.11);
    ctx.beginPath();
    ctx.arc(px - geo.cell * 0.12, py - geo.cell * 0.1, geo.cell * 0.17, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + geo.cell * 0.3, py + geo.cell * 0.3);
    ctx.moveTo(px + geo.cell * 0.18, py + geo.cell * 0.18);
    ctx.lineTo(px + geo.cell * 0.3, py + geo.cell * 0.12);
    ctx.stroke();
  }
}

function drawExitGate(ctx, state, geo, t) {
  const { chamber } = state;
  const s = geo.cell;
  // A monumental gold gate, ~2 cells tall, clamped inside the maze so it
  // never gets squeezed against the side panel — EXIT must read shrunk.
  const px = Math.min(geo.x + geo.w - s * 1.35, Math.max(geo.x + s * 1.35, geo.x + (chamber.exit.x + 0.5) * s));
  const py = Math.min(geo.y + geo.h - s * 1.35, Math.max(geo.y + s * 1.4, geo.y + (chamber.exit.y + 0.5) * s));
  drawGlow(ctx, px, py, s * 3.8, "rgba(255,225,140,0.48)");
  // Rays so the gate reads even shrunk to a thumbnail.
  ctx.strokeStyle = "rgba(255,236,170,0.85)";
  ctx.lineWidth = 4;
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2 + t * 0.25;
    ctx.beginPath();
    ctx.moveTo(px + Math.cos(angle) * s * 1.0, py + Math.sin(angle) * s * 1.0);
    ctx.lineTo(px + Math.cos(angle) * s * 1.28, py + Math.sin(angle) * s * 1.28);
    ctx.stroke();
  }
  // Gold frame marking the gate ground, then the white-gold arch.
  ctx.strokeStyle = "#ffd94d";
  ctx.lineWidth = 4.5;
  ctx.strokeRect(px - s * 0.88, py - s * 0.98, s * 1.76, s * 1.96);
  ctx.beginPath();
  ctx.moveTo(px - s * 0.68, py + s * 0.92);
  ctx.lineTo(px - s * 0.68, py - s * 0.1);
  ctx.quadraticCurveTo(px, py - s * 1.02, px + s * 0.68, py - s * 0.1);
  ctx.lineTo(px + s * 0.68, py + s * 0.92);
  ctx.closePath();
  const gradient = ctx.createLinearGradient(px, py - s, px, py + s * 0.92);
  gradient.addColorStop(0, "#fffbe8");
  gradient.addColorStop(0.55, "#ffe27a");
  gradient.addColorStop(1, "#f7c948");
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.strokeStyle = "#8a5d00";
  ctx.lineWidth = 4.5;
  ctx.stroke();
  // Pillars either side of the doorway.
  ctx.fillStyle = "#c98f12";
  ctx.fillRect(px - s * 0.68, py - s * 0.08, s * 0.18, s);
  ctx.fillRect(px + s * 0.5, py - s * 0.08, s * 0.18, s);
  // Label plaque: big dark letters on gold, legible at thumbnail size.
  const label = state.chamber.key && !state.hasKey ? "LOCKED" : "EXIT";
  ctx.fillStyle = "#5e4300";
  const plaqueW = Math.max(56, s * (label === "EXIT" ? 1.16 : 1.3));
  const plaqueH = Math.max(26, s * 0.52);
  roundRect(ctx, px - plaqueW / 2, py + s * 0.08, plaqueW, plaqueH, 8);
  ctx.fill();
  ctx.fillStyle = "#ffe98a";
  ctx.font = `900 ${Math.max(19, Math.round(s * (label === "EXIT" ? 0.44 : 0.34)))}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText(label, px, py + s * 0.08 + plaqueH / 2 + 1);
}

function drawPlayer(ctx, state, geo, t) {
  const { player } = state;
  const px = Math.min(geo.x + geo.w - geo.cell * 0.8, Math.max(geo.x + geo.cell * 0.8, geo.x + (player.px + 0.5) * geo.cell));
  const py = Math.min(geo.y + geo.h - geo.cell * 0.95, Math.max(geo.y + geo.cell * 1.2, geo.y + (player.py + 0.5) * geo.cell));
  // Drawn ~2x cell scale with a heavy outline: the cartographer is the
  // hero of every screenshot and must survive thumbnail shrinking.
  const s = geo.cell * 1.9;
  drawGlow(ctx, px, py, geo.cell * 3.6, "rgba(255,214,140,0.48)");
  drawGlow(ctx, px, py, geo.cell * 1.7, "rgba(255,236,190,0.34)");
  ctx.beginPath();
  ctx.ellipse(px, py + s * 0.44, s * 0.36, s * 0.13, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(10,20,20,0.45)";
  ctx.fill();
  const bob = player.moving ? Math.sin(t * 16) * s * 0.035 : 0;
  // White robe, teal sash, amber scarf: unmistakable against stone and water.
  ctx.beginPath();
  ctx.moveTo(px, py - s * 0.32 + bob);
  ctx.lineTo(px + s * 0.4, py + s * 0.46);
  ctx.lineTo(px - s * 0.4, py + s * 0.46);
  ctx.closePath();
  ctx.fillStyle = "#fffdf2";
  ctx.fill();
  ctx.strokeStyle = "#12242e";
  ctx.lineWidth = 5;
  ctx.lineJoin = "round";
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(px - s * 0.21, py + s * 0.1 + bob);
  ctx.lineTo(px + s * 0.21, py + s * 0.1 + bob);
  ctx.strokeStyle = "#0f7d8c";
  ctx.lineWidth = s * 0.15;
  ctx.stroke();
  // Atlas scroll clutched at the side — the map she is inking.
  ctx.save();
  ctx.translate(px + s * 0.34, py + s * 0.18 + bob);
  ctx.rotate(-0.5);
  ctx.fillStyle = "#f0dfb2";
  ctx.fillRect(-s * 0.07, -s * 0.22, s * 0.14, s * 0.44);
  ctx.strokeStyle = "#12242e";
  ctx.lineWidth = 3;
  ctx.strokeRect(-s * 0.07, -s * 0.22, s * 0.14, s * 0.44);
  ctx.restore();
  ctx.beginPath();
  ctx.arc(px, py - s * 0.34 + bob, s * 0.24, 0, Math.PI * 2);
  ctx.fillStyle = "#e8b98a";
  ctx.fill();
  ctx.strokeStyle = "#12242e";
  ctx.lineWidth = 4.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(px, py - s * 0.43 + bob, s * 0.22, Math.PI, Math.PI * 2);
  ctx.fillStyle = "#f5a623";
  ctx.fill();
  ctx.strokeStyle = "#12242e";
  ctx.lineWidth = 3.5;
  ctx.stroke();
  // Compass needle toward the gate.
  const dx = state.chamber.exit.x - player.px;
  const dy = state.chamber.exit.y - player.py;
  const angle = Math.atan2(dy, dx);
  ctx.save();
  ctx.translate(px, py - s * 0.78);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(s * 0.26, 0);
  ctx.lineTo(-s * 0.12, -s * 0.12);
  ctx.lineTo(-s * 0.12, s * 0.12);
  ctx.closePath();
  ctx.fillStyle = "#ffd94d";
  ctx.fill();
  ctx.strokeStyle = "#5e4300";
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.restore();
}

function drawParticles(ctx, state, geo) {
  for (const particle of state.particles) {
    const px = geo.x + (particle.x + 0.5) * geo.cell;
    const py = geo.y + (particle.y + 0.5) * geo.cell;
    ctx.globalAlpha = Math.max(0, particle.life / particle.maxLife);
    ctx.beginPath();
    ctx.arc(px, py, particle.size, 0, Math.PI * 2);
    ctx.fillStyle = particle.color;
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = "center";
  for (const floater of state.floaters) {
    const px = geo.x + (floater.x + 0.5) * geo.cell;
    const py = geo.y + (floater.y + 0.5) * geo.cell - (1 - floater.life / floater.maxLife) * 34;
    ctx.globalAlpha = Math.max(0, floater.life / floater.maxLife);
    ctx.font = "800 19px system-ui, sans-serif";
    ctx.fillStyle = floater.color;
    ctx.strokeStyle = "rgba(10,25,30,0.85)";
    ctx.lineWidth = 4;
    ctx.strokeText(floater.text, px, py);
    ctx.fillText(floater.text, px, py);
  }
  ctx.globalAlpha = 1;
}

function drawPanel(ctx, state) {
  roundRect(ctx, PANEL_RECT.x, PANEL_RECT.y, PANEL_RECT.w, PANEL_RECT.h, 16);
  ctx.fillStyle = "rgba(10,34,42,0.92)";
  ctx.fill();
  ctx.strokeStyle = "rgba(247,227,176,0.4)";
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.textAlign = "left";
  ctx.fillStyle = "#f7e3b0";
  ctx.font = "700 22px Georgia, serif";
  ctx.fillText("THE ATLAS", 944, 126);
  ctx.font = "700 14px system-ui, sans-serif";
  ctx.fillStyle = "#9fc4c2";
  ctx.fillText(`${chartedPercent(state.atlas)}% charted · wheel zooms`, 944, 150);
  drawAtlas(ctx, state.chamber, state.atlas, state.player, ATLAS_RECT, state.atlasZoom, state.flood.tide);

  // Tide meter: the pressure, impossible to miss.
  const meterY = 408;
  ctx.fillStyle = "#f7e3b0";
  ctx.font = "800 17px system-ui, sans-serif";
  ctx.fillText("TIDE", 944, meterY);
  ctx.textAlign = "right";
  ctx.fillStyle = state.flood.holdSeconds > 0 ? "#ffd94d" : "#7fd4de";
  ctx.fillText(`${Math.round(state.flood.tide * 100)}% · ${tideLabel(state.flood)}`, 1232, meterY);
  ctx.textAlign = "left";
  roundRect(ctx, 944, meterY + 14, 288, 26, 8);
  ctx.fillStyle = "#0d2c38";
  ctx.fill();
  const fillW = 288 * Math.min(1, state.flood.tide);
  const tideGradient = ctx.createLinearGradient(944, 0, 1232, 0);
  tideGradient.addColorStop(0, "#1b9aaa");
  tideGradient.addColorStop(1, "#0b5e78");
  roundRect(ctx, 944, meterY + 14, Math.max(14, fillW), 26, 8);
  ctx.fillStyle = tideGradient;
  ctx.fill();
  ctx.strokeStyle = "rgba(190,240,246,0.7)";
  ctx.lineWidth = 1.4;
  roundRect(ctx, 944, meterY + 14, 288, 26, 8);
  ctx.stroke();
  ctx.font = "600 13px system-ui, sans-serif";
  ctx.fillStyle = "#cfe3e2";
  const flooded = floodedCellCount(state.chamber, state.flood.tide);
  ctx.fillText(`${flooded} corridors flooded · deep water = sealed`, 944, meterY + 58);

  // Objective and counts.
  const rows = [
    ["◆", "#f5a623", `Beacons lit  ${litBeaconCount(state.chamber)} / ${state.chamber.beacons.length}  ·  tide −17% each`],
    ["◆", "#b98ae8", `Relics  ${state.relicsThisChamber} / ${state.chamber.relics.length}  (+250 each)`],
  ];
  if (state.chamber.key) {
    rows.push(["⚷", "#ffd94d", state.hasKey ? "Gate key claimed — escape!" : "Gate key hidden in a dead end"]);
  }
  rows.push(["✦", "#ffd94d", "Reach the gold EXIT gate"]);
  let rowY = 500;
  for (const [icon, color, text] of rows) {
    ctx.fillStyle = color;
    ctx.font = "800 16px system-ui, sans-serif";
    ctx.fillText(icon, 944, rowY);
    ctx.fillStyle = "#eef6f2";
    ctx.font = "600 14.5px system-ui, sans-serif";
    ctx.fillText(text, 970, rowY);
    rowY += 28;
  }
  ctx.fillStyle = "#9fc4c2";
  ctx.font = "600 13.5px system-ui, sans-serif";
  const controls = [
    "WASD / arrows — walk the halls",
    "Click a corridor — pathfind there",
    "Click a beacon — light it from beside it",
    "P pause · R restart chamber · M mute",
  ];
  let controlY = 640;
  for (const line of controls) {
    ctx.fillText(line, 944, controlY);
    controlY += 22;
  }
}

function drawMessage(ctx, state) {
  if (!state.message) return;
  ctx.font = "700 19px system-ui, sans-serif";
  const w = Math.min(820, ctx.measureText(state.message).width + 44);
  const x = MAZE_RECT.x + (MAZE_RECT.w - w) / 2;
  roundRect(ctx, x, 742, w, 40, 12);
  ctx.fillStyle = "rgba(8,30,38,0.9)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,217,77,0.65)";
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = "#fff3c4";
  ctx.textAlign = "center";
  ctx.fillText(state.message, MAZE_RECT.x + MAZE_RECT.w / 2, 763);
}

function drawOverlayPanel(ctx, title, subtitle) {
  ctx.fillStyle = "rgba(6,22,28,0.72)";
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  roundRect(ctx, 340, 128, 600, 544, 22);
  ctx.fillStyle = "#f0dfb2";
  ctx.fill();
  ctx.strokeStyle = "#8a6b3a";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = "#3d2b1a";
  ctx.font = "700 40px Georgia, serif";
  ctx.fillText(title, 640, 190);
  ctx.font = "600 18px system-ui, sans-serif";
  ctx.fillStyle = "#14505c";
  ctx.fillText(subtitle, 640, 224);
}

export function drawScoreScreen(ctx, state, breakdown) {
  drawOverlayPanel(ctx, "THE ATLAS IS COMPLETE", `${breakdown.rank} · escaped in ${formatTime(state.time)} · ${state.steps} steps`);
  let y = 284;
  ctx.font = "600 19px system-ui, sans-serif";
  for (const line of breakdown.lines) {
    ctx.textAlign = "left";
    ctx.fillStyle = "#3d2b1a";
    ctx.fillText(line.label, 420, y);
    ctx.fillStyle = "#7a5c38";
    ctx.font = "600 15px system-ui, sans-serif";
    ctx.fillText(line.detail, 420, y + 20);
    ctx.font = "800 21px system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.fillStyle = "#14505c";
    ctx.fillText(String(line.points), 860, y + 8);
    ctx.font = "600 19px system-ui, sans-serif";
    y += 47;
  }
  ctx.strokeStyle = "#8a6b3a";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(420, y - 6);
  ctx.lineTo(860, y - 6);
  ctx.stroke();
  ctx.textAlign = "left";
  ctx.fillStyle = "#3d2b1a";
  ctx.font = "800 24px Georgia, serif";
  ctx.fillText("FINAL SCORE", 420, y + 28);
  ctx.textAlign = "right";
  ctx.font = "800 34px Georgia, serif";
  ctx.fillStyle = "#b8860b";
  ctx.fillText(String(breakdown.total), 860, y + 28);
  ctx.textAlign = "center";
  ctx.fillStyle = "#14505c";
  ctx.font = "700 17px system-ui, sans-serif";
  ctx.fillText("Press Enter to chart the temple again", 640, 640);
}

export function drawDrownedScreen(ctx, state) {
  drawOverlayPanel(ctx, "THE TIDE SEALED THE GATE", `Chamber ${state.chamberIndex + 1} · ${formatTime(state.time)} · ${state.steps} steps`);
  ctx.fillStyle = "#3d2b1a";
  ctx.font = "600 19px system-ui, sans-serif";
  ctx.fillText("The low halls drowned and the water took the atlas.", 640, 330);
  ctx.fillText("Light beacons earlier: each one pushes the tide back", 640, 366);
  ctx.fillText("and holds it while you ink the map.", 640, 396);
  ctx.fillStyle = "#14505c";
  ctx.font = "700 17px system-ui, sans-serif";
  ctx.fillText("Press Enter to try the temple again", 640, 520);
}

export function drawPausedScreen(ctx) {
  ctx.fillStyle = "rgba(6,22,28,0.55)";
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = "center";
  ctx.fillStyle = "#f7e3b0";
  ctx.font = "700 44px Georgia, serif";
  ctx.fillText("PAUSED", 640, 380);
  ctx.font = "600 18px system-ui, sans-serif";
  ctx.fillStyle = "#cfe3e2";
  ctx.fillText("The tide waits with you. Press P to continue.", 640, 424);
}

export function drawScene(ctx, state, t) {
  drawBackdrop(ctx, state);
  drawHeader(ctx, state);
  const geo = mazeGeometry(state.chamber);
  ctx.save();
  if (state.shake > 0) {
    ctx.translate(Math.sin(t * 70) * state.shake * 4, Math.cos(t * 63) * state.shake * 3);
  }
  roundRect(ctx, MAZE_RECT.x - 10, MAZE_RECT.y - 10, MAZE_RECT.w + 20, MAZE_RECT.h + 20, 18);
  ctx.fillStyle = paletteFor(state).frame;
  ctx.fill();
  drawFloorAndWater(ctx, state, geo, t);
  drawWalls(ctx, state, geo);
  drawChartingShade(ctx, state, geo);
  // Dusk gloom at the edges; beacons and the cartographer push it back.
  const playerPx = geo.x + (state.player.px + 0.5) * geo.cell;
  const playerPy = geo.y + (state.player.py + 0.5) * geo.cell;
  const gloom = ctx.createRadialGradient(
    playerPx, playerPy, geo.cell * sightRadius(state.chamber) * 0.55,
    playerPx, playerPy, geo.cell * (sightRadius(state.chamber) + 7),
  );
  gloom.addColorStop(0, "rgba(5,24,32,0)");
  gloom.addColorStop(1, "rgba(5,24,32,0.16)");
  ctx.fillStyle = gloom;
  ctx.fillRect(geo.x, geo.y, geo.w, geo.h);
  drawExitGate(ctx, state, geo, t);
  drawRelicsAndKey(ctx, state, geo, t);
  drawBeacons(ctx, state, geo, t);
  drawPlayer(ctx, state, geo, t);
  drawParticles(ctx, state, geo);
  ctx.restore();
  drawPanel(ctx, state);
  drawMessage(ctx, state);
  if (state.mode === "paused") drawPausedScreen(ctx);
}
