# Increment 3 · Police jet contact and respawn

**Source of truth** — [Police jet pursuit design](../../DESIGN.md#incremental-implementation-and-verification), increment 3. The [jet lifecycle](../../DESIGN.md#jet-state-and-lifecycle), [respawn flow](../../DESIGN.md#respawn), and [testing coverage](../../DESIGN.md#testing-coverage) define the behavior below. [Increment 2](02-police-jet-flight.md) supplies the reusable jet slots and their motion.

## Goal and scope

Detect contact between an active police jet and the primary player's helicopter across a simulation frame. The first contact ends the pursuit, hides both jets, and returns the player once to the airport apron in the standard helicopter at rest with a cleared wanted record. Keep the existing eligibility rules, flight behavior, and police citation flow. The broader cleanup and saved-state regression pass belongs to increment 4.

## Implementation tasks

| Task | Change | Verification |
| --- | --- | --- |
| 1. Capture continuous motion | In [controllers.js](../../Web/js/controllers.js), copy the helicopter's starting position immediately before its flight step, after any teleport or mode change. Use its final position from that same step. Pass the samples through [main.js](../../Web/js/main.js) using the primary controller only. If a teleport interrupts sampling, restart at the destination so the sweep covers only the movement after it. For a newly dispatched jet, use its spawn point as its first starting sample. | T1, T2 |
| 2. Sweep relative separation in 3D | In [police-jets.js](../../Web/js/police-jets.js), subtract the helicopter's starting position from the jet's starting position and do the same for their end positions. Find the closest point on that relative-motion segment to the origin by clamping the projection to the segment. Compare squared distance to the squared sum of tunable jet and helicopter contact radii. When relative motion is zero, test the starting separation directly. | T1, T2 |
| 3. Return one hit per traffic update | In [traffic.js](../../Web/js/traffic.js), keep `pursuitTick(dt)` before reconciling jets and testing contacts. A citation that clears stars retires the jets before they can hit. On the first contact, stop checking slots, retire both through the existing reset path, and return one hit from the traffic update. | T3, T4 |
| 4. Respawn through the existing airport start | In [main.js](../../Web/js/main.js), consume the hit after traffic returns and before rendering. Call `trafficSystem.resetPolice()` then `goToStart('helicopter')` once. Reuse airport placement, input and camera reset, and the existing save call. The player stays in helicopter mode. The second player and unrelated world state stay in place. | T4, T5 |

## Required tests

Use fixed motion samples for headless contact and traffic tests. Exercise the full frame handler in a rendered playtest to verify that a hit reaches the airport respawn path.

| ID | Setup and action | Expected result |
| --- | --- | --- |
| T1 · Contact geometry | At 20 and 60 fps, replay a fast crossing whose frame endpoints are both outside the hit radius, a stationary overlap, and a crossing separated vertically by more than the combined radii. Include a crossing created by both aircraft moving. | Both fast crossings and the overlap register a hit at both rates. The altitude-separated crossing passes without a hit. |
| T2 · Discontinuities | Teleport the helicopter across a jet's path with both teleport endpoints clear. Activate or reactivate a jet whose old position was across the helicopter's path from its spawn. Separately, arrange a real crossing after placement. | The teleport and reused slot produce no false hit. Actual motion after placement still registers. |
| T3 · Citation priority | Arrange a potential hit on the frame when an existing police helicopter citation clears the stars. | The citation completes, the jets retire that frame, and the player stays in place. |
| T4 · One respawn per hit frame | At five stars, arrange both active jets to hit in the same frame. Count reset, airport placement, and save calls. Advance one more frame. | Each call occurs once. The primary player is in the standard helicopter on the apron with zero forward and vertical speed, stars, heat, and offences. No cruiser, police helicopter, or jet remains in active pursuit. The next frame produces no extra respawn. |
| T5 · Split-screen and regressions | In split-screen, cross only the second helicopter through a jet, then arrange a hit on the primary helicopter. Rerun the dispatch and flight suites. | The second helicopter crosses without triggering a respawn. A hit on the primary player respawns that player only. Existing dispatch, steering, split-screen targeting, and retirement checks still pass. |

## Completion evidence

Record the settings and results for the 20 and 60 fps cases, the citation frame, and the simultaneous-hit frame. Include the airport placement, save count, and split-screen playtest results. Record the command and result for the new contact tests, the [dispatch suite](../../Assets/Tools/test-police-jet-dispatch.mjs), the [flight suite](../../Assets/Tools/test-police-jet-flight.mjs), and the [JavaScript syntax check](../../Assets/Tools/check-js.sh).
