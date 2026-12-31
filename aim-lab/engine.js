/**
 * RK Aim Lab — Simulation engine
 * Faithful JavaScript port of YourGame.Combat.AutoAimController (AutoAimController.cs).
 *
 * Coordinate convention matches Unity: X = right, Y = up, Z = forward.
 * Yaw is rotation around +Y; yaw 0 points along +Z.
 *
 * Mapping C# -> JS:
 *   Physics.OverlapSphereNonAlloc  -> world.overlapSphere()
 *   Physics.Raycast (obstacleLayer) -> world.raycastObstacles()
 *   Quaternion.LookRotation/RotateTowards -> yawFromDir()/rotateTowards()
 *   Vector3.Slerp                  -> slerpDir()
 *   onTargetChanged / onFireDown / onFireUp -> controller events
 *
 * Pure logic: no DOM, no network, no external dependencies.
 */

export const DEFAULTS = Object.freeze({
  enemyLayer: 8,              // Unity LayerMask bitmask (1 << layerIndex); 8 = layer 3
  obstacleLayer: 256,         // 1 << 8 = layer 8
  maxRange: 60,
  maxAngleDegrees: 35,
  requireLineOfSight: true,
  autoAimEnabled: true,
  lockOn: true,
  assistStrength: 0.6,
  turnSpeedDegrees: 240,
  retargetInterval: 0.12,
  autoFire: false,
  fireAngleTolerance: 3,
  chestHeight: 1.2,
});

export const PRESETS = Object.freeze({
  balanced: { label: 'Balanced', note: 'Default values from AutoAimController.cs', values: { ...DEFAULTS } },
  competitive: {
    label: 'Competitive', note: 'Small cone, gentle pull, manual fire',
    values: { ...DEFAULTS, maxAngleDegrees: 18, assistStrength: 0.35, turnSpeedDegrees: 180, lockOn: false, autoFire: false, retargetInterval: 0.08, fireAngleTolerance: 2 },
  },
  lockon: {
    label: 'Full Lock-On', note: 'Strong tracking + auto fire',
    values: { ...DEFAULTS, maxAngleDegrees: 45, assistStrength: 0.85, turnSpeedDegrees: 320, lockOn: true, autoFire: true, fireAngleTolerance: 4 },
  },
  soft: {
    label: 'Soft Assist', note: 'Raw aim with subtle magnetic pull',
    values: { ...DEFAULTS, maxAngleDegrees: 28, assistStrength: 0.45, turnSpeedDegrees: 240, lockOn: false, autoFire: false },
  },
  off: {
    label: 'No Assist', note: 'Pure manual aiming baseline',
    values: { ...DEFAULTS, autoAimEnabled: false, autoFire: false },
  },
});

const RAD2DEG = 180 / Math.PI;
const DEG2RAD = Math.PI / 180;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const clamp01 = (v) => clamp(v, 0, 1);

export const v3 = (x = 0, y = 0, z = 0) => ({ x, y, z });
const add = (a, b) => v3(a.x + b.x, a.y + b.y, a.z + b.z);
const sub = (a, b) => v3(a.x - b.x, a.y - b.y, a.z - b.z);
const mul = (a, s) => v3(a.x * s, a.y * s, a.z * s);
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const mag = (a) => Math.hypot(a.x, a.y, a.z);
const norm = (a) => { const m = mag(a); return m > 1e-8 ? mul(a, 1 / m) : v3(0, 0, 1); };
const dist = (a, b) => mag(sub(a, b));

export function dirFromYaw(yaw) {
  return v3(Math.sin(yaw), 0, Math.cos(yaw));
}

export function yawFromDir(d) {
  return Math.atan2(d.x, d.z);
}

/** Shortest signed angle difference in degrees, (-180, 180]. */
export function deltaAngleDeg(fromDeg, toDeg) {
  let d = ((toDeg - fromDeg + 180) % 360 + 360) % 360 - 180;
  return d;
}

