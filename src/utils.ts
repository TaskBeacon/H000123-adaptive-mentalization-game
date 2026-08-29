import { PythonRandom, type ReducedTrialRow, type TrialSnapshot } from "psyflow-web";

import type { RoundOutcome } from "./controller";


export const ACTION_POSITIONS: Record<number, [number, number]> = {
  1: [0, 170],
  2: [230, -120],
  3: [-230, -120]
};

export function cyclicScore(playerAction: number, opponentAction: number): number {
  if (playerAction === opponentAction) return 0;
  return ((playerAction - opponentAction) % 3 + 3) % 3 === 1 ? 1 : -1;
}

export function buildOpponentLevelSequence(totalBlocks: number, seed: number): number[] {
  const nBlocks = Math.trunc(totalBlocks);
  if (nBlocks <= 0 || nBlocks % 3 !== 0) {
    throw new Error("total_blocks must be a positive multiple of 3");
  }
  const repeats = nBlocks / 3;
  const levels = [0, 1, 2].flatMap((level) => new Array(repeats).fill(level));
  const rng = new PythonRandom(seed);
  for (let attempt = 0; attempt < 10_000; attempt += 1) {
    const candidate = rng.shuffle([...levels]);
    if (candidate[0] === 2) continue;
    if (candidate.some((level, index) => index > 0 && level === candidate[index - 1])) continue;
    return candidate;
  }
  throw new Error("Could not construct a valid opponent-level sequence");
}

export function roundOutcome(snapshot: TrialSnapshot): RoundOutcome {
  const value = snapshot.units.choice?.round_outcome;
  if (!value || typeof value !== "object") throw new Error("Round outcome was not resolved");
  return value as RoundOutcome;
}

export function summarizeTrials(rows: ReducedTrialRow[]): Record<string, number> {
  const trials = rows.filter((row) => ["win", "tie", "loss", "timeout"].includes(String(row.outcome ?? "")));
  const valid = trials.filter((row) => row.timed_out !== true);
  const count = (outcome: string) => trials.filter((row) => row.outcome === outcome).length;
  return {
    rounds: trials.length,
    valid_rounds: valid.length,
    wins: count("win"),
    ties: count("tie"),
    losses: count("loss"),
    timeouts: count("timeout"),
    win_rate: valid.length ? count("win") / valid.length : 0,
    total_score: trials.reduce((total, row) => total + Number(row.player_score ?? 0), 0)
  };
}

