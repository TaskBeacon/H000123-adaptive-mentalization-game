import {
  BlockUnit,
  StimBank,
  SubInfo,
  TaskSettings,
  TrialBuilder,
  mountTaskApp,
  next_trial_id,
  parsePsyflowConfig,
  reset_trial_counter,
  set_trial_context,
  type CompiledTrial,
  type ReducedTrialRow
} from "psyflow-web";

import demoYaml from "./config/config_diagnostic.yaml?raw";
import { AdaptiveOpponentController, type ScoreLedger } from "./src/controller";
import { runTrial } from "./src/run_trial";
import { buildOpponentLevelSequence, summarizeTrials } from "./src/utils";


const TASK_ID = "H000123-adaptive-mentalization-game";
type SettingsView = TaskSettings & Record<string, unknown>;

async function loadConfig() {
  const response = await fetch(new URL("./config/config.yaml", import.meta.url));
  if (!response.ok) throw new Error(`Failed to load config: ${response.status} ${response.statusText}`);
  return parsePsyflowConfig(await response.text(), import.meta.url);
}

function signalUnit(trial: TrialBuilder, id: string, trigger: number | null): void {
  const unit = trial.unit(id);
  set_trial_context(unit, {
    trial_id: trial.trial_id,
    phase: id,
    deadline_s: 0.001,
    valid_keys: [],
    block_id: trial.block_id,
    condition_id: trial.condition,
    task_factors: { stage: id },
    stim_id: null
  });
  unit.show({ duration: 0.001, onset_trigger: trigger });
}

function waitUnit(
  trial: TrialBuilder,
  bank: StimBank,
  unitId: string,
  stimId: string,
  values?: Record<string, unknown> | ((rows: ReducedTrialRow[]) => Record<string, unknown>)
): void {
  const unit = trial.unit(unitId).addStim((_snapshot, runtime) => {
    if (!values) return bank.resolve(stimId);
    const resolved = typeof values === "function" ? values(runtime.getReducedRows() as ReducedTrialRow[]) : values;
    return bank.get_and_format(stimId, resolved);
  });
  set_trial_context(unit, {
    trial_id: trial.trial_id,
    phase: unitId,
    deadline_s: null,
    valid_keys: ["space"],
    block_id: trial.block_id,
    condition_id: trial.condition,
    task_factors: { stage: unitId },
    stim_id: stimId
  });
  unit.waitAndContinue({ keys: ["space"] });
}

function introTrial(bank: StimBank, triggers: Record<string, number>): CompiledTrial {
  const trial = new TrialBuilder({
    trial_id: "instructions",
    block_id: "instructions",
    trial_index: -2,
    condition: "instructions"
  }).excludeFromReduced();
  signalUnit(trial, "experiment_start", triggers.experiment_start ?? null);
  waitUnit(trial, bank, "instruction_general", "instruction_general");
  waitUnit(trial, bank, "instruction_rule", "instruction_rule");
  return trial.build();
}

function matchReadyTrial(bank: StimBank, matchNumber: number, totalMatches: number): CompiledTrial {
  const trial = new TrialBuilder({
    trial_id: `match_${matchNumber}_ready`,
    block_id: `match_${matchNumber}_ready`,
    trial_index: -1,
    condition: "match_ready"
  }).excludeFromReduced();
  waitUnit(trial, bank, "match_ready", "match_ready", {
    match_number: matchNumber,
    total_matches: totalMatches
  });
  return trial.build();
}

function matchBreakTrial(bank: StimBank, matchNumber: number): CompiledTrial {
  const blockId = `match_${matchNumber}`;
  const trial = new TrialBuilder({
    trial_id: `${blockId}_break`,
    block_id: `${blockId}_break`,
    trial_index: 9_000 + matchNumber,
    condition: "block_break"
  }).excludeFromReduced();
  waitUnit(trial, bank, "block_break", "block_break", (rows) => {
    const matchRows = rows.filter((row) => row.block_id === blockId);
    const last = matchRows[matchRows.length - 1];
    return {
      match_number: matchNumber,
      match_score: Number(last?.match_score ?? 0),
      total_score: Number(last?.experiment_score ?? 0)
    };
  });
  return trial.build();
}

function compileRound(
  settings: SettingsView,
  bank: StimBank,
  controller: AdaptiveOpponentController,
  condition: string,
  blockIdx: number,
  roundIndex: number,
  firstInBlock: boolean,
  lastInBlock: boolean
): CompiledTrial {
  const blockId = `match_${blockIdx + 1}`;
  const trial = new TrialBuilder({
    trial_id: next_trial_id(),
    block_id: blockId,
    trial_index: roundIndex,
    condition
  });
  const triggers = settings.triggers as Record<string, number>;
  if (firstInBlock) signalUnit(trial, "block_start", triggers.block_start ?? null);
  runTrial(trial, condition, {
    settings,
    stimBank: bank,
    controller,
    block_idx: blockIdx,
    round_number: roundIndex + 1
  });
  if (lastInBlock) signalUnit(trial, "block_end", triggers.block_end ?? null);
  return trial.build();
}