/** Equivalent of Quaternion.RotateTowards for a yaw angle around +Y. */
export function rotateTowards(fromYaw, toYaw, maxDeltaDeg) {
  const step = deltaAngleDeg(fromYaw * RAD2DEG, toYaw * RAD2DEG) * DEG2RAD;
  const limited = clamp(step, -maxDeltaDeg * DEG2RAD, maxDeltaDeg * DEG2RAD);
  return fromYaw + limited;
}

export function angleDeg(a, b) {
  const d = clamp(dot(norm(a), norm(b)), -1, 1);
  return Math.acos(d) * RAD2DEG;
}

/** Equivalent of Vector3.Slerp for unit directions. */
export function slerpDir(a, b, t) {
  const u = norm(a), v = norm(b);
  const theta = Math.acos(clamp(dot(u, v), -1, 1));
  if (theta < 1e-5) return u;
  const s = Math.sin(theta);
  return norm(add(mul(u, Math.sin((1 - t) * theta) / s), mul(v, Math.sin(t * theta) / s)));
}

/** Segment (origin + dir * length) vs vertical AABB in the XZ plane. Returns hit distance or Infinity. */
export function raycastAabbXZ(origin, dir, maxDist, box) {
  let tmin = 0, tmax = maxDist;
  for (const axis of ['x', 'z']) {
    const o = origin[axis], d = dir[axis];
    const lo = box.center[axis] - box.extents[axis];
    const hi = box.center[axis] + box.extents[axis];
    if (Math.abs(d) < 1e-8) {
      if (o < lo || o > hi) return Infinity;
    } else {
      let t1 = (lo - o) / d, t2 = (hi - o) / d;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return Infinity;
    }
  }
  return tmin;
}

/** Ray vs bounding sphere (used for projectile hit detection on targets). */
export function raycastSphere(origin, dir, maxDist, center, radius) {
  const oc = sub(origin, center);
  const b = dot(oc, dir);
  const c = dot(oc, oc) - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return Infinity;
  const root = Math.sqrt(disc);
  let t = -b - root;
  if (t < 0) t = -b + root;
  return t >= 0 && t <= maxDist ? t : Infinity;
}

/**
 * Port of AutoAimController.Update / AcquireBestTarget / HasLineOfSight /
 * DirectionTo / ApplySoftAssist / SetTarget / SetFiring.
 */
export class AutoAimController {
  constructor(settings = DEFAULTS) {
    this.settings = { ...DEFAULTS, ...settings };
    this.aimPivot = { position: v3(0, 1.6, 0), yaw: 0 };
    this.forwardReference = { yaw: 0 }; // player camera / raw look direction
    this.CurrentTarget = null;
    this._buffer = [];
    this._retargetTimer = 0;
    this._firing = false;
    this.onTargetChanged = null;  // (targetOrNull) => void
    this.onFireDown = null;       // () => void
    this.onFireUp = null;         // () => void
  }

  setEnabled(v) { this.settings.autoAimEnabled = !!v; }
  setLockOn(v) { this.settings.lockOn = !!v; }
  setAssistStrength(v) { this.settings.assistStrength = clamp01(Number(v) || 0); }
  updateSettings(patch) { Object.assign(this.settings, patch); }

  /** aimPivot.position and forwardReference.forward mirrors in the Unity script. */
  get origin() { return this.aimPivot.position; }
  get rawForward() { return dirFromYaw(this.forwardReference.yaw); }
  get pivotForward() { return dirFromYaw(this.aimPivot.yaw); }

