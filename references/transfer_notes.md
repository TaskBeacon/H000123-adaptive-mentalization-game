# Transfer Notes

- Canonical source: `T000123-adaptive-mentalization-game` after build and plot gates passed.
- `main.ts` explicitly compiles instructions, six match-ready screens, six blocks, five breaks, and the final summary.
- `src/run_trial.ts` remains a thin fixation-choice-feedback orchestration layer using only public `psyflow-web` primitives.
- `src/controller.ts` ports only the task-specific stateful artificial-opponent policy; generic browser behavior remains in `psyflow-web`.
- A shared ledger preserves experiment-wide score while attractions reset in each match-specific controller.
- The config and `task_flow.png` are synchronized from the local canonical task.
- The notification workflow dispatches `html-task-updated` to `TaskBeacon/psyflow-web`.
- Production-build browser smoke testing covered shared-runner discovery, participant entry, both instruction pages, match start, timed choice, scored feedback, timeout feedback, and a clean browser console; full schedule/data invariants are covered by the automated port tests.
