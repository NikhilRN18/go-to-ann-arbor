// Run from the repo root: node native/host/run-node.mjs --test Assets/Tools/test-police-jet-contact.mjs
import assert from 'node:assert/strict';
import { Group, MathUtils, Scene, Vector3 } from 'three/webgpu';
import { ThirdPersonControllerManager } from '../../Web/js/controllers.js';
import { createPoliceJets } from '../../Web/js/police-jets.js';
import { createTrafficSystem } from '../../Web/js/traffic.js';

MathUtils.seededRandom(498);
Math.random = () => MathUtils.seededRandom();
const scene = new Scene();
const jets = createPoliceJets(new Group());
const [jet] = jets.slots;
const target = { heading: 0, position: new Vector3(0, 150, 0) };
const start = new Vector3();

function placeJet(slot, x, y, z) {
  slot.position.set(x, y, z);
  slot.mesh.quaternion.identity();
}

function contact(dt, previous, current, jetZ = 0) {
  jets.reset();
  target.position.copy(current);
  jets.update(0, target, 4);
  placeJet(jet, 0, 150, jetZ);
  return jets.update(dt, target, 4, null, previous);
}

for (const fps of [20, 60]) {
  const dt = 1 / fps;
  assert.equal(contact(0, start.set(-30, 150, 0), new Vector3(30, 150, 0)), true);
  assert.equal(contact(dt, start.set(-30, 150, 0), new Vector3(30, 150, 0), -57 * dt / 2), true);
  assert.equal(contact(dt, start.set(0, 150, 57 * dt), new Vector3(0, 150, 2 * 57 * dt)), true);
  assert.equal(contact(0, start.set(0, 150, 0), new Vector3(0, 150, 0)), true);
  assert.equal(contact(0, start.set(0, 158.7, 0), new Vector3(0, 158.7, 0)), true);
  assert.equal(contact(0, start.set(0, 158.9, 0), new Vector3(0, 158.9, 0)), false);
  assert.equal(contact(dt, start.set(-30, 170, 0), new Vector3(30, 170, 0)), false);
  console.log(`T1 passed at ${fps} fps: fast crossings, zero relative motion, and altitude-separated miss`);
}

const cm = new ThirdPersonControllerManager(scene);
cm.setMode('helicopter');
const h = cm.getActiveEntity();
const dt = 1 / 32;
const destination = new Vector3(-23, 150, 228);
h.position.copy(destination).add(new Vector3(-60, 0, 0));
cm.updateHelicopter(dt, 0);
const teleportOrigin = h.position.clone();
cm.teleportActiveTo(destination.x, destination.z, 0, destination.y);
assert.ok(h.position.equals(destination));
assert.ok(h.previousFlightPosition.equals(destination));
jets.reset();
jets.update(0, h, 4);
placeJet(jet, destination.x - 30, destination.y, destination.z);
assert.equal(jets.update(dt, h, 4, null, h.previousFlightPosition), false);
assert.equal(jets.update(0, h, 4, null, teleportOrigin), true, 'control sweep would have crossed the jet');

jets.update(0, h, 4);
const spawn = jet.position.clone();
jets.reset();
// Reflect the spawn through the helicopter so a sweep from the old slot position would hit.
jet.position.copy(h.position).multiplyScalar(2).sub(spawn);
assert.ok(jet.position.clone().lerp(spawn, 0.5).distanceTo(h.position) < 1e-8);
assert.equal(jets.update(dt, h, 4, null, h.previousFlightPosition), false, 'reuse starts at the new spawn point');
assert.ok(jet.previousPosition.equals(spawn));
h.speed = 70;
cm.updateHelicopter(dt, dt);
assert.ok(h.previousFlightPosition.equals(destination));
assert.ok(h.position.z > destination.z);
const offset = 8.79;
const midpoint = h.position.clone().lerp(h.previousFlightPosition, 0.5);
placeJet(jet, midpoint.x + offset, midpoint.y, midpoint.z);
assert.equal(jets.update(0, h, 4, null, h.previousFlightPosition), true, 'actual movement after teleport can collide');
console.log('T2 passed: teleport and slot reuse skip discontinuities, post-teleport flight still hits');

const traffic = createTrafficSystem(scene, [], [], []);
let elapsed = 0;
const step = (previous, second = null) => {
  elapsed += dt;
  return traffic.update(dt, elapsed, h.position, h, 'helicopter', null, null,
    second, second ? 'helicopter' : null, true, null, previous);
};
function addCrashes(count) {
  for (let i = 0; i < count; i++) traffic.wanted.offence('crash', elapsed, { again: 0 });
}
function setStars(stars) {
  traffic.resetPolice();
  addCrashes(stars === 5 ? 13 : 8);
  assert.equal(traffic.wanted.stars, stars);
}

