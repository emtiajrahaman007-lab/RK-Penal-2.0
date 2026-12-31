import { ArenaWorld, DEFAULTS, PRESETS, dirFromYaw, yawFromDir, raycastAabbXZ } from './engine.js';
import { generateControllerSource, generateUnityPackage } from './unity-export.js';

const STORAGE_KEY = 'rk-aim-lab-settings-v1';
const $ = (id) => document.getElementById(id);

const SLIDERS = [
  { key: 'maxRange', label: 'Max Range', field: 'maxRange', min: 10, max: 110, step: 1, unit: 'm' },
  { key: 'maxAngleDegrees', label: 'Max Aim Cone', field: 'maxAngleDegrees', min: 1, max: 89, step: 1, unit: '°' },
  { key: 'assistStrength', label: 'Assist Strength', field: 'assistStrength', min: 0, max: 1, step: 0.05, unit: '' },
  { key: 'turnSpeedDegrees', label: 'Turn Speed', field: 'turnSpeedDegrees', min: 30, max: 720, step: 10, unit: '°/s' },
  { key: 'retargetInterval', label: 'Retarget Interval', field: 'retargetInterval', min: 0.02, max: 0.5, step: 0.01, unit: 's' },
  { key: 'fireAngleTolerance', label: 'Fire Tolerance', field: 'fireAngleTolerance', min: 0.5, max: 15, step: 0.5, unit: '°' },
  { key: 'enemyLayerIndex', label: 'Enemy Layer', field: 'enemyLayer', min: 0, max: 31, step: 1, unit: '', layer: true },
  { key: 'obstacleLayerIndex', label: 'Obstacle Layer', field: 'obstacleLayer', min: 0, max: 31, step: 1, unit: '', layer: true },
];

const SWITCHES = [
  { key: 'autoAimEnabled', label: 'Auto Aim Enabled', field: 'autoAimEnabled' },
  { key: 'lockOn', label: 'Lock-On (else Soft Assist)', field: 'lockOn' },
  { key: 'requireLineOfSight', label: 'Require Line of Sight', field: 'requireLineOfSight' },
  { key: 'autoFire', label: 'Auto Fire', field: 'autoFire' },
];

function loadSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (saved && typeof saved === 'object') return { ...DEFAULTS, ...saved };
  } catch { /* ignore corrupt storage */ }
  return { ...DEFAULTS };
}

const settings = loadSettings();
const world = new ArenaWorld(settings);
const canvas = $('arena');
const ctx = canvas.getContext('2d');

let paused = false;
let pointerYaw = 0;
let mouseFire = false;
let keyFire = false;
let touchFire = false;
let originalSource = '';
let deferredPrompt = null;
let lastEventSignature = '';
let w = 1, h = 1, dpr = 1;

function saveSettings() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)); } catch { /* private mode */ }
}

function applySettings() {
  world.updateSettings(settings);
  saveSettings();
  syncControls();
  updateCodePreview();
}

function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), 2200);
}

/* ----------------------------- Settings UI ----------------------------- */

function buildControls() {
  const container = $('controls');
  container.innerHTML = '';
  for (const s of SLIDERS) {
    const row = document.createElement('div');
    row.className = 'ctrl';
    const val = s.layer
      ? `Layer ${Math.round(Math.log2(Math.max(1, settings[s.field])))}`
      : formatValue(settings[s.field], s);
    row.innerHTML = `
      <div class="ctrl-top">
        <div><span class="ctrl-label">${s.label}</span><span class="ctrl-field">${s.field}</span></div>
        <span class="ctrl-val" data-val="${s.key}">${val}</span>
      </div>
      <input type="range" data-slider="${s.key}" min="${s.min}" max="${s.max}" step="${s.step}" value="${sliderValue(s)}" />
    `;
    container.appendChild(row);
    row.querySelector('input').addEventListener('input', (e) => {
      const num = Number(e.target.value);
      settings[s.field] = s.layer ? (1 << num) : num;
      row.querySelector('[data-val]').textContent = s.layer ? `Layer ${num}` : formatValue(num, s);
      applySettings();
      markPreset(null);
    });
  }
  for (const sw of SWITCHES) {
    const row = document.createElement('label');
    row.className = 'switch-row';
    row.innerHTML = `
      <span class="ctrl-label">${sw.label} <span class="ctrl-field">${sw.field}</span></span>
      <span class="switch"><input type="checkbox" data-switch="${sw.key}" ${settings[sw.key] ? 'checked' : ''} /><span class="slider"></span></span>
    `;
    container.appendChild(row);
    row.querySelector('input').addEventListener('change', (e) => {
      settings[sw.key] = e.target.checked;
      applySettings();
      markPreset(null);
    });
  }
}

