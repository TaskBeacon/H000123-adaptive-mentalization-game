# T000123 → H000123 Alignment Audit

| Area | Canonical local task | Web companion | Decision |
|---|---|---|---|
| Identity | `T000123`, slug `adaptive-mentalization-game` | `H000123`, same slug/title | Aligned |
| Conditions | `opponent_k0`, `opponent_k1`, `opponent_k2` | Same scalar labels | Aligned |
| Match order | Each level twice; seeded; no adjacent repeats; first not k2 | Same algorithm using `PythonRandom` | Aligned |
| Match length | 6 × 40 rounds | 6 × 40 rounds | Aligned |
| Stage order | Fixation → private choice → feedback | Same three stages | Aligned |
| Action display | 1/2/3 circles in a 1→2→3→1 cycle | Same configured primitives and positions | Aligned |
| Response | Keys 1/2/3 | Keys 1/2/3 | Aligned |
| Timing | 1–3 s, 3–5 s max, 2 s | Same range/scalar values | Aligned |
| Outcome | +1 win, 0 tie/timeout, −1 loss | Same cyclic scoring | Aligned |
| k=0 | Recency-weighted own-action attraction | Same | Aligned |
| k=1 | Best response to participant attraction | Same | Aligned |
| k=2 | Recursive response via opponent attraction | Same | Aligned |
| Controller noise | beta 10 / 0.001 with five-trial success and streak rules | Same formulas and seeded RNG | Aligned |
| Match reset | Uniform attractions per match | New controller per match | Aligned |
| Total score | Carried across match controllers | Shared score ledger | Aligned |
| Timeout | No fabricated participant action; neutral score | Same | Aligned |
| Reduced rows | One logical round per row | One logical round per row | Aligned |
| Triggers | Serial-capable PsyFlow runtime | Browser event driver with same codes | Intentional platform seam |
| Shell/export | PsychoPy/local CSV | Shared browser shell/download | Intentional platform seam |

No timing, controller, response, feedback, or scoring difference is introduced for preview purposes.