  Update(dt, world) {
    const s = this.settings;
    if (!s.autoAimEnabled) {
      this.SetTarget(null);
      this.SetFiring(false);
      return;
    }

    this._retargetTimer -= dt;
    if (this._retargetTimer <= 0) {
      this._retargetTimer = Math.max(0.01, s.retargetInterval);
      this.SetTarget(this.AcquireBestTarget(world), world);
    }

    if (this.CurrentTarget == null) {
      this.SetFiring(false);
      return;
    }

    if (s.lockOn) {
      const aimDir = this.DirectionTo(this.CurrentTarget);
      const desired = yawFromDir(aimDir);
      const step = s.turnSpeedDegrees * dt;
      this.aimPivot.yaw = rotateTowards(this.aimPivot.yaw, desired, step);
    } else {
      // In soft-assist mode the player's look direction is gently pulled toward the target.
      this.aimPivot.yaw = yawFromDir(this.ApplySoftAssist(this.rawForward));
    }

    if (s.autoFire) {
      const angle = angleDeg(this.pivotForward, this.DirectionTo(this.CurrentTarget));
      this.SetFiring(angle <= s.fireAngleTolerance, world);
    } else {
      this.SetFiring(false, world);
    }
  }

  ApplySoftAssist(rawDirection) {
    const s = this.settings;
    if (!s.autoAimEnabled || s.lockOn || this.CurrentTarget == null || mag(rawDirection) < 0.0001)
      return norm(rawDirection);

    const dir = norm(rawDirection);
    const toTarget = this.DirectionTo(this.CurrentTarget);
    const angle = angleDeg(dir, toTarget);
    if (angle > s.maxAngleDegrees) return dir;

    const closeness = 1 - angle / s.maxAngleDegrees;
    const blend = clamp01(s.assistStrength * closeness);
    return slerpDir(dir, toTarget, blend);
  }

  AcquireBestTarget(world) {
    const s = this.settings;
    const origin = this.origin;
    const forward = this.rawForward;
    const cosLimit = Math.cos(s.maxAngleDegrees * DEG2RAD);

    // Physics.OverlapSphereNonAlloc(origin, maxRange, _buffer, enemyLayer)
    this._buffer.length = 0;
    world.overlapSphere(origin, s.maxRange, this._buffer, s.enemyLayer);

    let best = null;
    let bestScore = Infinity;

    for (const col of this._buffer) {
      const t = col.root;
      if (!t || !t.alive || t.id === world.player.rootId) continue;

      const targetPos = col.bounds.center;
      const delta = sub(targetPos, origin);
      const d = mag(delta);
      if (d < 0.01 || d > s.maxRange) continue;

      const dir = mul(delta, 1 / d);
      if (dot(forward, dir) < cosLimit) continue;

      if (s.requireLineOfSight && !this.HasLineOfSight(origin, targetPos, world)) continue;

      // Prefer targets near the crosshair, then closer ones.
      const score = angleDeg(forward, dir) + d * 0.15;
      if (score < bestScore) {
        bestScore = score;
        best = t;
      }
    }
    return best;
  }

  HasLineOfSight(origin, targetPos, world) {
    const s = this.settings;
    const delta = sub(targetPos, origin);
    const d = mag(delta);
    if (d <= 0.01) return true;
    const ray = { origin, dir: mul(delta, 1 / d) };
    return world.raycastObstacles(ray, d - 0.25, s.obstacleLayer) === Infinity;
  }

  DirectionTo(target) {
    // target.position + Vector3.up * chestHeight (approximate chest height)
    const targetPos = add(target.position, v3(0, this.settings.chestHeight, 0));
    return norm(sub(targetPos, this.origin));
  }

  SetTarget(next, world) {
    if (this.CurrentTarget === next) return;
    this.CurrentTarget = next;
    if (this.onTargetChanged) this.onTargetChanged(next, world);
  }

  SetFiring(value, world) {
    if (this._firing === value) return;
    this._firing = value;
    if (value) { if (this.onFireDown) this.onFireDown(world); }
    else { if (this.onFireUp) this.onFireUp(world); }
  }
}

let nextId = 1;
const uid = (prefix) => `${prefix}-${nextId++}`;