function formatValue(v, s) {
  const n = Number(v);
  return `${Number.isInteger(n) ? n : n.toFixed(2).replace(/0$/, '')}${s.unit}`;
}

function sliderValue(s) {
  return s.layer ? Math.round(Math.log2(Math.max(1, settings[s.field]))) : settings[s.field];
}

function syncControls() {
  for (const s of SLIDERS) {
    const el = document.querySelector(`[data-slider="${s.key}"]`);
    if (el) el.value = sliderValue(s);
    const lbl = document.querySelector(`[data-val="${s.key}"]`);
    if (lbl) lbl.textContent = s.layer
      ? `Layer ${Math.round(Math.log2(Math.max(1, settings[s.field])))}`
      : formatValue(settings[s.field], s);
  }
  for (const sw of SWITCHES) {
    const el = document.querySelector(`[data-switch="${sw.key}"]`);
    if (el) el.checked = !!settings[sw.key];
  }
  $('qEnabled').classList.toggle('active', !!settings.autoAimEnabled);
  $('qEnabled').textContent = `Assist: ${settings.autoAimEnabled ? 'ON' : 'OFF'}`;
  $('qLock').classList.toggle('active', !!settings.lockOn);
  $('qLock').textContent = settings.lockOn ? 'Lock-On' : 'Soft Assist';
  $('qAutoFire').classList.toggle('active', !!settings.autoFire);
  $('qAutoFire').textContent = `Auto-Fire: ${settings.autoFire ? 'ON' : 'OFF'}`;
  $('qLos').classList.toggle('active', !!settings.requireLineOfSight);
  $('qLos').textContent = `Line of Sight: ${settings.requireLineOfSight ? 'ON' : 'OFF'}`;
}

function buildPresets() {
  const wrap = $('presets');
  wrap.innerHTML = '';
  for (const [id, preset] of Object.entries(PRESETS)) {
    const b = document.createElement('button');
    b.className = 'preset-btn';
    b.dataset.preset = id;
    b.textContent = preset.label;
    b.title = preset.note;
    b.addEventListener('click', () => {
      Object.assign(settings, preset.values);
      applySettings();
      markPreset(id);
      toast(`${preset.label} preset applied`);
    });
    wrap.appendChild(b);
  }
}

function markPreset(id) {
  document.querySelectorAll('.preset-btn').forEach((b) => b.classList.toggle('active', b.dataset.preset === id));
}

function toggleField(field, label) {
  settings[field] = !settings[field];
  applySettings();
  markPreset(null);
  toast(`${label}: ${settings[field] ? 'ON' : 'OFF'}`);
}

/* ----------------------------- Rendering ----------------------------- */

