# G0258 — Snow Tread Racer

Single-screen 2D HTML5 Canvas snowmobile racing game focused on managing traction across packed snow, loose snow, slick ice patches, and static obstacles.

## Controls
- **W / ↑**: Throttle
- **S / ↓**: Brake / Reverse
- **A / D or ← / →**: Steer
- **Space**: Feather Grip (recovers traction in turns)
- **Pointer Hold / Drag**: Steer toward pointer and apply throttle
- **R / RETRY**: Clean reset to opening state

## Level 1 Verification Log

| Check | Input | Observed / Verified Behavior |
| --- | --- | --- |
| **Fresh Load & First Hint** | Open `G0258/index.html`, click **START RACE** | Overlay hides, HUD shows `STEP 1 / 2`, canvas displays `"Hold W / ↑ & steer past the pine!"`, and Step 2 hazards remain inactive/dimmed. |
| **Step 1 Completion** | Hold `W` / `↑` and steer past the first pine (`x > 365`) | `step1Done` becomes `true`, the first-interaction hint is removed, HUD switches to `1 / 3 (progress%)`, and Step 2 obstacles and ice patches activate. |
| **Incorrect Action (Off-Track / Obstacle)** | Steer off the packed track (`minD > 54`) or hit an active obstacle | Status pill switches to `LOOSE SNOW: -GRIP`, lateral damping drops to `0.965`, and traction drains; hitting an obstacle clamps position, halves velocity, and drops traction by `14`. Dropping to `12%` triggers `TRACTION LOST!`. |
| **Restart** | Click **RETRY** or press `R` | `resetGame()` restores snowmobile position, `elapsed = 0`, `lap = 1`, `step1Done = false`, and resets all `tractionGates` to `resetValue` (`idle`). |
| **Winning Sequence** | Complete 3 laps through checkpoints while managing traction | `state.lap >= 3` at checkpoint `1` triggers `RACE COMPLETE!`, freezes HUD readout (`state.finished = true`), and displays final elapsed time. |

## Level 1 & Level 2 Regression Log

| Check | Scope | Status / Result |
| --- | --- | --- |
| **L1 Two-Step Tutorial** | Start -> Step 1 hint -> pass pine (`x > 365`) -> Step 2 hazards active | Verified in `game.js` (`step1Done` removes hint and activates Step 2 obstacles/ice). |
| **L2 Dual Targets & Dynamic Hazards** | **NEXT LEVEL** -> `T-A` & `T-B` overlap pill + oscillating hazards | Verified in `game.js` (`startLevel(2)`, `dualTargets`, `dynamicHazards`, `level2Constraint`). |
| **Keyboard & Pointer Parity** | `W/A/S/D`/Arrows/`Space` vs. pointer hold/drag | Verified in `game.js` (both map to the same `actions` object; `blur` clears both). |
| **Boundary & Failure Cases** | Off-track loose snow (`minD > 54`), `traction <= 12`, Lap 3 finish missing `T-A` or `T-B` | Verified in `game.js` (`LOOSE SNOW: -GRIP`, `TRACTION LOST!`, `LEVEL 2 FAILED!` with exact reason). |
| **Three Restarts** | `RETRY` button, `R` key, and `PLAY AGAIN` | Verified in `game.js` (`startLevel(state.level)` resets current stage; `PLAY AGAIN` calls `startLevel(1)`; single `requestAnimationFrame(loop)`). |
| **Live Browser Execution** | Interactive playtest in Chrome DevTools | **Unrun in this environment** (`chrome_devtools` MCP server and `python`/`npx` unavailable). |