function makeEnemy(angleRad, range, world) {
  const pos = v3(Math.sin(angleRad) * range, 0, Math.cos(angleRad) * range);
  const speed = 1.2 + Math.random() * 2.6;
  const strafeDir = Math.random() < 0.5 ? -1 : 1;
  return {
    id: uid('enemy'),
    rootId: null,
    name: `Target ${String(nextId).padStart(2, '0')}`,
    position: pos,
    alive: true,
    hp: 3,
    maxHp: 3,
    radius: 1.15,
    speed,
    strafeDir,
    phase: Math.random() * Math.PI * 2,
    hitFlash: 0,
    layer: 0, // assigned in world depending on settings.enemyLayer
    colliders: [],
  };
}

/** Tactical arena simulation (targets, cover, firing, scoring). */
export class ArenaWorld {
  constructor(settings = DEFAULTS) {
    this.settings = { ...DEFAULTS, ...settings };
    this.player = {
      rootId: 'player',
      position: v3(0, 0, 0),
      eyeHeight: 1.6,
      rawYaw: 0,
      pivotYaw: 0,
      fireCooldown: 0,
    };
    this.enemies = [];
    this.obstacles = this.defaultObstacles();
    this.tracers = [];
    this.impacts = [];
    this.stats = { score: 0, shots: 0, hits: 0, kills: 0, streak: 0, bestStreak: 0 };
    this.events = [];
    this.time = 0;
    this.controller = new AutoAimController(this.settings);
    this.controller.aimPivot.position = v3(0, this.player.eyeHeight, 0);
    this.wireEvents();
    this.reset();
  }

  defaultObstacles() {
    // Each box: x/z center, half-extents, layer index (8 by default = obstacleLayer bit 256)
    return [
      { id: uid('cover'), name: 'Cover A', center: v3(-16, 0, 22), extents: v3(2.2, 0, 7), layerIndex: 8 },
      { id: uid('cover'), name: 'Cover B', center: v3(19, 0, 26), extents: v3(2.2, 0, 8), layerIndex: 8 },
      { id: uid('cover'), name: 'Cover C', center: v3(2, 0, 41), extents: v3(8, 0, 2), layerIndex: 8 },
      { id: uid('cover'), name: 'Cover D', center: v3(-27, 0, -12), extents: v3(6, 0, 2), layerIndex: 8 },
      { id: uid('cover'), name: 'Cover E', center: v3(28, 0, -18), extents: v3(6, 0, 2), layerIndex: 8 },
    ];
  }

  wireEvents() {
    const log = (type, text) => {
      this.events.unshift({ t: this.time, type, text });
      if (this.events.length > 40) this.events.length = 40;
    };
    this.controller.onTargetChanged = (target) => {
      log('target', target ? `onTargetChanged → ${target.name}` : 'onTargetChanged → null');
    };
    this.controller.onFireDown = () => log('fire', 'onFireDown()');
    this.controller.onFireUp = () => log('fire', 'onFireUp()');
  }

  updateSettings(patch) {
    Object.assign(this.settings, patch);
    this.controller.updateSettings(patch);
    this.controller.aimPivot.position = v3(0, this.player.eyeHeight, 0);
    for (const e of this.enemies) this.refreshColliders(e);
  }

  /** Unity LayerMask bitmask -> human-readable layer index for the demo HUD. */
  static maskToLayer(mask) {
    for (let i = 0; i < 32; i++) if ((mask >>> 0) & (1 << i)) return i;
    return 0;
  }

  refreshColliders(e) {
    // 3D bounding sphere center at chest height, matching col.bounds.center in C#
    const center = add(e.position, v3(0, 1.0, 0));
    e.colliders = [{
      root: e,
      bounds: { center, extents: v3(e.radius, 1.0, e.radius) },
      layer: this.settings.enemyLayer,
    }];
  }

