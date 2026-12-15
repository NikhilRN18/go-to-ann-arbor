# Increment 4 · Police jet cleanup and regressions

**Source of truth** — [Police jet pursuit design](../../DESIGN.md#incremental-implementation-and-verification), increment 4. The [jet lifecycle](../../DESIGN.md#jet-state-and-lifecycle), [respawn flow](../../DESIGN.md#respawn), and [testing coverage](../../DESIGN.md#testing-coverage) define the expected behavior.

## Goal and scope

Verify that citation, Reset Game, and a jet collision each clear the pursuit and allow a fresh one. Check normal helicopter flight and parachuting, nighttime police helicopter dispatch and surrender, and restoration of the airport placement after reload. Fix regressions found in those paths.

## Implementation tasks

| Task | Change | Verification |
| --- | --- | --- |
| 1. Exercise pursuit cleanup | In [traffic.js](../../Web/js/traffic.js) and [police-jets.js](../../Web/js/police-jets.js), verify the existing citation and police reset paths clear jet visibility, active slots, and motion history. Start a fresh pursuit in the same session after each ending. Check slot and mesh reuse across four and five stars. | T1–T3 |
| 2. Exercise the game entry points | In a rendered game, use the normal flight controls, bail out, deploy the parachute, and use the Reset Game action. At night, yield to the existing police helicopter and observe the searchlight and citation flow. Use the normal single-player and split-screen views. | T1, T2, T4 |
| 3. Verify persistence after a collision | Follow the hit through `resetPolice()`, the airport start, and the save call in [main.js](../../Web/js/main.js). Reload with the same storage and verify that the normal restore path returns the primary player to the saved airport position. | T3, T5 |
| 4. Rerun the acceptance suites | Run the dispatch, flight, and contact suites and the syntax check. If a regression needs a code fix, add or extend a test that reproduces it and rerun the affected gameplay case. | T1–T5 |

## Required tests

Use deterministic setups for wanted stars and contact timing. Exercise the actual frame, controls, Reset Game action, and reload in a rendered browser for the end-to-end checks. Compare the active slot IDs and mesh identities before and after each restart.

| ID | Setup and action | Expected result |
| --- | --- | --- |
| T1 · Nighttime citation and restart | At night, start a four-star helicopter pursuit. Observe the police helicopter and its searchlight, then hover within surrender range clear of the jets until the citation appears. Take off or continue flying and start a fresh four-to-five-star pursuit. | The citation clears stars, heat, and the record. Jets disappear on the citation frame and the player stays in place. The next pursuit reuses slot 0 at four stars and adds slot 1 at five. |
| T2 · Reset Game and restart | With two jets active, confirm Reset Game via its normal UI. Re-enter helicopter mode, take off, and earn four and then five stars. | The existing whole-game reset completes with zero stars and no pursuing units. A new pursuit has one then two jets, with fresh positions and the original meshes. |
| T3 · Collision and restart | Arrange a jet hit at five stars. After the airport respawn, take off and start another four-to-five-star pursuit in the same session. Repeat the hit in split-screen. | The first hit clears both jets and the wanted record and saves one airport placement. The new pursuit uses one then two jets with fresh motion samples. In split-screen, only the primary player respawns. |
| T4 · Flight and parachute regression | In a regular pursuit, maneuver past the jets, then bail out at parachute height and deploy the canopy with the normal controls. Observe from both views in split-screen. | Flight controls still respond, the jets turn back after a miss, and the views show the same world-space jets. Bailout retires the jets that frame. The parachute opens and supports normal descent and landing. |
| T5 · Reload saved airport placement | After a collision respawn and before moving, reload the page on the same origin and with the same storage. Compare the restored position and craft with the save. | The primary player loads in the standard helicopter at rest on the airport apron with zero stars and no active pursuers. |

## Completion evidence

Record the outcome of T1–T5, including the slot IDs after each restart and the airport position before and after reload. Include the browser configuration and reproduction steps for nighttime surrender, parachute landing, and split-screen. Record commands and results for the [dispatch suite](../../Assets/Tools/test-police-jet-dispatch.mjs), [flight suite](../../Assets/Tools/test-police-jet-flight.mjs), [contact suite](../../Assets/Tools/test-police-jet-contact.mjs), and [JavaScript syntax check](../../Assets/Tools/check-js.sh).

### Headless results

All three suites passed on the Xbox and full tiers. Restart coverage confirmed active slot IDs `[0]` at four stars and `[0, 1]` at five after citation, police reset, and a collision followed by police reset. Both slots reused their original meshes and started with fresh motion. Syntax and whitespace checks passed.

```sh
for tier in xbox full; do
  for suite in dispatch flight contact; do
    node native/host/run-node.mjs --tier "$tier" --test "Assets/Tools/test-police-jet-$suite.mjs" || exit 1
  done
done
sh Assets/Tools/check-js.sh Web/js/controllers.js Web/js/main.js Web/js/planes.js Web/js/police-heli.js Web/js/police-jets.js Web/js/traffic.js Assets/Tools/test-police-jet-dispatch.mjs Assets/Tools/test-police-jet-flight.mjs Assets/Tools/test-police-jet-contact.mjs
git diff --check
```

### Rendered checks

Use headless Chrome on macOS with the game's slow tier, a fixed 50 ms game step, and the same local origin and browser profile for reload. A temporary fixture seeds the wanted record and positions aircraft. The game runs its own pursuit, movement, camera, collision, and save logic. Send keyboard inputs through Chrome and use neutral controller input to keep the second view connected.

| Case | Reproduction and result |
| --- | --- |
| T1 · Nighttime surrender | Select midnight and hover near the police helicopter's airport spot at four stars. The searchlight lit, the citation cleared the record and jets, and the primary helicopter stayed in place. After the citation's grace period, the original meshes returned as `[0]` then `[0, 1]`. |
| T2 · Reset Game | Confirm Reset Game from the toolbar while two jets are active. The existing reset returned the player to the car and cleared pursuit. Press `4` and hold Space to take off. Dispatch reused both meshes with fresh positions as stars rose from four to five. |
| T3 · Collision restart | At five stars, set up a jet contact and verify the return to the apron. Take off again and start a fresh pursuit. Dispatch reused slot 0 at four stars and both original meshes at five. A second hit in split-screen returned only the primary player to the airport. |
| T4 · Flight and parachute | Fly forward with `W` and turn with `A`, then let the jets fly past and turn back. Both split-screen cameras drew the same two jets. Press `F` to bail out, wait for the canopy to become available, and press Space through a game frame. The jets retired on the first traffic update after bailout, and the canopy opened and carried the player to a normal landing. |
| T5 · Reload | After the split-screen collision, reload the same page before moving. The saved and restored apron positions both matched `(130, 27.131458333333335, 6075)` in world coordinates. The standard helicopter was at rest, with zero stars and no active pursuers. |
