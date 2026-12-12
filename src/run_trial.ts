import {
  resolve_deadline,
  set_trial_context,
  type StimBank,
  type StimSpec,
  type TaskSettings,
  type TrialBuilder,
  type TrialSnapshot
} from "psyflow-web";

import { AdaptiveOpponentController } from "./controller";
import { ACTION_POSITIONS, roundOutcome } from "./utils";


type SettingsView = TaskSettings & Record<string, unknown>;
const PLAYER_COLOR = "#2563EB";
const OPPONENT_COLOR = "#16A34A";

function playerChoice(snapshot: TrialSnapshot, responseKeys: string[]): number | null {
  const response = String(snapshot.units.choice?.response ?? "");
  return responseKeys.includes(response) ? Number(response) : null;
}

function choiceStimuli(stimBank: StimBank): StimSpec[] {
  const visuals: StimSpec[] = [stimBank.resolve(stimBank.get("choice_prompt"))];
  for (const action of [1, 2, 3]) {
    visuals.push(stimBank.rebuild("action_circle", { pos: ACTION_POSITIONS[action] }));
    visuals.push(stimBank.rebuild("action_number", { text: String(action), pos: ACTION_POSITIONS[action] }));
  }
  for (const stimId of ["arrow_12", "arrow_23", "arrow_31", "cycle_note"]) {
    visuals.push(stimBank.resolve(stimBank.get(stimId)));
  }
  return visuals;
}

export function runTrial(
  trial: TrialBuilder,
  condition: string,
  options: {
    settings: SettingsView;
    stimBank: StimBank;
    controller: AdaptiveOpponentController;
    block_idx: number;
    round_number: number;
  }
): TrialBuilder {
  const { settings, stimBank, controller, block_idx: blockIdx, round_number: roundNumber } = options;
  const expectedCondition = `opponent_k${controller.opponentLevel}`;
  if (condition !== expectedCondition) {
    throw new Error(`Condition ${condition} does not match controller ${expectedCondition}`);
  }
  const triggers = settings.triggers as Record<string, number>;
  const responseKeys = (settings.key_list as unknown[]).map(String);
  const factors = {
    opponent_level: controller.opponentLevel,
    round_number: roundNumber,
    action_space: [1, 2, 3]
  };
  Object.entries({
    subject_id: settings.subject_id,
    run_mode: settings.preview_mode === "demo" ? "demo" : "human",
    synthetic_fixture: settings.preview_mode === "demo",
    schedule_seed: settings.block_seed[blockIdx],
    order_seed: settings.overall_seed,
    opponent_seed: controller.seed,
    block_idx: blockIdx,
    condition,
    condition_id: condition,
    ...factors
  }).forEach(([key, value]) => trial.setTrialState(key, value));

  const fixation = trial.unit("fixation").addStim(stimBank.get("fixation"));
  set_trial_context(fixation, {
    trial_id: trial.trial_id,
    phase: "fixation",
    deadline_s: resolve_deadline(settings.fixation_duration),
    valid_keys: [],
    block_id: trial.block_id,
    condition_id: condition,
    task_factors: { ...factors, stage: "fixation" },
    stim_id: "fixation"
  });
  fixation.show({
    duration: settings.fixation_duration as number | number[],
    onset_trigger: triggers.fixation_onset
  }).to_dict();

  const choice = trial.unit("choice").addStim(...choiceStimuli(stimBank));
  set_trial_context(choice, {
    trial_id: trial.trial_id,
    phase: "choice",
    deadline_s: resolve_deadline(settings.choice_duration),
    valid_keys: responseKeys,
    block_id: trial.block_id,
    condition_id: condition,
    task_factors: { ...factors, stage: "private_choice" },
    stim_id: "number_cycle_choice",
    stim_features: { numbers: [1, 2, 3], dominance_cycle: "1->2->3->1" }
  });
  choice.captureResponse({
    keys: responseKeys,
    duration: settings.choice_duration as number | number[],
    onset_trigger: triggers[`choice_k${controller.opponentLevel}_onset`],
    response_trigger: Object.fromEntries(responseKeys.map((key) => [key, triggers[`response_${key}`]])),
    timeout_trigger: triggers.choice_timeout
  }).set_state({
    round_outcome: (snapshot: TrialSnapshot) => controller.resolveRound(playerChoice(snapshot, responseKeys))
  }).to_dict();

  const feedback = trial.unit("feedback").addStim(
    stimBank.get("feedback_player_label"),
    stimBank.get("feedback_opponent_label"),
    stimBank.rebuild("feedback_choice_circle", { pos: [-210, 25], fillColor: PLAYER_COLOR, lineColor: PLAYER_COLOR }),
    (snapshot) => stimBank.rebuild("feedback_choice_number", {
      text: roundOutcome(snapshot).player_choice === null ? "—" : String(roundOutcome(snapshot).player_choice),
      pos: [-210, 25]
    }),
    stimBank.rebuild("feedback_choice_circle", { pos: [210, 25], fillColor: OPPONENT_COLOR, lineColor: OPPONENT_COLOR }),
    (snapshot) => stimBank.rebuild("feedback_choice_number", {
      text: String(roundOutcome(snapshot).opponent_choice),
      pos: [210, 25]
    }),
    (snapshot) => stimBank.get(`feedback_${roundOutcome(snapshot).outcome}_text`),
    (snapshot) => {
      const outcome = roundOutcome(snapshot);
      return stimBank.get_and_format("feedback_score", {
        round_score: outcome.player_score > 0 ? `+${outcome.player_score}` : String(outcome.player_score),
        match_score: outcome.match_score,
        total_score: outcome.experiment_score
      });
    }
  );
  set_trial_context(feedback, {
    trial_id: trial.trial_id,
    phase: "feedback",
    deadline_s: resolve_deadline(settings.feedback_duration),
    valid_keys: [],
    block_id: trial.block_id,
    condition_id: condition,
    task_factors: { ...factors, stage: "joint_feedback" },
    stim_id: "joint_feedback",
    stim_features: { player_color: PLAYER_COLOR, opponent_color: OPPONENT_COLOR }
  });
  feedback.show({
    duration: settings.feedback_duration as number,
    onset_trigger: (snapshot) => triggers[`feedback_${roundOutcome(snapshot).outcome}`]
  }).to_dict();

  trial.finalize((snapshot, _runtime, helpers) => {
    const outcome = roundOutcome(snapshot);
    const choiceState = snapshot.units.choice ?? {};
    const reduced: Record<string, unknown> = {
      response_key: choiceState.response ?? "",
      response_rt: outcome.player_choice !== null && typeof choiceState.rt === "number" &&
        Number.isFinite(choiceState.rt) && choiceState.rt >= 0 &&
        choiceState.rt <= (resolve_deadline(settings.choice_duration) ?? -1) ? choiceState.rt : null,
      timed_out: outcome.player_choice === null,
      player_choice: outcome.player_choice,
      opponent_choice: outcome.opponent_choice,
      player_score: outcome.player_score,
      outcome: outcome.outcome,
      match_score: outcome.match_score,
      experiment_score: outcome.experiment_score,
      opponent_beta: outcome.opponent_beta,
      opponent_noisy: outcome.opponent_noisy,
      opponent_success_estimate: outcome.opponent_success_estimate,
      opponent_p1: outcome.opponent_probabilities[0],
      opponent_p2: outcome.opponent_probabilities[1],
      opponent_p3: outcome.opponent_probabilities[2]
    };
    Object.entries(reduced).forEach(([key, value]) => helpers.setTrialState(key, value));
  });
  return trial;
}

export { runTrial as run_trial };
export default runTrial;