  reset() {
    this.enemies.length = 0;
    this.tracers.length = 0;
    this.impacts.length = 0;
    this.stats = { score: 0, shots: 0, hits: 0, kills: 0, streak: 0, bestStreak: 0 };
    this.events.length = 0;
    this.time = 0;
    this.controller._retargetTimer = 0;
    this.controller.SetTarget(null, this);
    this.controller.SetFiring(false, this);
    for (let i = 0; i < 9; i++) this.spawnEnemy();
  }

  spawnEnemy() {
    const angle = Math.random() * Math.PI * 2;
    const range = 12 + Math.random() * Math.max(18, this.settings.maxRange * 0.85);
    const e = makeEnemy(angle, range, this);
    e.rootId = e.id;
    this.refreshColliders(e);
    this.enemies.push(e);
    return e;
  }

  /** Physics.OverlapSphereNonAlloc equivalent against alive enemy colliders. */
  overlapSphere(origin, radius, buffer, layerMask) {
    for (const e of this.enemies) {
      if (!e.alive) continue;
      for (const col of e.colliders) {
        if (((col.layer >>> 0) & (layerMask >>> 0)) === 0) continue;
        // Sphere-sphere overlap approximation (collider radius included)
        if (dist(origin, col.bounds.center) <= radius + e.radius) buffer.push(col);
      }
    }
    return buffer.length;
  }

  /** Physics.Raycast against obstacleLayer only, QueryTriggerInteraction.Ignore. */
  raycastObstacles(ray, maxDist, layerMask) {
    let best = Infinity;
    for (const box of this.obstacles) {
      const bit = 1 << box.layerIndex;
      if (((bit >>> 0) & (layerMask >>> 0)) === 0) continue;
      const d = raycastAabbXZ(ray.origin, ray.dir, maxDist, box);
      if (d < best) best = d;
    }
    return best;
  }

  /** Step simulation. input: { rawYaw, manualFire } */
  step(dt, input = {}) {
    dt = clamp(dt, 0.0001, 0.05);
    this.time += dt;
    const s = this.settings;

    if (typeof input.rawYaw === 'number') this.player.rawYaw = input.rawYaw;
    // Player rig applies raw look first; AutoAimController then rotates/assists aimPivot.
    this.player.pivotYaw = this.player.rawYaw;
    this.controller.forwardReference.yaw = this.player.rawYaw;
    this.controller.aimPivot.yaw = this.player.pivotYaw;
    this.controller.aimPivot.position = v3(this.player.position.x, this.player.eyeHeight, this.player.position.z);

    // Respawn eliminated targets deterministically on the simulation clock
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (!e.alive && e.respawnAt <= this.time) {
        this.enemies.splice(i, 1);
        this.spawnEnemy();
      }
    }

    // Move targets (tactical strafing with soft bounds)
    for (const e of this.enemies) {
      if (!e.alive) continue;
      e.hitFlash = Math.max(0, e.hitFlash - dt * 4);
      const speed = Number.isFinite(e.speed) ? e.speed : 1.8;
      const strafe = Number.isFinite(e.strafeDir) ? e.strafeDir : 1;
      const t = this.time * 0.7 + (Number.isFinite(e.phase) ? e.phase : 0);
      const lateral = strafe * speed * dt;
      const fwd = Math.sin(t) * speed * 0.45 * dt;
      const r = Math.hypot(e.position.x, e.position.z) || 1;
      e.position.x += (-e.position.z / r) * lateral + (e.position.x / r) * fwd;
      e.position.z += (e.position.x / r) * lateral + (e.position.z / r) * fwd;
      const nr = Math.hypot(e.position.x, e.position.z);
      const maxR = Math.max(20, s.maxRange * 1.05);
      if (nr > maxR) { e.position.x *= maxR / nr; e.position.z *= maxR / nr; e.strafeDir *= -1; }
      if (nr < 8) { e.position.x *= 8 / nr; e.position.z *= 8 / nr; e.strafeDir *= -1; }
      this.refreshColliders(e);
    }

