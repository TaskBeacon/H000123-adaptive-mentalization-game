# Browser Smoke Audit

- Date: 2026-08-30
- Runner: isolated production build of `psyflow-web`
- URL: `http://127.0.0.1:43123/?task=H000123-adaptive-mentalization-game`
- Result: PASS

## Observed paths

- Manifest discovery and direct task selection
- Participant form and shared runner launch screen
- Chinese overview and cyclic-rule instructions
- Match 1 start screen
- Timed 1/2/3 choice display
- Responded-trial feedback with player/opponent choices and round/match/total score
- Observed win (`3` versus `2`, `+1`), tie (`1` versus `1`, `0`), and loss (`1` versus `2`, `-1`) rows
- Timeout feedback with neutral zero score
- Operator quit produced 26 reduced rows / 85 raw rows and exposed all three export actions
- `Download reduced.csv` produced `H000123-adaptive-mentalization-game_reduced.csv` (39,344 bytes)
- Browser console: no warnings or errors

The production browser smoke intentionally stops after representative interactive paths. The six-match/240-round timeline, win/tie/loss scoring, controller transitions, reduced-row export schema, and deterministic invariants are exercised by the automated TypeScript tests and TAPS checks.
