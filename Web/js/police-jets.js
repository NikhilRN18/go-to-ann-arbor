import * as THREE from 'three/webgpu';
import { jetGeometry } from './planes.js';
import { groundHeight, riverDepth, waterLevel } from './terrain.js';

const SPEED = 95; // m/s
const TURN_RATE = 1.3; // radians/s
const SPAWN_DISTANCE = 260;
const SPAWN_ANGLE = 0.55;
const SPAWN_CLEARANCE = 25;
const LOW_FLIGHT_CLEARANCE = 8;
const NOSE = new THREE.Vector3(0, 0, 1);

function surfaceHeight(x, z) {
  const water = riverDepth(x, z) > 0.08 ? waterLevel(x, z) : null;
  return Math.max(groundHeight(x, z), water ?? -Infinity);
}

export function createPoliceJets(group) {
  const geometry = jetGeometry();
  const material = new THREE.MeshStandardNodeMaterial({ color: 0x284c7c, roughness: 0.55, metalness: 0.2 });
  const slots = [0, 1].map((id) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `PoliceJet${id + 1}`;
    mesh.visible = false;
    group.add(mesh);
    return { id, active: false, mesh, position: mesh.position, previousPosition: new THREE.Vector3(), direction: NOSE.clone() };
  });
  const toward = new THREE.Vector3();
  const aim = new THREE.Quaternion();
  const angles = new THREE.Euler(0, 0, 0, 'YXZ');

  function faceTarget(position, target, minimumY = -Infinity) {
    toward.subVectors(target, position);
    toward.y = Math.max(target.y, minimumY) - position.y;
    if (toward.lengthSq() < 1e-8) return false;
    angles.set(-Math.atan2(toward.y, Math.hypot(toward.x, toward.z)), Math.atan2(toward.x, toward.z), 0);
    aim.setFromEuler(angles);
    return true;
  }

  function reconcile(target, stars, roofAt) {
    for (const slot of slots) {
      const active = Boolean(target) && stars >= 4 + slot.id;
      if (slot.active === active) continue;
      slot.active = slot.mesh.visible = active;
      if (!active) {
        slot.previousPosition.set(0, 0, 0);
        continue;
      }

      const bearing = target.heading + (slot.id === 0 ? -SPAWN_ANGLE : SPAWN_ANGLE);
      const x = target.position.x + Math.sin(bearing) * SPAWN_DISTANCE;
      const z = target.position.z + Math.cos(bearing) * SPAWN_DISTANCE;
      const surface = Math.max(surfaceHeight(x, z), roofAt?.(x, z) ?? -Infinity);
      slot.position.set(x, Math.max(target.position.y, surface) + SPAWN_CLEARANCE, z);
      slot.previousPosition.copy(slot.position);
      faceTarget(slot.position, target.position);
      slot.mesh.quaternion.copy(aim);
      slot.direction.copy(NOSE).applyQuaternion(aim);
    }
  }

  function update(dt, target, stars, roofAt) {
    reconcile(target, stars, roofAt);
    for (const slot of slots) {
      if (!slot.active) continue;
      slot.previousPosition.copy(slot.position);
      // Leave room to level out when a pass carries the jet beyond a low-hovering helicopter.
      const minimumY = surfaceHeight(slot.position.x, slot.position.z) + LOW_FLIGHT_CLEARANCE;
      if (faceTarget(slot.position, target.position, minimumY)) slot.mesh.quaternion.rotateTowards(aim, TURN_RATE * dt);
      slot.direction.copy(NOSE).applyQuaternion(slot.mesh.quaternion);
      slot.position.addScaledVector(slot.direction, SPEED * dt);
      slot.mesh.updateWorldMatrix(true, false);
    }
  }

  return { slots, update, reset: () => reconcile(null, 0) };
}