    this.controller.Update(dt, this);
    this.player.pivotYaw = this.controller.aimPivot.yaw;

    // Fire: manual trigger OR controller's onFireDown-driven autoFire
    this.player.fireCooldown = Math.max(0, this.player.fireCooldown - dt);
    const wantsFire = !!input.manualFire || this.controller._firing;
    if (wantsFire && this.player.fireCooldown <= 0) {
      this.fire();
      this.player.fireCooldown = 0.14;
    }

    // Decay visual effects
    for (const tr of this.tracers) tr.life -= dt;
    this.tracers = this.tracers.filter((tr) => tr.life > 0);
    for (const im of this.impacts) im.life -= dt;
    this.impacts = this.impacts.filter((im) => im.life > 0);
  }

  fire() {
    const s = this.settings;
    const origin = this.controller.origin;
    const dir = this.controller.pivotForward;
    this.stats.shots++;

    const obstacleDist = s.requireLineOfSight ? this.raycastObstacles({ origin, dir }, s.maxRange, s.obstacleLayer) : Infinity;
    let hitDist = obstacleDist;
    let hitEnemy = null;

    for (const e of this.enemies) {
      if (!e.alive) continue;
      const center = add(e.position, v3(0, 1.0, 0));
      const t = raycastSphere(origin, dir, s.maxRange, center, e.radius + 0.25);
      if (t < hitDist) { hitDist = t; hitEnemy = e; }
    }

    const end = add(origin, mul(dir, Math.min(hitDist, s.maxRange)));
    this.tracers.push({ from: { ...origin }, to: end, life: 0.1, maxLife: 0.1, hit: !!hitEnemy });

    if (hitEnemy) {
      this.stats.hits++;
      hitEnemy.hp--;
      hitEnemy.hitFlash = 1;
      this.impacts.push({ pos: { ...hitEnemy.position }, life: 0.35, maxLife: 0.35, kind: 'hit' });
      if (hitEnemy.hp <= 0) {
        hitEnemy.alive = false;
        hitEnemy.respawnAt = this.time + 0.9;
        this.stats.kills++;
        this.stats.streak++;
        this.stats.bestStreak = Math.max(this.stats.bestStreak, this.stats.streak);
        this.stats.score += 100;
        this.events.unshift({ t: this.time, type: 'kill', text: `${hitEnemy.name} eliminated (+100)` });
      } else {
        this.stats.score += 25;
      }
    } else {
      this.stats.streak = 0;
      if (obstacleDist < Infinity) {
        this.impacts.push({ pos: { x: end.x, y: 0, z: end.z }, life: 0.3, maxLife: 0.3, kind: 'cover' });
      }
    }
    if (this.events.length > 40) this.events.length = 40;
  }

  /** Snapshot for rendering / gizmos (mirrors OnDrawGizmosSelected). */
  gizmoInfo() {
    const c = this.controller;
    const t = c.CurrentTarget;
    let target = null;
    if (t) {
      const aimDir = c.DirectionTo(t);
      target = {
        name: t.name,
        angle: angleDeg(c.rawForward, aimDir),
        distance: dist(add(t.position, v3(0, c.settings.chestHeight, 0)), c.origin),
        aimAngle: angleDeg(c.pivotForward, aimDir),
        los: c.HasLineOfSight(c.origin, add(t.position, v3(0, c.settings.chestHeight, 0)), this),
        hp: t.hp,
      };
    }
    return {
      origin: c.origin,
      rawYaw: this.player.rawYaw,
      pivotYaw: this.player.pivotYaw,
      maxRange: c.settings.maxRange,
      maxAngleDegrees: c.settings.maxAngleDegrees,
      target,
      firing: c._firing,
      enabled: c.settings.autoAimEnabled,
    };
  }
}