const slots = traffic.policeJets.slots;
const meshes = slots.map(slot => slot.mesh);
function expectCleanPursuit() {
  assert.equal(traffic.wanted.stars, 0);
  assert.equal(traffic.wanted.heat, 0);
  assert.equal(traffic.wanted.size, 0);
  assert.equal(traffic.pursuers.length, 0);
  for (const slot of slots) {
    assert.equal(slot.active, false);
    assert.equal(slot.mesh.visible, false);
    assert.equal(slot.previousPosition.lengthSq(), 0);
  }
}

function verifyFreshPursuit(ending) {
  expectCleanPursuit();
  const retiredPositions = slots.map(slot => slot.position.clone());
  // Observe new motion in a different part of the map without changing the pursuit state.
  h.position.x += 500;
  for (const [crashes, stars, ids] of [[8, 4, [0]], [5, 5, [0, 1]]]) {
    addCrashes(crashes);
    assert.equal(step(h.position), false);
    assert.equal(traffic.wanted.stars, stars);
    assert.deepEqual(slots.filter(slot => slot.active).map(slot => slot.id), ids);
    for (const slot of slots) assert.equal(slot.mesh, meshes[slot.id]);
    for (const id of ids) {
      assert.ok(slots[id].mesh.visible);
      assert.ok(slots[id].previousPosition.distanceTo(h.position) >= 250);
      assert.ok(slots[id].position.distanceTo(retiredPositions[id]) > 100);
    }
  }
  console.log(`Restart after ${ending}: same meshes, fresh motion, slots [0] then [0, 1]`);
}
h.position.copy(destination);
h.speed = 0;
traffic.policeHeli.home = { x: h.position.x + 8, z: h.position.z, y: 0, heading: 0 };
let citation;
traffic.setNotice((text, seconds, kind) => { if (kind === 'citation') citation = text; });
setStars(4);
let citationFrame = 0;
while (!citation && citationFrame < 100) {
  assert.equal(step(), false);
  citationFrame++;
}
assert.match(citation, /CITATION/);

setStars(4);
citation = null;
for (let frame = 1; frame < citationFrame; frame++) assert.equal(step(h.position), false);
assert.equal(citation, null);
const [first, secondJet] = traffic.policeJets.slots;
assert.ok(first.active);
placeJet(first, h.position.x, h.position.y, h.position.z);
assert.equal(step(h.position), false);
assert.match(citation, /CITATION/);
assert.equal(traffic.wanted.stars, 0);
assert.ok(h.position.equals(destination));
assert.ok(traffic.policeJets.slots.every(slot => !slot.mesh.visible));
console.log('T3 passed: citation suppressed a contact and left the helicopter in place');

setStars(5);
assert.equal(step(h.position), false);
for (const slot of traffic.policeJets.slots) placeJet(slot, h.position.x, h.position.y, h.position.z);
const secondJetPosition = secondJet.position.clone();
assert.equal(step(h.position), true);
assert.ok(secondJet.position.equals(secondJetPosition), 'testing stops before advancing the second jet');
assert.ok(traffic.policeJets.slots.every(slot => !slot.mesh.visible));
traffic.resetPolice();
assert.equal(step(h.position), false);
console.log('T4 traffic passed: two overlapping jets returned one hit and retired immediately');

setStars(4);
assert.equal(step(h.position), false);
const secondPlayer = { position: h.position.clone().add(new Vector3(100, 0, 0)), heading: 0, speed: 0 };
placeJet(first, secondPlayer.position.x, secondPlayer.position.y, secondPlayer.position.z);
assert.equal(step(h.position, secondPlayer), false);
placeJet(first, h.position.x, h.position.y, h.position.z);
assert.equal(step(h.position, secondPlayer), true);
console.log('T5 traffic passed: only the primary helicopter can trigger contact');

// A collision is followed by the police reset used by main.js.
traffic.resetPolice();
verifyFreshPursuit('collision');
traffic.resetPolice();
verifyFreshPursuit('police reset');

h.position.copy(destination);
traffic.policeHeli.home = { x: h.position.x + 8, z: h.position.z, y: 0, heading: 0 };
setStars(4);
citation = null;
for (let frame = 0; frame < 100 && !citation; frame++) assert.equal(step(h.position), false);
assert.match(citation, /CITATION/);
// Wait out the citation grace period without calling resetPolice.
for (let frame = 0; frame < 6.25 / dt; frame++) assert.equal(step(h.position), false);
verifyFreshPursuit('citation');