function endTrial(bank: StimBank, triggers: Record<string, number>): CompiledTrial {
  const trial = new TrialBuilder({
    trial_id: "game_end",
    block_id: "game_end",
    trial_index: 9_999,
    condition: "game_end"
  }).excludeFromReduced();
  waitUnit(trial, bank, "game_summary", "game_summary", (rows) => summarizeTrials(rows));
  waitUnit(trial, bank, "good_bye", "good_bye", (rows) => ({
    total_score: summarizeTrials(rows).total_score
  }));
  signalUnit(trial, "experiment_end", triggers.experiment_end ?? null);
  return trial.build();
}

export function buildTrials(
  settings: SettingsView,
  bank: StimBank,
  controllerConfig: Record<string, unknown>
): CompiledTrial[] {
  const expected = { alpha: 0.9, beta: 10, noisy_beta: 0.001, success_window: 5, success_criterion: 0.5, noise_skew: 1.3 };
  if (settings.synthetic_fixture || settings.total_blocks !== 6 || settings.total_trials !== 240 ||
      settings.trial_per_block !== 40 || settings.condition_weights != null ||
      settings.conditions.join(",") !== "opponent_k0,opponent_k1,opponent_k2" ||
      JSON.stringify(settings.actions) !== "[1,2,3]" || JSON.stringify(settings.key_list) !== '["1","2","3"]' ||
      settings.continue_key !== "space" || settings.seed_mode !== "same_across_sub" ||
      !Number.isInteger(settings.overall_seed) || settings.overall_seed < 0 || settings.overall_seed >= 2**32 - 60042 ||
      JSON.stringify(settings.fixation_duration) !== "[1,3]" || JSON.stringify(settings.choice_duration) !== "[3,5]" ||
      settings.feedback_duration !== 2 || Object.entries(expected).some(([key, value]) => controllerConfig[key] !== value)) {
    throw new Error("Unexpected adaptive mentalization protocol");
  }
  if (settings.preview_mode === "demo") {
    const demo = parsePsyflowConfig(demoYaml);
    const short = TaskSettings.from_dict(demo.task_config);
    settings = TaskSettings.from_dict({ ...settings, total_blocks: short.total_blocks,
      total_trials: short.total_trials, trial_per_block: short.trial_per_block,
      fixation_duration: short.fixation_duration, choice_duration: short.choice_duration,
      feedback_duration: short.feedback_duration });
    bank = new StimBank(demo.stim_config);
  }
  settings.block_seed = Array.from({ length: settings.total_blocks }, (_, index) => settings.overall_seed + index);
  reset_trial_counter();
  const triggers = settings.triggers as Record<string, number>;
  const levels = buildOpponentLevelSequence(Number(settings.total_blocks), Number(settings.overall_seed));
  const ledger: ScoreLedger = { total: 0 };
  const trials: CompiledTrial[] = [introTrial(bank, triggers)];
  levels.forEach((level, blockIdx) => {
    const matchNumber = blockIdx + 1;
    const condition = `opponent_k${level}`;
    trials.push(matchReadyTrial(bank, matchNumber, levels.length));
    const controller = new AdaptiveOpponentController(controllerConfig, {
      opponentLevel: level,
      seed: Number(settings.overall_seed) + 10_007 * matchNumber,
      ledger
    });
    const block = new BlockUnit({
      block_id: `match_${matchNumber}`,
      block_idx: blockIdx,
      settings,
      n_trials: Number(settings.trial_per_block)
    }).generate_conditions({
      func: (nTrials: number) => new Array(nTrials).fill(condition)
    });
    block.conditions.forEach((blockCondition, roundIndex) => trials.push(compileRound(
      settings,
      bank,
      controller,
      blockCondition,
      blockIdx,
      roundIndex,
      roundIndex === 0,
      roundIndex === block.conditions.length - 1
    )));
    if (matchNumber < levels.length) trials.push(matchBreakTrial(bank, matchNumber));
  });
  trials.push(endTrial(bank, triggers));
  return trials;
}

export async function main(root: HTMLElement) {
  const parsed = await loadConfig();
  const settings = TaskSettings.from_dict(parsed.task_config) as SettingsView;
  settings.triggers = parsed.trigger_config;
  const stimBank = new StimBank(parsed.stim_config);
  return mountTaskApp({
    root,
    task_id: TASK_ID,
    task_name: "Adaptive Mentalization Game",
    task_description: "Browser companion for canonical T000123, preserving six 40-round matches, k=0/1/2 artificial opponents, cyclic scoring, and source-derived timing.",
    settings,
    subInfo: new SubInfo(parsed.subform_config),
    stimBank,
    buildTrials: () => buildTrials(settings, stimBank, parsed.controller_config)
  });
}

export default main;

