# Increment 2 · Police jet rendering and flight

**Source of truth** — [Police jet pursuit design](../../DESIGN.md#incremental-implementation-and-verification), increment 2. The [jet lifecycle](../../DESIGN.md#jet-state-and-lifecycle) defines spawn, pursuit, and retirement. [Increment 1](01-police-jet-dispatch.md) supplies the two stable dispatch slots and the primary player's flight eligibility.

## Goal and scope

Make each active slot a visible jet that approaches the primary player's helicopter in 3D. At five stars, the second jet enters from a different direction. A jet that misses turns back for another pass. When the count drops from two to one, the first jet continues from its current position and heading. Both split-screen cameras view the same aircraft. Collision detection and respawn enter in increment 3.

## Implementation tasks

| Task | Change | Verification |
| --- | --- | --- |
| 1. Build two reusable meshes | Export `jetGeometry()` from [planes.js](../../Web/js/planes.js). In [police-jets.js](../../Web/js/police-jets.js), give each existing slot a mesh that shares one geometry and one police-colored material. The model's nose points along local +Z. Attach both meshes to the traffic group so both cameras see them and scene teardown releases their resources. Start them hidden. | T1, T5 |
| 2. Spawn and retire on slot transitions | When a slot activates, choose a spawn point at a tunable distance from the helicopter, above the local surface. Reuse terrain height and available roof clearance. Choose distinct approach bearings by slot and face the helicopter before showing the mesh. Set both current and previous positions to the spawn point. On retirement, hide the mesh and discard motion history. Keep the surviving slot's flight state on a five-to-four downgrade. | T1, T2, T4 |
| 3. Advance flight in the traffic frame | In [traffic.js](../../Web/js/traffic.js), use the primary player's current aircraft position and `dt` after `pursuitTick(dt)`. Reconcile the count before stepping active jets, so a citation retires them that frame. Turn toward the target at a bounded rate, keep moving at a bounded speed, and advance by `dt`. Save the previous position before moving. Align the nose to the flight direction and update world transforms explicitly, since [main.js](../../Web/js/main.js) disables automatic scene world-matrix updates. Keep speed, turn rate, and spawn offset together for tuning. | T2, T3, T5 |
| 4. Retire rendered jets on loss of eligibility or reset | Use the same retirement path for star changes, landing, bailout, plane mode, and `resetPolice()`. Reactivation starts a fresh approach using the existing mesh. | T4 |

## Required tests

Run the increment 1 dispatch suite again. Use the headless traffic harness for slot, mesh, and motion assertions, and a rendered playtest for single-player and split-screen appearance.

| ID | Setup and action | Expected result |
| --- | --- | --- |
| T1 · Meshes and spawn | Step through zero, four, and five stars over terrain and near a rooftop. Inspect mesh identity, visibility, spawn position, and heading. | Zero, one, and two meshes are visible, respectively. The two slots share geometry and material. Spawn points clear the helicopter and the local surface. At five stars the jets approach from different bearings. |
| T2 · State continuity | Fly at five stars, then drop to four. Compare slot 0's prior position and heading with its next step. Raise the count to five again. | Slot 0 advances within the configured movement and turn limits without a spawn jump. Slot 1 hides on the downgrade and reuses its mesh with fresh motion on reactivation. |
| T3 · Steering and transforms | At 20 and 60 fps, change the helicopter's horizontal position and altitude during an approach. Move it clear before the first pass, then hold position. Check movement, orientation, and world transforms. | The jets respond to all three axes, respect their speed and turn limits, and curve back for a second approach. The transformed mesh follows the simulated position and direction in the same frame. |
| T4 · Retirement | Exercise a drop below four stars, landing and takeoff, bailout, plane mode, a citation, and Reset Game. | Each retirement hides the affected mesh in the same frame. Inactive slots stop advancing. A fresh pursuit reuses both slots and initializes their positions again. |
| T5 · Views and target | Observe one pursuit in single-player. In split-screen, fly both helicopters at different positions, then move only the second player. Watch from both views. | Each view shows the same world-space jets where its camera can see them. Steering follows the primary helicopter. Camera or secondary-player movement alone leaves the chase target unchanged. |

## Completion evidence

Record the commands and results for the [dispatch suite](../../Assets/Tools/test-police-jet-dispatch.mjs), the new flight assertions, and the [JavaScript syntax check](../../Assets/Tools/check-js.sh). Record the observed spawn bearings, slot 0 continuity across five to four stars, and the second approach after a miss. Include the single-player and split-screen playtest results for T5.
