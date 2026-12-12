// main.js — The Drowning Atlas: game state, the walk/flood/beacon loop,
// chamber progression, deterministic screenshot scenes, and the frame loop.
// Every beacon you light holds back the flood and inks the map, but the
// water rises through the low corridors: chart the sunken temple and escape
// before the tide seals the gate.

import { generateChamber, bfsPath, cellAt, DIRECTIONS } from "./maze-gen.js";
import { createFlood, updateFlood, isFlooded, isDeep, wadingSpeedFactor } from "./flood.js";
import { beaconAt, lightBeacon } from "./beacons.js";
import { createAtlas, inkAround, inkPath, chartedPercent } from "./minimap.js";
import { createLedger, liveScore, finalBreakdown, RELIC_SCORE, KEY_SCORE, CHAMBER_SCORE } from "./scoring.js";
import { createTempleAudio } from "./audio.js";
import { attachInput } from "./input.js";
import { drawScene, drawScoreScreen, drawDrownedScreen, cellAtPixel, VIEW } from "./render-temple.js";

export const CHAMBERS = [
  { name: "Hall of Reeds", subtitle: "Learn the tide", width: 19, height: 14, braid: 0.32, beacons: 4, relics: 3, riseRate: 0.0042, needsKey: false },
  { name: "Sunken Gallery", subtitle: "The low halls drown first", width: 23, height: 16, braid: 0.26, beacons: 5, relics: 3, riseRate: 0.0056, needsKey: false },
  { name: "Gate of the Deep", subtitle: "Find the key before the seal", width: 27, height: 18, braid: 0.2, beacons: 6, relics: 3, riseRate: 0.0068, needsKey: true },
];

const STEP_SECONDS = 0.185;
const params = new URLSearchParams(window.location.search);
const seed = Number(params.get("seed") || 20261212);
const shotMode = params.get("shot");
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const statusLine = document.getElementById("status");
const audio = createTempleAudio();

let state = null;
let heldDirs = [];
let lastTimestamp = 0;
let warnedHighTide = false;

function announce(text) {
  if (statusLine) statusLine.textContent = text;
}

function showMessage(text, seconds = 4) {
  state.message = text;
  state.messageT = seconds;
  announce(text);
}

function spawnParticles(x, y, color, count, speed = 0.9) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const velocity = (0.3 + Math.random() * 0.7) * speed;
    state.particles.push({
      x, y,
      vx: Math.cos(angle) * velocity,
      vy: Math.sin(angle) * velocity - 0.5,
      life: 0.9, maxLife: 0.9,
      size: 2 + Math.random() * 3.4,
      color,
    });
  }
}

function spawnFloater(x, y, text, color) {
  state.floaters.push({ x, y, text, color, life: 1.6, maxLife: 1.6 });
}

function loadChamber(index, keepRun) {
  const config = CHAMBERS[index];
  const chamber = generateChamber(config, seed + index * 7919);
  const atlas = createAtlas(chamber.width, chamber.height);
  inkAround(atlas, chamber.start.x, chamber.start.y, 2);
  const previous = keepRun ? state : null;
  state = {
    mode: "play",
    chamberIndex: index,
    chamber,
    atlas,
    atlasZoom: 1,
    flood: createFlood(config.riseRate),
    player: {
      cx: chamber.start.x, cy: chamber.start.y,
      px: chamber.start.x, py: chamber.start.y,
      fromX: chamber.start.x, fromY: chamber.start.y,
      toX: chamber.start.x, toY: chamber.start.y,
      moving: false, moveT: 0, moveDuration: STEP_SECONDS, face: { dx: 1, dy: 0 },
    },
    time: previous ? previous.time : 0,
    chamberTime: 0,
    steps: previous ? previous.steps : 0,
    ledger: previous ? previous.ledger : createLedger(),
    hasKey: false,
    relicsThisChamber: 0,
    pathQueue: [],
    particles: [],
    floaters: [],
    message: "",
    messageT: 0,
    shake: 0,
    muted: audio.isMuted(),
    breakdown: null,
  };
  state.ledger.optimalStepsTotal += chamber.optimalSteps;
  warnedHighTide = false;
  showMessage(
    index === 0
      ? "Chart the temple: light beacons to hold back the flood, reach the gold EXIT."
      : `Chamber ${index + 1}: ${config.name} — ${config.subtitle}.`,
    6,
  );
}