function resize() {
  const rect = canvas.parentElement.getBoundingClientRect();
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  w = Math.max(1, rect.width);
  h = Math.max(1, rect.height);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

const getScale = () => Math.min(w, h) * 0.43 / Math.max(10, settings.maxRange);
const toScreenX = (x, scale) => w / 2 + x * scale;
const toScreenY = (z, scale) => h / 2 - z * scale;

function draw() {
  const scale = getScale();
  const cx = w / 2, cy = h / 2;
  ctx.clearRect(0, 0, w, h);

  // Background gradient + tactical grid
  const bg = ctx.createRadialGradient(cx, cy, 10, cx, cy, Math.max(w, h) * 0.75);
  bg.addColorStop(0, '#0d1b2a');
  bg.addColorStop(1, '#050a11');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const gridStep = 10 * scale;
  ctx.strokeStyle = 'rgba(82, 120, 160, 0.10)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = cx % gridStep; x < w; x += gridStep) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
  for (let y = cy % gridStep; y < h; y += gridStep) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
  ctx.stroke();

  // Range rings (mirrors Gizmos.DrawWireSphere)
  ctx.strokeStyle = 'rgba(0, 229, 160, 0.13)';
  ctx.setLineDash([4, 6]);
  for (const r of [settings.maxRange / 2, settings.maxRange]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r * scale, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Aim cone gizmo (mirrors OnDrawGizmosSelected cone rays + filled wedge)
  const half = settings.maxAngleDegrees * Math.PI / 180;
  const centerAngle = pointerYaw - Math.PI / 2;
  const radius = settings.maxRange * scale;
  ctx.fillStyle = settings.autoAimEnabled ? 'rgba(56, 189, 248, 0.075)' : 'rgba(120, 140, 160, 0.04)';
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, radius, centerAngle - half, centerAngle + half);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = settings.autoAimEnabled ? 'rgba(56, 189, 248, 0.42)' : 'rgba(120, 140, 160, 0.2)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = centerAngle - half + (2 * half * i) / 7;
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius);
  }
  ctx.stroke();

  // Obstacles (obstacleLayer colliders)
  for (const box of world.obstacles) {
    const bx = toScreenX(box.center.x - box.extents.x, scale);
    const by = toScreenY(box.center.z + box.extents.z, scale);
    const bw = box.extents.x * 2 * scale;
    const bh = box.extents.z * 2 * scale;
    ctx.fillStyle = '#1b2a3d';
    ctx.strokeStyle = '#476284';
    ctx.lineWidth = 1.5;
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeRect(bx, by, bw, bh);
    ctx.strokeStyle = 'rgba(71, 98, 132, .45)';
    ctx.beginPath();
    for (let x = bx - bh; x < bx + bw; x += 10) {
      ctx.moveTo(Math.max(bx, x), Math.max(by, by + (bx - x)));
      ctx.lineTo(Math.min(bx + bw, x + bh), Math.min(by + bh, by + bh + (Math.min(bx + bw, x + bh) - (x + bh))));
    }
    ctx.stroke();
  }

  // Enemies
  const current = world.controller.CurrentTarget;
  for (const e of world.enemies) {
    if (!e.alive) continue;
    const sx = toScreenX(e.position.x, scale);
    const sy = toScreenY(e.position.z, scale);
    const r = Math.max(7, e.radius * scale);
    const isTarget = e === current;

    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fillStyle = e.hitFlash > 0 ? '#ffffff' : (isTarget ? 'rgba(251, 113, 133, .85)' : 'rgba(220, 70, 95, .55)');
    ctx.fill();
    ctx.strokeStyle = isTarget ? '#fecdd3' : '#fb7185';
    ctx.lineWidth = isTarget ? 2 : 1;
    ctx.stroke();

    // HP arc
    ctx.beginPath();
    ctx.arc(sx, sy, r + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (e.hp / e.maxHp));
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2;
    ctx.stroke();

    if (isTarget) {
      // Red lock line from origin (Gizmos.DrawLine) + corner brackets
      ctx.save();
      ctx.setLineDash([6, 5]);
      ctx.strokeStyle = 'rgba(251, 113, 133, 0.7)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(sx, sy);
      ctx.stroke();
      ctx.restore();

      const b = r + 10;
      ctx.strokeStyle = '#fb7185';
      ctx.lineWidth = 2;
      for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        ctx.beginPath();
        ctx.moveTo(sx + dx * b, sy + dy * (b - 6));
        ctx.lineTo(sx + dx * b, sy + dy * b);
        ctx.lineTo(sx + dx * (b - 6), sy + dy * b);
        ctx.stroke();
      }
    }

    ctx.font = '10px ui-monospace, monospace';
    ctx.fillStyle = isTarget ? '#ffe4e6' : 'rgba(230, 237, 247, .6)';
    ctx.textAlign = 'center';
    ctx.fillText(e.name, sx, sy - r - 10);
  }

  // Tracers & impacts
  for (const tr of world.tracers) {
    const alpha = Math.max(0, tr.life / tr.maxLife);
    ctx.strokeStyle = tr.hit ? `rgba(251, 191, 36, ${alpha})` : `rgba(125, 211, 252, ${alpha})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(toScreenX(tr.from.x, scale), toScreenY(tr.from.z, scale));
    ctx.lineTo(toScreenX(tr.to.x, scale), toScreenY(tr.to.z, scale));
    ctx.stroke();
  }
  for (const im of world.impacts) {
    const p = 1 - im.life / im.maxLife;
    ctx.strokeStyle = im.kind === 'hit'
      ? `rgba(251, 191, 36, ${1 - p})`
      : `rgba(148, 163, 184, ${1 - p})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(toScreenX(im.pos.x, scale), toScreenY(im.pos.z, scale), 5 + p * 18, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Player / turret
  const aimAngle = world.player.pivotYaw - Math.PI / 2;
  const aimDir = dirFromYaw(world.player.pivotYaw);
  const obstacleDist = world.raycastObstacles({ origin: { x: 0, y: 1.6, z: 0 }, dir: aimDir }, settings.maxRange, settings.obstacleLayer);
  const lineLen = Math.min(obstacleDist, settings.maxRange) * scale;
  ctx.strokeStyle = world.controller._firing ? 'rgba(251, 191, 36, .95)' : 'rgba(0, 229, 160, .8)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(aimAngle) * lineLen, cy + Math.sin(aimAngle) * lineLen);
  ctx.stroke();

  // Player crosshair triangle
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(aimAngle + Math.PI / 2);
  ctx.beginPath();
  ctx.moveTo(0, -13);
  ctx.lineTo(9, 10);
  ctx.lineTo(0, 5);
  ctx.lineTo(-9, 10);
  ctx.closePath();
  ctx.fillStyle = '#00e5a0';
  ctx.shadowColor = '#00e5a0';
  ctx.shadowBlur = 12;
  ctx.fill();
  ctx.restore();

  ctx.beginPath();
  ctx.arc(cx, cy, 17, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(0, 229, 160, 0.5)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

/* ----------------------------- HUD / Stats ----------------------------- */

function updateHud() {
  const st = world.stats;
  $('statScore').textContent = st.score;
  $('statHits').textContent = `${st.hits} / ${st.shots}`;
  $('statAcc').textContent = `${st.shots ? Math.round((st.hits / st.shots) * 100) : 0}%`;
  $('statKills').textContent = st.kills;

  const g = world.gizmoInfo();
  const t = g.target;
  $('targetName').textContent = t ? t.name : '—';
  $('targetHp').textContent = t ? `${t.hp}/3` : '';
  $('targetAngle').textContent = t ? `${t.angle.toFixed(1)}°` : '—';
  $('targetDist').textContent = t ? `${t.distance.toFixed(1)} m` : '—';
  const los = $('targetLos');
  los.textContent = t ? (t.los ? 'CLEAR' : 'BLOCKED') : '—';
  los.className = t && !t.los ? 'bad' : 'good';

  const sig = world.events.length + ':' + (world.events[0]?.text || '');
  if (sig !== lastEventSignature) {
    lastEventSignature = sig;
    $('eventLog').innerHTML = world.events.map((ev) =>
      `<div class="event-line ${ev.type}"><span class="t">${ev.t.toFixed(1)}s</span>${escapeHtml(ev.text)}</div>`
    ).join('');
  }
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ----------------------------- Export ----------------------------- */

async function loadOriginalSource() {
  try {
    const res = await fetch('./assets/AutoAimController.cs');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    originalSource = await res.text();
    updateCodePreview();
  } catch (err) {
    console.warn('Could not load original C# source:', err);
    $('codePreview').textContent = '// Source unavailable — reload the app.';
  }
}

function updateCodePreview() {
  if (!originalSource) return;
  const src = generateControllerSource(settings, originalSource);
  const start = src.indexOf('[Header("Target Detection")]');
  const end = src.indexOf('public Transform CurrentTarget');
  $('codePreview').textContent = src.slice(start >= 0 ? start : 0, end > start ? end : 1200).trim();
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

async function exportScript() {
  if (!originalSource) return toast('Source still loading — try again');
  const src = generateControllerSource(settings, originalSource);
  download(new Blob([src], { type: 'text/plain;charset=utf-8' }), 'AutoAimController.cs');
  toast('AutoAimController.cs downloaded');
}

async function exportPackage() {
  if (!originalSource) return toast('Source still loading — try again');
  const btn = $('downloadPackage');
  const old = btn.textContent;
  btn.textContent = 'Building .unitypackage…';
  btn.disabled = true;
  try {
    const bytes = await generateUnityPackage(settings, originalSource);
    download(new Blob([bytes], { type: 'application/gzip' }), 'RK-AimLab.unitypackage');
    toast('.unitypackage downloaded — import in Unity');
  } catch (err) {
    toast(err.message || 'Export failed');
  } finally {
    btn.textContent = old;
    btn.disabled = false;
  }
}

/* ----------------------------- Input ----------------------------- */

function pointerToYaw(e) {
  const rect = canvas.getBoundingClientRect();
  const dx = e.clientX - rect.left - rect.width / 2;
  const dy = e.clientY - rect.top - rect.height / 2;
  return Math.atan2(dx, -dy);
}

function bindInput() {
  const wrap = $('arenaWrap');
  wrap.addEventListener('contextmenu', (e) => e.preventDefault());

  wrap.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    pointerYaw = pointerToYaw(e);
    if (e.pointerType === 'mouse') mouseFire = true;
    if (wrap.setPointerCapture) try { wrap.setPointerCapture(e.pointerId); } catch { /* noop */ }
  });
  wrap.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' || e.buttons > 0) pointerYaw = pointerToYaw(e);
  });
  const stopFire = (e) => { if (e.pointerType === 'mouse') mouseFire = false; };
  wrap.addEventListener('pointerup', stopFire);
  wrap.addEventListener('pointercancel', stopFire);

  const fireBtn = $('fireBtn');
  fireBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    touchFire = true;
    if (fireBtn.setPointerCapture) try { fireBtn.setPointerCapture(e.pointerId); } catch { /* noop */ }
  });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) {
    fireBtn.addEventListener(ev, () => { touchFire = false; });
  }

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    if (e.code === 'Space') { e.preventDefault(); keyFire = true; }
    if (e.code === 'Tab') { e.preventDefault(); toggleField('autoAimEnabled', 'Aim Assist'); }
    if (e.code === 'KeyL') toggleField('lockOn', 'Lock-On');
    if (e.code === 'KeyF') toggleField('autoFire', 'Auto Fire');
    if (e.code === 'KeyP') togglePause();
    if (e.code === 'KeyR') resetGame();
  });
  window.addEventListener('keyup', (e) => { if (e.code === 'Space') keyFire = false; });
  window.addEventListener('blur', () => { mouseFire = keyFire = touchFire = false; });
}

