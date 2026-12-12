import { buildTrials } from "../main";
import yaml from "../config/config.yaml?raw";
import { parsePsyflowConfig } from "psyflow-web";
import { describe, expect, it } from "vitest";
import { StimBank, TaskSettings, TrialBuilder } from "psyflow-web";

import { AdaptiveOpponentController } from "../src/controller";
import { runTrial } from "../src/run_trial";
import { buildOpponentLevelSequence, cyclicScore } from "../src/utils";


const bank = new StimBank({
  fixation: { type: "text", text: "+", pos: [0, 0] },
  choice_prompt: { type: "text", text: "choose", pos: [0, 300] },
  action_circle: { type: "circle", radius: 58, pos: [0, 0] },
  action_number: { type: "text", text: "1", pos: [0, 0] },
  arrow_12: { type: "text", text: "↘", pos: [125, 55] },
  arrow_23: { type: "text", text: "←", pos: [0, -120] },
  arrow_31: { type: "text", text: "↗", pos: [-125, 55] },
  cycle_note: { type: "text", text: "cycle", pos: [0, -270] },
  feedback_player_label: { type: "text", text: "you", pos: [-210, 150] },
  feedback_opponent_label: { type: "text", text: "opponent", pos: [210, 150] },
  feedback_choice_circle: { type: "circle", radius: 70, pos: [0, 0] },
  feedback_choice_number: { type: "text", text: "1", pos: [0, 0] },
  feedback_win_text: { type: "text", text: "+1", pos: [0, -135] },
  feedback_tie_text: { type: "text", text: "0", pos: [0, -135] },
  feedback_loss_text: { type: "text", text: "-1", pos: [0, -135] },
  feedback_timeout_text: { type: "text", text: "timeout", pos: [0, -135] },
  feedback_score: { type: "text", text: "{round_score} {match_score} {total_score}", pos: [0, -235] }
});

function settings() {
  const value = TaskSettings.from_dict({
    total_blocks: 6,
    total_trials: 240,
    trial_per_block: 40,
    conditions: ["opponent_k0", "opponent_k1", "opponent_k2"],
    key_list: ["1", "2", "3"]
  }) as TaskSettings & Record<string, unknown>;
  Object.assign(value, {
    fixation_duration: [1, 3],
    choice_duration: [3, 5],
    feedback_duration: 2,
    triggers: {
      fixation_onset: 20,
      choice_k0_onset: 30,
      choice_k1_onset: 31,
      choice_k2_onset: 32,
      response_1: 41,
      response_2: 42,
      response_3: 43,
      choice_timeout: 44,
      feedback_win: 50,
      feedback_tie: 51,
      feedback_loss: 52,
      feedback_timeout: 53
    }
  });
  return value;
}

describe("H000123 adaptive mentalization", () => {
  it("preserves the cyclic payoff rule", () => {
    expect(cyclicScore(2, 1)).toBe(1);
    expect(cyclicScore(3, 2)).toBe(1);
    expect(cyclicScore(1, 3)).toBe(1);
    expect(cyclicScore(2, 2)).toBe(0);
    expect(cyclicScore(2, 3)).toBe(-1);
  });

  it("builds a balanced constrained level sequence deterministically", () => {
    const first = buildOpponentLevelSequence(6, 123026);
    const second = buildOpponentLevelSequence(6, 123026);
    expect(first).toEqual(second);
    expect(first[0]).not.toBe(2);
    expect(first.every((level, index) => index === 0 || level !== first[index - 1])).toBe(true);
    expect([0, 1, 2].map((level) => first.filter((value) => value === level).length)).toEqual([2, 2, 2]);
  });

  it("ports the seeded opponent controller and shared score ledger", () => {
    const leftLedger = { total: 0 };
    const rightLedger = { total: 0 };
    const left = new AdaptiveOpponentController({}, { opponentLevel: 2, seed: 7, ledger: leftLedger });
    const right = new AdaptiveOpponentController({}, { opponentLevel: 2, seed: 7, ledger: rightLedger });
    const leftRows = [1, 2, 3, 1].map((action) => left.resolveRound(action));
    const rightRows = [1, 2, 3, 1].map((action) => right.resolveRound(action));
    expect(leftRows).toEqual(rightRows);
    expect(leftLedger.total).toBe(leftRows.reduce((total, row) => total + row.player_score, 0));
    leftRows.forEach((row) => expect(row.opponent_probabilities.reduce((a, b) => a + b, 0)).toBeCloseTo(1));
  });

  it("compiles the canonical fixation-choice-feedback sequence", () => {
    const controller = new AdaptiveOpponentController({}, { opponentLevel: 1, seed: 9, ledger: { total: 0 } });
    const trial = new TrialBuilder({ trial_id: 1, block_id: "match_1", trial_index: 0, condition: "opponent_k1" });
    runTrial(trial, "opponent_k1", {
      settings: settings(),
      stimBank: bank,
      controller,
      block_idx: 0,
      round_number: 1
    });
    const compiled = trial.build();
    expect(compiled.units.map((unit) => unit.unit_label)).toEqual(["fixation", "choice", "feedback"]);
    expect(compiled.units.map((unit) => unit.op)).toEqual(["show", "capture_response", "show"]);
    expect(compiled.units[1].response_cfg?.keys).toEqual(["1", "2", "3"]);
    expect(compiled.units[0].duration).toEqual([1, 3]);
    expect(compiled.units[1].duration).toEqual([3, 5]);
    expect(compiled.units[2].duration).toBe(2);
  });
});



it("isolates demo rounds and records the opponent stream", () => {
  const parsed = parsePsyflowConfig(yaml);
  const protocol = TaskSettings.from_dict(parsed.task_config);
  protocol.triggers = parsed.trigger_config;
  protocol.subject_id = "999";
  const plan = () => buildTrials(protocol, new StimBank(parsed.stim_config), parsed.controller_config)
    .filter(t => t.units.some(u => u.unit_label === "choice"));
  expect(plan()).toHaveLength(240);
  protocol.preview_mode = "demo";
  const short = plan();
  expect(short).toHaveLength(9);
  expect(short[0].trial_state).toMatchObject({subject_id:"999",run_mode:"demo",synthetic_fixture:true,
    schedule_seed:123026,opponent_seed:133033});
  expect(short[8].trial_state).toMatchObject({schedule_seed:123028,opponent_seed:153047});
  expect(short[0].units.find(u=>u.unit_label==="choice")?.duration).toBe(0.8);
  delete protocol.preview_mode;
  expect(plan()[0].trial_state).toMatchObject({run_mode:"human",synthetic_fixture:false});
  protocol.choice_duration=0.8;
  expect(plan).toThrow();
});

it("keeps omissions distinct from ties and does not anticipate current choices", () => {
  const make = () => new AdaptiveOpponentController({}, { opponentLevel:1,seed:7,ledger:{total:0} });
  const a=make(),b=make();
  expect(a.resolveRound(null).outcome).toBe("timeout");
  b.resolveRound(null);
  const second=a.resolveRound(2);
  expect(second.opponent_probabilities).toEqual([1/3,1/3,1/3]);
  expect(second.opponent_choice).toBe(b.resolveRound(3).opponent_choice);
});
