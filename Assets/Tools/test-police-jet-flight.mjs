// Run from the repo root: node native/host/run-node.mjs --test Assets/Tools/test-police-jet-flight.mjs
import assert from 'node:assert/strict';
import { Group, Scene, Vector3 } from 'three/webgpu';
import { createPoliceJets } from '../../Web/js/police-jets.js';
import { setPools } from '../../Web/js/terrain.js';

const scene = new Scene();
scene.matrixWorldAutoUpdate = false;
const group = new Group();
scene.add(group);
const jets = createPoliceJets(group);
const [first, second] = jets.slots;
const meshes = [...group.children];
const target = { heading: 0, position: new Vector3(0, 1, 0) };
const visible = () => group.children.filter(mesh => mesh.visible);
const nose = new Vector3(0, 0, 1);
const bearing = slot => Math.atan2(slot.position.x - target.position.x, slot.position.z - target.position.z);
assert.deepEqual(visible(), []);

setPools({ wet: (x, z) => z > 200 ? { level: 65 } : null });
jets.update(0, target, 5);
for (const slot of jets.slots) assert.ok(slot.position.y > 65 + 20);
jets.reset();
setPools(null);
console.log('T1 passed: spawn also clears the water surface');
assert.equal(first.mesh.geometry, second.mesh.geometry);
assert.equal(first.mesh.material, second.mesh.material);
for (const slot of jets.slots) assert.deepEqual(slot.mesh.scale.toArray(), [0.6, 0.6, 0.6]);

for (const surface of [0, 70]) {
  const roofAt = () => surface;
  jets.update(0, target, 4, roofAt);
  assert.deepEqual(visible(), [first.mesh]);
  jets.update(0, target, 5, roofAt);
  assert.deepEqual(visible(), meshes);
  assert.ok(bearing(first) < 0 && bearing(second) > 0);
  for (const slot of jets.slots) {
    assert.ok(slot.position.y > surface + 20);
    assert.ok(slot.position.distanceTo(target.position) > 250);
    assert.ok(slot.direction.dot(target.position.clone().sub(slot.position).normalize()) > 0.9999);
    assert.ok(slot.previousPosition.equals(slot.position));
  }
  console.log('T1 spawn bearings (degrees):', ...jets.slots.map(slot => (bearing(slot) * 180 / Math.PI).toFixed(1)));
  jets.reset();
}
assert.deepEqual(visible(), []);

function validateStep(slot, before, rotation, dt) {
  assert.ok(slot.previousPosition.equals(before));
  assert.ok(Math.abs(slot.position.distanceTo(before) - dt * 57) < 1e-8);
  // Three.js approximates spherical interpolation with a normalized lerp at small angles.
  assert.ok(slot.mesh.quaternion.angleTo(rotation) <= dt * 1.3 + 1e-5);
  assert.ok(new Vector3().setFromMatrixPosition(slot.mesh.matrixWorld).distanceTo(slot.position) < 1e-8);
  assert.ok(nose.clone().transformDirection(slot.mesh.matrixWorld).distanceTo(slot.direction) < 1e-8);
}

target.position.y = 240;
jets.update(0, target, 5);
const before = first.position.clone();
const rotation = first.mesh.quaternion.clone();
const retiredAt = second.position.clone();
jets.update(1 / 20, target, 4);
assert.deepEqual(visible(), [first.mesh]);
validateStep(first, before, rotation, 1 / 20);
assert.ok(second.position.equals(retiredAt));
target.position.x += 40;
jets.update(0, target, 5);
assert.deepEqual(visible(), meshes);
assert.ok(!second.position.equals(retiredAt));
assert.ok(second.previousPosition.equals(second.position));
console.log('T2 passed: slot 0 advanced continuously through 5 → 4, slot 1 reactivated with fresh motion');

for (const fps of [20, 60]) {
  jets.reset();
  target.position.set(0, 240, 0);
  jets.update(0, target, 4);
  const initialDirection = first.direction.clone();
  target.position.add(new Vector3(110, 100, -30));
  const dt = 1 / fps;
  let closest = Infinity;
  let evaded = false;
  let firstPass = false;
  let secondPass = false;
  for (let frame = 0; frame < 16 * fps; frame++) {
    const before = first.position.clone();
    const rotation = first.mesh.quaternion.clone();
    // Move the helicopter well aside just before the first pass.
    if (!evaded && before.distanceTo(target.position) < 20) {
      const across = new Vector3(-first.direction.z, 0, first.direction.x).normalize();
      target.position.addScaledVector(across, 25);
      evaded = true;
    }
    jets.update(dt, target, 4);
    validateStep(first, before, rotation, dt);
    const distance = first.position.distanceTo(target.position);
    if (evaded) {
      if (distance > closest + 20) {
        assert.ok(closest > 8.8, 'the first pass should miss the helicopter');
        firstPass = true;
      }
      if (firstPass && distance < closest) { secondPass = true; break; }
      closest = Math.min(closest, distance);
    }
    if (frame === fps) {
      assert.ok(first.direction.x > initialDirection.x);
      assert.ok(first.direction.y > initialDirection.y);
      assert.ok(Math.abs(first.direction.z - initialDirection.z) > 0.05);
    }
  }
  assert.ok(firstPass && secondPass, `expected a second approach at ${fps} fps`);
  console.log(`T3 passed at ${fps} fps: bounded 3D flight and a second approach after a miss`);

  jets.reset();
  target.position.set(0, 1.1, 0);
  for (let frame = 0; frame < 15 * fps; frame++) {
    jets.update(dt, target, 4);
    assert.ok(first.position.y > 0, `jet passed below the ground at ${fps} fps`);
  }
  console.log(`T3 passed at ${fps} fps: jet stayed above ground during repeated low passes`);
}

jets.update(1 / 20, target, 3);
const positions = jets.slots.map(slot => slot.position.clone());
jets.update(1 / 20, null, 5);
assert.deepEqual(visible(), []);
assert.deepEqual(group.children, meshes);
for (const [i, slot] of jets.slots.entries()) {
  assert.ok(slot.position.equals(positions[i]));
  assert.equal(slot.previousPosition.lengthSq(), 0);
}
jets.update(0, target, 5);
assert.deepEqual(visible(), meshes);
jets.reset();
assert.deepEqual(visible(), []);
console.log('T4 passed: hidden jets stop moving, reset retires both and later flight reuses meshes');