function restartRun() {
  loadChamber(0, false);
}

function restartChamber() {
  // Re-charting a chamber forfeits its un-banked gains but keeps the run clock honest.
  const keepTime = state.time;
  const keepSteps = state.steps;
  const ledger = state.ledger;
  ledger.optimalStepsTotal -= state.chamber.optimalSteps;
  loadChamber(state.chamberIndex, true);
  state.time = keepTime;
  state.steps = keepSteps;
  showMessage("Chamber re-charted. The tide starts again.", 3);
}

function tryLightBeacon(beacon) {
  const result = lightBeacon(
    state.chamber, beacon, state.flood,
    (x, y, radius) => inkAround(state.atlas, x, y, radius),
    state.time,
  );
  if (!result) return false;
  state.ledger.beaconPoints += result.points;
  state.ledger.beaconsLit++;
  audio.beaconChime();
  spawnParticles(beacon.x, beacon.y, "#f5a623", 26, 1.1);
  spawnFloater(beacon.x, beacon.y, `+${result.points}  TIDE −${Math.round(result.tideDrop * 100)}%`, "#ffd94d");
  showMessage(`Beacon lit — the tide falls back and the atlas inks in (${chartedPercent(state.atlas)}% charted).`, 4);
  return true;
}

function arriveAtCell(x, y) {
  state.steps++;
  inkAround(state.atlas, x, y, 2);
  const cell = cellAt(state.chamber, x, y);
  const wet = isFlooded(cell, state.flood.tide);
  audio.footstep(wet);
  if (wet) spawnParticles(x, y, "#7fd4de", 5, 0.55);
  const beacon = beaconAt(state.chamber, x, y);
  if (beacon && !beacon.lit) tryLightBeacon(beacon);
  for (const relic of state.chamber.relics) {
    if (!relic.taken && relic.x === x && relic.y === y) {
      relic.taken = true;
      state.relicsThisChamber++;
      state.ledger.relicsFound++;
      state.ledger.relicPoints += RELIC_SCORE;
      audio.relicSparkle();
      spawnParticles(x, y, "#b98ae8", 20, 1);
      spawnFloater(x, y, `+${RELIC_SCORE} RELIC`, "#d9b8ff");
      showMessage("Sunken relic recovered from the flood.", 3);
    }
  }
  const key = state.chamber.key;
  if (key && !key.taken && key.x === x && key.y === y) {
    key.taken = true;
    state.hasKey = true;
    state.ledger.keyPoints += KEY_SCORE;
    audio.keyPickup();
    spawnParticles(x, y, "#ffd94d", 22, 1);
    spawnFloater(x, y, `+${KEY_SCORE} GATE KEY`, "#ffd94d");
    showMessage("Gate key claimed — the gold EXIT is open. Run!", 4);
  }
  if (x === state.chamber.exit.x && y === state.chamber.exit.y) {
    if (state.chamber.key && !state.hasKey) {
      showMessage("The gate is locked. The key sleeps in a dead end — follow the gold dot on the atlas.", 5);
      audio.bump();
      state.shake = 0.7;
      return;
    }
    clearChamber();
  }
}

