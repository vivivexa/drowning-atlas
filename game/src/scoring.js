// scoring.js — the counted run: time, steps, beacons, relics, route craft.
// Live score rewards what you have done; the final ledger adds a time bonus
// and a route-efficiency bonus measured against the BFS-optimal path.

export const RELIC_SCORE = 250;
export const KEY_SCORE = 200;
export const CHAMBER_SCORE = 400;

export function createLedger() {
  return {
    beaconPoints: 0,
    relicPoints: 0,
    keyPoints: 0,
    chamberPoints: 0,
    beaconsLit: 0,
    relicsFound: 0,
    chambersCleared: 0,
    optimalStepsTotal: 0,
  };
}

export function liveScore(ledger) {
  return ledger.beaconPoints + ledger.relicPoints + ledger.keyPoints + ledger.chamberPoints;
}

export function timeBonus(totalSeconds) {
  return Math.max(0, Math.round(1800 - totalSeconds * 4));
}

export function routeBonus(ledger, stepsTaken) {
  const excess = Math.max(0, stepsTaken - ledger.optimalStepsTotal);
  return Math.max(0, 700 - excess * 2);
}

export function finalBreakdown(ledger, totalSeconds, stepsTaken) {
  const lines = [
    { label: "Beacons lit", detail: `${ledger.beaconsLit} × 150`, points: ledger.beaconPoints },
    { label: "Sunken relics", detail: `${ledger.relicsFound} × 250`, points: ledger.relicPoints },
    { label: "Gate key", detail: ledger.keyPoints > 0 ? "claimed" : "—", points: ledger.keyPoints },
    { label: "Chambers escaped", detail: `${ledger.chambersCleared} × 400`, points: ledger.chamberPoints },
    { label: "Time bonus", detail: formatTime(totalSeconds), points: timeBonus(totalSeconds) },
    {
      label: "Route craft",
      detail: `${stepsTaken} steps vs ${ledger.optimalStepsTotal} optimal`,
      points: routeBonus(ledger, stepsTaken),
    },
  ];
  const total = lines.reduce((sum, line) => sum + line.points, 0);
  return { lines, total, rank: rankForScore(total) };
}

export function rankForScore(total) {
  if (total >= 4200) return "Master Cartographer";
  if (total >= 3400) return "Tide Reader";
  if (total >= 2600) return "Atlas Keeper";
  if (total >= 1800) return "Temple Runner";
  return "Damp Survivor";
}

export function formatTime(totalSeconds) {
  const whole = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(whole / 60);
  const seconds = whole % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}
