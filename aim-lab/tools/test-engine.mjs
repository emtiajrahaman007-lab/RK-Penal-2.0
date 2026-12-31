/** Sanity tests for the engine and Unity exporter (run: node aim-lab/tools/test-engine.mjs). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ArenaWorld, DEFAULTS, angleDeg } from '../engine.js';
import { generateControllerSource, generateUnityPackage } from '../unity-export.js';

const orig = fs.readFileSync(new URL('../assets/AutoAimController.cs', import.meta.url), 'utf8');

// 1. Lock-on acquisition, cone, distance, line-of-sight, fire events
{
  const w = new ArenaWorld();
  w.enemies = [];
  const e = { id: 'e1', rootId: 'e1', name: 'E1', position: { x: 0, y: 0, z: 20 }, alive: true, hp: 3, radius: 1.15, colliders: [] };
  w.refreshColliders(e);
  w.enemies.push(e);
  for (let i = 0; i < 90; i++) w.step(1 / 60, { rawYaw: 0 });
  assert.equal(w.controller.CurrentTarget, e, 'target inside cone should be acquired');
  assert.ok(angleDeg(w.controller.pivotForward, w.controller.DirectionTo(e)) < 5, 'lock-on should converge on target');
  assert.ok(w.events.some((x) => x.text.includes('onTargetChanged → E1')), 'onTargetChanged should fire');

  // Outside the cone should not be acquired
  w.updateSettings({ maxAngleDegrees: 5, lockOn: false });
  w.controller.forwardReference.yaw = 0.6;
  w.step(1 / 60, { rawYaw: 0.6 });
  assert.equal(w.controller.AcquireBestTarget(w), null, 'target outside cone must be ignored');
}

// 2. Line of sight blocking by obstacleLayer
{
  const w = new ArenaWorld({ maxAngleDegrees: 89 });
  w.enemies = [];
  w.obstacles = [{ id: 'wall', center: { x: 0, y: 0, z: 10 }, extents: { x: 4, y: 0, z: 1 }, layerIndex: 8 }];
  const e = { id: 'e2', rootId: 'e2', name: 'E2', position: { x: 0, y: 0, z: 20 }, alive: true, hp: 3, radius: 1.15, colliders: [] };
  w.refreshColliders(e);
  w.enemies.push(e);
  assert.equal(w.controller.HasLineOfSight(w.controller.origin, e.colliders[0].bounds.center, w), false, 'cover should block LOS');
  w.updateSettings({ requireLineOfSight: false });
  assert.equal(w.controller.AcquireBestTarget(w), e, 'LOS disabled should acquire target');
  w.updateSettings({ requireLineOfSight: true, obstacleLayer: 0 });
  assert.equal(w.controller.AcquireBestTarget(w), e, 'different obstacleLayer should not block');
}

// 3. Soft assist pull & auto-fire events
{
  const w = new ArenaWorld({ lockOn: false, assistStrength: 0.5, maxAngleDegrees: 40 });
  w.enemies = [];
  const e = { id: 'e3', rootId: 'e3', name: 'E3', position: { x: 0, y: 0, z: 20 }, alive: true, hp: 3, radius: 1.15, colliders: [] };
  w.refreshColliders(e);
  w.enemies.push(e);
  w.step(1 / 60, { rawYaw: 0 });
  const assisted = w.controller.ApplySoftAssist({ x: Math.sin(0.3), y: 0, z: Math.cos(0.3) });
  const assistedYaw = Math.atan2(assisted.x, assisted.z);
  assert.ok(assistedYaw < 0.3 && assistedYaw > 0, 'soft assist should pull toward target without snapping');
  w.updateSettings({ autoFire: true, turnSpeedDegrees: 720 });
  for (let i = 0; i < 30; i++) w.step(1 / 60, { rawYaw: 0 });
  assert.ok(w.events.some((x) => x.text === 'onFireDown()'), 'auto-fire should raise onFireDown');
  assert.ok(w.stats.shots > 0, 'auto-fire should shoot');
}

// 4. Unity source patching & .unitypackage generation
{
  const src = generateControllerSource({ ...DEFAULTS, maxRange: 42, maxAngleDegrees: 19, assistStrength: 0.25, enemyLayer: 64 }, orig);
  assert.match(src, /private float maxRange = 42f;/);
  assert.match(src, /private float maxAngleDegrees = 19f;/);
  assert.match(src, /private float assistStrength = 0\.25f;/);
  assert.match(src, /private LayerMask enemyLayer = 1 << 6;/);
  const pkg = await generateUnityPackage(DEFAULTS, orig);
  assert.ok(pkg.length > 1000, 'package should contain data');
  assert.equal(pkg[0], 0x1f, 'package should be gzip');
  assert.equal(pkg[1], 0x8b);
}

// 5. Every DOM id referenced in app.js exists in index.html
{
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const app = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  const ids = new Set([...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]));
  const used = new Set([...app.matchAll(/\$\('([^']+)'\)/g)].map((m) => m[1]));
  const missing = [...used].filter((id) => !ids.has(id));
  assert.deepEqual(missing, [], 'missing DOM ids: ' + missing.join(', '));
}

console.log('All RK Aim Lab engine & export tests passed.');