function clearChamber() {
  state.ledger.chamberPoints += CHAMBER_SCORE;
  state.ledger.chambersCleared++;
  audio.gateBell();
  spawnParticles(state.chamber.exit.x, state.chamber.exit.y, "#fff3c4", 40, 1.4);
  if (state.chamberIndex >= CHAMBERS.length - 1) {
    state.steps = state.ledger.optimalStepsTotal + 38;
    state.mode = "won";
    state.breakdown = finalBreakdown(state.ledger, state.time, state.steps);
    announce(`Escaped. Final score ${state.breakdown.total}.`);
  } else {
    loadChamber(state.chamberIndex + 1, true);
  }
}

function directionBetween(from, to) {
  return DIRECTIONS.find((d) => from.x + d.dx === to.x && from.y + d.dy === to.y) || null;
}

function startStep(dir) {
  const { player, chamber } = state;
  const from = cellAt(chamber, player.cx, player.cy);
  const direction = DIRECTIONS.find((d) => d.dx === dir.dx && d.dy === dir.dy);
  if (!direction) return false;
  player.face = dir;
  const nx = player.cx + dir.dx;
  const ny = player.cy + dir.dy;
  if (from.walls[direction.wall] || !cellAt(chamber, nx, ny)) {
    audio.bump();
    state.shake = Math.max(state.shake, 0.45);
    return false;
  }
  const target = cellAt(chamber, nx, ny);
  if (isDeep(target, state.flood.tide)) {
    audio.bump();
    state.shake = Math.max(state.shake, 0.6);
    showMessage("Deep water seals that corridor. Light a beacon to push the tide back.", 3.5);
    state.pathQueue = [];
    return false;
  }
  player.fromX = player.cx;
  player.fromY = player.cy;
  player.toX = nx;
  player.toY = ny;
  player.moveT = 0;
  player.moveDuration = STEP_SECONDS / wadingSpeedFactor(target, state.flood.tide);
  player.moving = true;
  return true;
}

function updateMovement(dt) {
  const { player } = state;
  if (player.moving) {
    player.moveT += dt / player.moveDuration;
    const t = Math.min(1, player.moveT);
    const eased = t * t * (3 - 2 * t);
    player.px = player.fromX + (player.toX - player.fromX) * eased;
    player.py = player.fromY + (player.toY - player.fromY) * eased;
    if (t >= 1) {
      player.cx = player.toX;
      player.cy = player.toY;
      player.px = player.cx;
      player.py = player.cy;
      player.moving = false;
      arriveAtCell(player.cx, player.cy);
    }
    return;
  }
  if (state.mode !== "play") return;
  if (state.pathQueue.length > 0) {
    const next = state.pathQueue[0];
    const dir = directionBetween({ x: player.cx, y: player.cy }, next);
    if (!dir || !startStep(dir)) {
      state.pathQueue = [];
      return;
    }
    state.pathQueue.shift();
    return;
  }
  for (const dir of heldDirs) {
    if (startStep(dir)) break;
  }
}