function togglePause() {
  paused = !paused;
  $('pauseBtn').textContent = paused ? 'Resume' : 'Pause';
  toast(paused ? 'Paused' : 'Resumed');
}

function resetGame() {
  world.reset();
  toast('Arena reset');
}

/* ----------------------------- PWA Install ----------------------------- */

function bindPwa() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    $('installBtn').hidden = false;
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    $('installBtn').hidden = true;
    toast('RK Aim Lab installed!');
  });
  $('installBtn').addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    $('installBtn').hidden = true;
  });
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('SW registration failed:', err));
  }
}

/* ----------------------------- Wiring ----------------------------- */

bindPwa();
buildPresets();
buildControls();
syncControls();
bindInput();
resize();
new ResizeObserver(resize).observe(canvas.parentElement);
loadOriginalSource();

$('pauseBtn').addEventListener('click', togglePause);
$('resetBtn').addEventListener('click', resetGame);
$('qEnabled').addEventListener('click', () => toggleField('autoAimEnabled', 'Aim Assist'));
$('qLock').addEventListener('click', () => toggleField('lockOn', 'Lock-On'));
$('qAutoFire').addEventListener('click', () => toggleField('autoFire', 'Auto Fire'));
$('qLos').addEventListener('click', () => toggleField('requireLineOfSight', 'Line of Sight'));

document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((t) => {
      t.classList.toggle('active', t === tab);
      t.setAttribute('aria-selected', String(t === tab));
    });
    document.querySelectorAll('.tab-content').forEach((p) => p.classList.toggle('active', p.id === `tab-${tab.dataset.tab}`));
  });
});

$('downloadScript').addEventListener('click', exportScript);
$('downloadPackage').addEventListener('click', exportPackage);
$('copyScript').addEventListener('click', async () => {
  if (!originalSource) return toast('Source still loading — try again');
  const src = generateControllerSource(settings, originalSource);
  try {
    await navigator.clipboard.writeText(src);
    toast('C# copied to clipboard');
  } catch {
    toast('Clipboard blocked — use Download instead');
  }
});
$('toggleCode').addEventListener('click', () => {
  const pre = $('codePreview');
  pre.hidden = !pre.hidden;
});

let last = performance.now();
let hudTick = 0;
function loop(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
  last = now;
  if (!paused) {
    world.step(dt, { rawYaw: pointerYaw, manualFire: mouseFire || keyFire || touchFire });
  }
  draw();
  hudTick += dt;
  if (hudTick >= 0.1) { hudTick = 0; updateHud(); }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
