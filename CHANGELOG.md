# CHANGELOG

## Unreleased

### Changed
- Record session identity, provenance and actual order, block and opponent seeds per round.
- Make the arrow direction explicit and distinguish short walkthroughs from the 240-round protocol.

### Fixed
- Reject incompatible research configurations and exclude invalid latencies from derived response times.

## [0.1.0] - 2026-08-30

### Added

- Added the browser-native companion for canonical `T000123-adaptive-mentalization-game`.
- Ported the six-match k=0/k=1/k=2 artificial-opponent schedule and calibrated opponent controller.
- Added source-aligned choice/feedback visuals, trigger semantics, reduced trial fields, and shared-runner workflow.
- Added deterministic controller and compilation tests plus explicit alignment documentation.

### Changed

- Mapped PsychoPy stimulus primitives to `psyflow-web` stimulus specifications.
- Mapped local trigger delivery to browser event records while keeping event codes aligned.

### Fixed

- Used one shared score ledger across match-specific controllers so cumulative score matches the canonical local task.

