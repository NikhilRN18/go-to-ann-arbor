// Run from the repo root: node native/host/run-node.mjs --test Assets/Tools/test-police-jet-dispatch.mjs
import assert from 'node:assert/strict';
import { MathUtils, Scene } from 'three/webgpu';
import { ThirdPersonControllerManager } from '../../Web/js/controllers.js';
import { createTrafficSystem } from '../../Web/js/traffic.js';
import { setPools } from '../../Web/js/terrain.js';

// Repeat the same cruiser placement and aircraft approach in every test run.
MathUtils.seededRandom(498);
Math.random = () => MathUtils.seededRandom();
const scene = new Scene();
const roof = { minX: 40, maxX: 60, minZ: -10, maxZ: 10, minY: 0, maxY: 18 };
const primary = new ThirdPersonControllerManager(scene, [roof]);
const h = primary.entities.helicopter;
primary.setMode('helicopter');
setPools({ wet: (x) => x === 100 ? { level: 3 } : null });
for (const [x, floor] of [[0, 0.25], [50, 18.25], [100, 3.25]]) {
  for (const speed of [0, 25]) {
    h.speed = speed;
    for (const clearance of [0.79, 0.8, 0.81]) {
      h.position.set(x, floor + clearance, 0);
      assert.equal(primary.helicopterFloor(h, h.position.y, false), floor);
      assert.equal(primary.isFlyingHelicopter(), clearance > 0.8);
      assert.equal(primary.exitJump(), clearance > 0.8 ? 'drop' : null);
    }
  }
}
setPools(null);
console.log('T1 passed: terrain, roof, and water at all three clearances, hovering and moving');

const traffic = createTrafficSystem(scene, [], [], []);
const slots = traffic.policeJets.slots;
function activeIds() {
  for (const slot of slots) assert.equal(slot.mesh.visible, slot.active);
  return slots.filter(slot => slot.active).map(slot => slot.id);
}
assert.deepEqual(activeIds(), []);
const original = slots.slice();
let elapsed = 0;
function step(second = null, fly = false) {
  const dt = 0.05;
  elapsed += dt;
  if (fly) primary.updateHelicopter(dt, elapsed);
  const entity = primary.getActiveEntity();
  const retired = slots.filter(slot => !slot.active).map(slot => [slot, slot.position.clone()]);
  traffic.update(dt, elapsed, entity.position, entity, primary.activeMode, null, null,
    second?.getActiveEntity(), second?.activeMode, primary.isFlyingHelicopter());
  for (const [slot, position] of retired) {
    if (!slot.active) assert.ok(slot.position.equals(position));
  }
  return activeIds();
}

// Seed heat through the real offence API without waiting for random road incidents.
function addHeat(points) {
  if (points % 2) {
    traffic.wanted.offence('cop', elapsed, { again: 0 });
    points -= 3;
  }
  for (let i = 0; i < points; i += 2) traffic.wanted.offence('crash', elapsed, { again: 0 });
}

h.position.set(50, roof.maxY + 0.25, 0);
h.speed = 0;
addHeat(26);
assert.deepEqual(step(), []);
primary.keys.up = true;
for (let frame = 0; frame < 24; frame++) step(null, true);
assert.deepEqual(activeIds(), [0, 1]);
primary.keys.up = false;
primary.keys.down = true;
for (let frame = 0; frame < 90; frame++) step(null, true);
assert.equal(h.position.y, roof.maxY + 0.25);
assert.deepEqual(activeIds(), []);
primary.keys.down = false;
primary.keys.up = true;
for (let frame = 0; frame < 30; frame++) step(null, true);
primary.keys.up = false;
assert.deepEqual(activeIds(), [0, 1]);
original.forEach((slot, i) => assert.equal(slots[i], slot));
const exit = primary.enterOrExit();
assert.ok(exit.jump, 'the player should exit while airborne');
primary.setMode(exit.mode);
primary.bailOut(exit.jump);
assert.equal(primary.activeMode, 'person');
assert.equal(h.coasting, true);
assert.deepEqual(step(), []);
primary.setMode('helicopter');
h.craft = 'police';
traffic.policeHeli.taken = true;
traffic.policeHeli.reset();
assert.deepEqual(step(), [0, 1]);
assert.equal(traffic.policeHeli.active, false);
h.craft = 'plane';
assert.deepEqual(step(), []);
h.craft = 'helicopter';
traffic.policeHeli.taken = false;
console.log('T2 passed: rooftop takeoff and landing, bailout, police helicopter, plane');

const sequence = [];
const transitions = [];
for (const slot of slots) {
  let active = slot.active;
  Object.defineProperty(slot, 'active', {
    configurable: true,
    get: () => active,
    set(value) {
      transitions.push([slot.id, value]);
      active = value;
    }
  });
}
for (const [heat, expected] of [[9, []], [16, [0]], [26, [0, 1]], [26, [0, 1]], [16, [0]], [9, []]]) {
  traffic.wanted.clear(elapsed);
  addHeat(heat);
  sequence.push(step());
  assert.deepEqual(sequence.at(-1), expected);
  original.forEach((slot, i) => assert.equal(traffic.policeJets.slots[i], slot));
}
assert.deepEqual(transitions, [[0, true], [1, true], [1, false], [0, false]]);
for (const slot of slots) {
  Object.defineProperty(slot, 'active', { value: slot.active, writable: true });
}
console.log('T3 passed:', JSON.stringify(sequence));

// Leaving an injury scene adds heat inside pursuitTick itself.
traffic.resetPolice();
addHeat(21);
traffic.offence('pedestrian');
assert.deepEqual(step(), [0]);
h.position.z += 90;
assert.equal(traffic.wanted.stars, 4);
assert.deepEqual(step(), [0, 1]);
assert.equal(traffic.wanted.stars, 5);
for (let i = 0; i < 2; i++) {
  traffic.resetPolice();
  assert.deepEqual(activeIds(), []);
}
// Take off beside the police helicopter's home and hover within citation range.
traffic.policeHeli.home = { x: h.position.x + 8, z: h.position.z, y: 0, heading: 0 };
addHeat(16);
assert.deepEqual(step(), [0]);
assert.equal(traffic.policeHeli.active, true);
let citation;
traffic.setNotice((text, seconds, kind) => { if (kind === 'citation') citation = text; });
for (let frame = 0; frame < 60 && !citation; frame++) {
  assert.deepEqual(activeIds(), [0]);
  step();
}
assert.match(citation, /CITATION/);
assert.equal(traffic.wanted.stars, 0);
assert.deepEqual(activeIds(), []);
console.log('T4 passed: escalation 2, resets 0 then 0, fresh pursuit 1, citation 0');

traffic.resetPolice();
const second = new ThirdPersonControllerManager(scene);
second.setMode('helicopter');
second.entities.helicopter.position.set(200, 30, 200);
primary.setMode('car');
primary.entities.car.position.set(-23, 0, 228);
addHeat(16);
assert.equal(second.isFlyingHelicopter(), true);
assert.deepEqual(step(second), []);
assert.ok(traffic.pursuers.length > 0, 'ground chase should dispatch a cruiser');
second.setMode('car');
primary.setMode('helicopter');
assert.deepEqual(step(second), [0]);
console.log('T5 passed: ground chase dispatched, secondary-only flight 0, primary flight 1');
