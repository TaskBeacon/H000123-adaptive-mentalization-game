import { PythonRandom } from "psyflow-web";

import { cyclicScore } from "./utils";


const PAYOFF_MATRIX = [
  [0, -1, 1],
  [1, 0, -1],
  [-1, 1, 0]
];

export interface ScoreLedger {
  total: number;
}

export interface ControllerConfig {
  alpha?: number;
  beta?: number;
  noisy_beta?: number;
  success_window?: number;
  success_criterion?: number;
  noise_skew?: number;
}

export interface RoundOutcome {
  player_choice: number | null;
  opponent_choice: number;
  player_score: number;
  outcome: "win" | "tie" | "loss" | "timeout";
  match_score: number;
  experiment_score: number;
  opponent_level: number;
  opponent_beta: number;
  opponent_noisy: boolean;
  opponent_success_estimate: number;
  opponent_probabilities: [number, number, number];
}

interface HistoryRow {
  player_score: number;
  timed_out: boolean;
}

function softmax(values: number[], beta: number): number[] {
  const scaled = values.map((value) => beta * value);
  const anchor = Math.max(...scaled);
  const weights = scaled.map((value) => Math.exp(value - anchor));
  const total = weights.reduce((sum, value) => sum + value, 0);
  return weights.map((value) => value / total);
}

function matvec(matrix: number[][], vector: number[]): number[] {
  return matrix.map((row) => row.reduce((sum, cell, index) => sum + cell * vector[index], 0));
}

export class AdaptiveOpponentController {
  readonly opponentLevel: number;
  readonly seed: number;
  readonly alpha: number;
  readonly beta: number;
  readonly noisyBeta: number;
  readonly successWindow: number;
  readonly successCriterion: number;
  readonly noiseSkew: number;
  private readonly rng: PythonRandom;
  private readonly ledger: ScoreLedger;
  private playerAttractions = [1 / 3, 1 / 3, 1 / 3];
  private opponentAttractions = [1 / 3, 1 / 3, 1 / 3];
  private history: HistoryRow[] = [];
  private matchScoreValue = 0;

  constructor(config: ControllerConfig, options: { opponentLevel: number; seed: number; ledger: ScoreLedger }) {
    this.opponentLevel = Math.trunc(options.opponentLevel);
    if (![0, 1, 2].includes(this.opponentLevel)) throw new Error("opponentLevel must be 0, 1, or 2");
    this.seed = Math.trunc(options.seed);
    this.alpha = Number(config.alpha ?? 0.9);
    this.beta = Number(config.beta ?? 10);
    this.noisyBeta = Number(config.noisy_beta ?? 0.001);
    this.successWindow = Math.trunc(Number(config.success_window ?? 5));
    this.successCriterion = Number(config.success_criterion ?? 0.5);
    this.noiseSkew = Number(config.noise_skew ?? 1.3);
    if (this.alpha < 0 || this.alpha > 1) throw new Error("alpha must be in [0, 1]");
    this.rng = new PythonRandom(this.seed);
    this.ledger = options.ledger;
  }

  get roundNumber(): number {
    return this.history.length + 1;
  }

  get matchScore(): number {
    return this.matchScoreValue;
  }

  private streak(scores: number[], target: number, limit: number): number {
    let count = 0;
    for (let index = scores.length - 1; index >= 0 && count < limit; index -= 1) {
      if (scores[index] !== target) break;
      count += 1;
    }
    return count;
  }

  private noiseState(): [number, boolean, number] {
    const validScores = this.history.filter((row) => !row.timed_out).map((row) => row.player_score);
    const recent = validScores.slice(-this.successWindow);
    if (recent.length === 0) return [this.beta, false, 1 / 3];
    const success = recent.filter((score) => score > 0).length / recent.length;
    const winUpper = this.opponentLevel === 0 ? 2 : 3;
    const streakMax = this.rng.randint(3, 4);
    const wins = this.streak(validScores, 1, winUpper);
    const ties = this.streak(validScores, 0, streakMax);
    const losses = this.streak(validScores, -1, streakMax);
    let noisy = losses >= streakMax || ties >= streakMax;
    if (!noisy && success >= this.successCriterion && wins >= 1) {
      const chance = (1 / (winUpper + 1 - wins)) ** this.noiseSkew;
      noisy = wins >= winUpper || this.rng.random() < chance;
    }
    return [noisy ? this.noisyBeta : this.beta, noisy, success];
  }

  private levelProbabilities(beta: number): number[] {
    if (this.history.length === 0) return [1 / 3, 1 / 3, 1 / 3];
    if (this.opponentLevel === 0) return softmax(this.opponentAttractions, beta);
    if (this.opponentLevel === 1) return softmax(matvec(PAYOFF_MATRIX, this.playerAttractions), beta);
    const playerResponse = softmax(matvec(PAYOFF_MATRIX, this.opponentAttractions), beta);
    return softmax(matvec(PAYOFF_MATRIX, playerResponse), beta);
  }

  private weightedAction(probabilities: number[]): number {
    const draw = this.rng.random();
    let cumulative = 0;
    for (let index = 0; index < probabilities.length; index += 1) {
      cumulative += probabilities[index];
      if (draw <= cumulative) return index + 1;
    }
    return 3;
  }

  private updateAttraction(attractions: number[], action: number): void {
    for (let index = 0; index < 3; index += 1) {
      const indicator = index + 1 === action ? 1 : 0;
      attractions[index] = (1 - this.alpha) * attractions[index] + this.alpha * indicator;
    }
  }

  resolveRound(playerChoice: number | null): RoundOutcome {
    if (playerChoice !== null && ![1, 2, 3].includes(playerChoice)) {
      throw new Error("playerChoice must be 1, 2, 3, or null");
    }
    const [opponentBeta, opponentNoisy, success] = this.noiseState();
    let probabilities = this.levelProbabilities(opponentBeta);
    if (opponentNoisy) {
      const modelIndex = probabilities.indexOf(Math.max(...probabilities));
      probabilities[modelIndex] = 0;
      const total = probabilities.reduce((sum, value) => sum + value, 0);
      probabilities = probabilities.map((value) => value / total);
    }
    const opponentChoice = this.weightedAction(probabilities);
    const playerScore = playerChoice === null ? 0 : cyclicScore(playerChoice, opponentChoice);
    const outcome = playerChoice === null ? "timeout" : playerScore > 0 ? "win" : playerScore < 0 ? "loss" : "tie";
    this.matchScoreValue += playerScore;
    this.ledger.total += playerScore;
    if (playerChoice !== null) this.updateAttraction(this.playerAttractions, playerChoice);
    this.updateAttraction(this.opponentAttractions, opponentChoice);
    this.history.push({ player_score: playerScore, timed_out: playerChoice === null });
    return {
      player_choice: playerChoice,
      opponent_choice: opponentChoice,
      player_score: playerScore,
      outcome,
      match_score: this.matchScoreValue,
      experiment_score: this.ledger.total,
      opponent_level: this.opponentLevel,
      opponent_beta: opponentBeta,
      opponent_noisy: opponentNoisy,
      opponent_success_estimate: success,
      opponent_probabilities: probabilities as [number, number, number]
    };
  }
}

