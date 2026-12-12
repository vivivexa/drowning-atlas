// flood.js — the rising tide, the pressure system of The Drowning Atlas.
// Water climbs through low corridors: flooded stone slows the cartographer,
// deep water seals a corridor shut, and lit beacons push the tide back.

export const TIDE_START = 0.12;
export const TIDE_MAX = 1.0;
export const DEEP_MARGIN = 0.42;

export function createFlood(riseRate) {
  return { tide: TIDE_START, riseRate, holdSeconds: 0, peak: TIDE_START };
}

export function updateFlood(flood, dt) {
  if (flood.holdSeconds > 0) {
    flood.holdSeconds = Math.max(0, flood.holdSeconds - dt);
  } else {
    flood.tide = Math.min(TIDE_MAX, flood.tide + flood.riseRate * dt);
  }
  flood.peak = Math.max(flood.peak, flood.tide);
  return flood.tide >= TIDE_MAX;
}

export function pushTideBack(flood, amount, holdSeconds) {
  const before = flood.tide;
  flood.tide = Math.max(0.04, flood.tide - amount);
  flood.holdSeconds = Math.max(flood.holdSeconds, holdSeconds);
  return before - flood.tide;
}

export function waterDepthAt(cell, tide) {
  return tide - cell.elevation;
}

export function isFlooded(cell, tide) {
  return waterDepthAt(cell, tide) > 0;
}

export function isDeep(cell, tide) {
  return waterDepthAt(cell, tide) > DEEP_MARGIN;
}

export function wadingSpeedFactor(cell, tide) {
  const depth = waterDepthAt(cell, tide);
  if (depth <= 0) return 1;
  if (depth > DEEP_MARGIN) return 0.32;
  return Math.max(0.45, 1 - depth * 1.15);
}

export function floodedCellCount(chamber, tide) {
  let count = 0;
  for (const cell of chamber.cells) if (isFlooded(cell, tide)) count++;
  return count;
}

export function sealedCellCount(chamber, tide) {
  let count = 0;
  for (const cell of chamber.cells) if (isDeep(cell, tide)) count++;
  return count;
}

export function tideLabel(flood) {
  if (flood.holdSeconds > 0) return "HELD BY BEACONS";
  if (flood.tide > 0.78) return "SEALING";
  if (flood.tide > 0.55) return "DROWNING";
  return "RISING";
}