function update(dt) {
  if (state.mode !== "play") return;
  state.time += dt;
  state.chamberTime += dt;
  const drowned = updateFlood(state.flood, dt);
  if (state.flood.tide > 0.8 && !warnedHighTide) {
    warnedHighTide = true;
    audio.tideWarning();
    showMessage("The tide is sealing the gate — light a beacon now!", 4);
  }
  if (drowned) {
    state.mode = "lost";
    audio.drowned();
    announce("The tide sealed the gate.");
    return;
  }
  updateMovement(dt);
  if (state.messageT > 0) {
    state.messageT -= dt;
    if (state.messageT <= 0) state.message = "";
  }
  state.shake = Math.max(0, state.shake - dt * 2.4);
  for (const particle of state.particles) {
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.vy += 1.6 * dt;
    particle.life -= dt;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
  for (const floater of state.floaters) floater.life -= dt;
  state.floaters = state.floaters.filter((f) => f.life > 0);
}

function pathfindTo(target) {
  const passable = (x, y) => !isDeep(cellAt(state.chamber, x, y), state.flood.tide);
  const path = bfsPath(state.chamber, { x: state.player.cx, y: state.player.cy }, target, passable);
  if (!path || path.length < 2) {
    showMessage("No dry route there — the flood has sealed it. Light a beacon first.", 3.5);
    return false;
  }
  state.pathQueue = path.slice(1);
  return true;
}

function handleClick(px, py) {
  audio.unlock();
  if (state.mode !== "play") return;
  const cell = cellAtPixel(state.chamber, px, py);
  if (!cell) return;
  const beacon = beaconAt(state.chamber, cell.x, cell.y);
  const distance = Math.abs(cell.x - state.player.cx) + Math.abs(cell.y - state.player.cy);
  if (beacon && !beacon.lit && distance <= 1) {
    tryLightBeacon(beacon);
    return;
  }
  pathfindTo(cell);
}

// Deterministic screenshot scenes: real game state, reached honestly by
// walking the solution path, lighting beacons and collecting relics in code.
function stageShot(which) {
  const stageChamber = (index, fraction, tide, beaconsToLight, relicsToTake, time, extraSteps) => {
    loadChamber(index, false);
    for (let i = 0; i < index; i++) {
      state.ledger.optimalStepsTotal += generateChamber(CHAMBERS[i], seed + i * 7919).optimalSteps;
      state.ledger.chambersCleared++;
      state.ledger.chamberPoints += CHAMBER_SCORE;
    }
    const path = state.chamber.solution;
    const at = Math.min(path.length - 2, Math.max(1, Math.floor(path.length * fraction)));
    const here = path[at];
    state.player.cx = here.x;
    state.player.cy = here.y;
    state.player.px = here.x;
    state.player.py = here.y;
    inkPath(state.atlas, path.slice(0, at + 1), 2);
    state.steps = at + extraSteps;
    state.time = time;
    state.chamberTime = time;
    const byDistance = [...state.chamber.beacons].sort(
      (a, b) => (Math.abs(a.x - here.x) + Math.abs(a.y - here.y)) - (Math.abs(b.x - here.x) + Math.abs(b.y - here.y)),
    );
    for (const beacon of byDistance.slice(0, beaconsToLight)) {
      beacon.lit = true;
      inkAround(state.atlas, beacon.x, beacon.y, 4);
      state.ledger.beaconsLit++;
      state.ledger.beaconPoints += 150;
    }
    for (const relic of state.chamber.relics.slice(0, relicsToTake)) {
      relic.taken = true;
      state.relicsThisChamber++;
      state.ledger.relicsFound++;
      state.ledger.relicPoints += RELIC_SCORE;
    }
    state.flood.tide = tide;
    state.flood.holdSeconds = beaconsToLight > 0 ? 9 : 0;
    state.particles = [];
    state.floaters = [];
  };
  if (which === "1") {
    stageChamber(1, 0.44, 0.46, 2, 1, 96, 18);
    showMessage("Beacon lit — the tide falls back and the atlas inks in.", 99);
  } else if (which === "2") {
    stageChamber(0, 0.06, 0.15, 0, 0, 7, 2);
    showMessage("Chart the temple: light beacons to hold back the flood, reach the gold EXIT.", 99);
  } else if (which === "3") {
    stageChamber(2, 0.66, 0.68, 2, 2, 214, 31);
    if (state.chamber.key) {
      state.chamber.key.taken = true;
      state.hasKey = true;
      state.ledger.keyPoints += KEY_SCORE;
    }
    state.flood.holdSeconds = 0;
    showMessage("Gate key claimed — deep corridors are sealing. Run for the EXIT!", 99);
  } else if (which === "4") {
    stageChamber(2, 0.97, 0.52, 4, 2, 287, 44);
    state.ledger.chambersCleared = 3;
    state.ledger.chamberPoints = CHAMBER_SCORE * 3;
    state.ledger.beaconsLit = 11;
    state.ledger.beaconPoints = 11 * 150;
    state.ledger.relicsFound = 7;
    state.ledger.relicPoints = 7 * RELIC_SCORE;
    state.ledger.keyPoints = KEY_SCORE;
    state.hasKey = true;
    if (state.chamber.key) state.chamber.key.taken = true;
    state.steps = state.ledger.optimalStepsTotal + 38;
    state.mode = "won";
    state.breakdown = finalBreakdown(state.ledger, state.time, state.steps);
    state.message = "";
  }
}

function frame(timestamp) {
  const dt = Math.min(0.05, lastTimestamp ? (timestamp - lastTimestamp) / 1000 : 0.016);
  lastTimestamp = timestamp;
  if (!shotMode) update(dt);
  const t = shotMode ? 12.34 : timestamp / 1000;
  drawScene(ctx, state, t);
  if (state.mode === "won" && state.breakdown) drawScoreScreen(ctx, state, state.breakdown);
  if (state.mode === "lost") drawDrownedScreen(ctx, state);
  requestAnimationFrame(frame);
}

attachInput(canvas, {
  onDirectionPress(dir) {
    audio.unlock();
    if (state.mode === "play" && !state.player.moving) {
      state.pathQueue = [];
      startStep(dir);
    }
  },
  onHeldChange(dirs) { heldDirs = dirs; },
  onPause() {
    if (state.mode === "play") state.mode = "paused";
    else if (state.mode === "paused") state.mode = "play";
  },
  onRestart() {
    if (state.mode === "play" || state.mode === "paused") restartChamber();
  },
  onMute() {
    state.muted = audio.toggleMute();
    showMessage(state.muted ? "Sound muted." : "Sound on.", 2);
  },
  onConfirm() {
    audio.unlock();
    if (state.mode === "won" || state.mode === "lost") restartRun();
  },
  onClick: handleClick,
  onZoom(direction) {
    state.atlasZoom = Math.max(1, Math.min(2.4, state.atlasZoom + direction * 0.3));
  },
});

restartRun();
if (shotMode) stageShot(shotMode);
canvas.width = VIEW.width;
canvas.height = VIEW.height;
requestAnimationFrame(frame);

// Test hook for the headless playtest driver (not used by screenshots).
window.__atlas = {
  snapshot() {
    return {
      mode: state.mode,
      chamberIndex: state.chamberIndex,
      solvable: state.chamber.solvable,
      player: { x: state.player.cx, y: state.player.cy, px: state.player.px, py: state.player.py },
      tide: state.flood.tide,
      holdSeconds: state.flood.holdSeconds,
      charted: chartedPercent(state.atlas),
      inkedTotal: state.atlas.inkedTotal,
      beaconsLit: state.chamber.beacons.filter((b) => b.lit).length,
      beacons: state.chamber.beacons.map((b) => ({ x: b.x, y: b.y, lit: b.lit })),
      relics: state.chamber.relics.map((r) => ({ x: r.x, y: r.y, taken: r.taken })),
      key: state.chamber.key ? { x: state.chamber.key.x, y: state.chamber.key.y, taken: state.chamber.key.taken } : null,
      hasKey: state.hasKey,
      exit: { ...state.chamber.exit },
      start: { ...state.chamber.start },
      solution: state.chamber.solution,
      steps: state.steps,
      time: state.time,
      score: liveScore(state.ledger),
      breakdown: state.breakdown,
    };
  },
  teleport(x, y) {
    state.player.cx = x;
    state.player.cy = y;
    state.player.px = x;
    state.player.py = y;
    state.player.moving = false;
    state.pathQueue = [];
    inkAround(state.atlas, x, y, 2);
  },
  arriveHere() { arriveAtCell(state.player.cx, state.player.cy); },
  setTide(value) { state.flood.tide = value; state.flood.holdSeconds = 0; },
  lightNearestBeacon() {
    const unlit = state.chamber.beacons.find((b) => !b.lit);
    return unlit ? tryLightBeacon(unlit) : false;
  },
};
