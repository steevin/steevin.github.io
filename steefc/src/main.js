import * as THREE from 'three';
import { buildStadium } from './stadium.js';
import { GameEngine } from './engine.js';
import { BroadcastHUD } from './hud.js';
import { audio } from './audio.js';
import { buildCustomMatchConfig, PLAYER_POOL, TEAM_KITS } from './constants.js';
import { MultiplayerClient } from './multiplayer.js';

const container = document.getElementById('game-container');

// Renderer setup (pass updateStyle=false so CSS 100% owns canvas layout on iOS Safari rotations)
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
container.appendChild(renderer.domElement);

// Scene & stadium atmosphere (evening Champions League floodlight sky)
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b1628);
scene.fog = new THREE.FogExp2(0x0b1628, 0.0052);

// Camera
const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.5, 260);
camera.position.set(0, 24, 34);
camera.lookAt(0, 0, 0);

let lastRenderW = 0;
let lastRenderH = 0;
function syncViewportSize() {
  const w = Math.max(1, Math.round(container.clientWidth || window.innerWidth));
  const h = Math.max(1, Math.round(container.clientHeight || window.innerHeight));
  if (w === lastRenderW && h === lastRenderH) return;
  lastRenderW = w;
  lastRenderH = h;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(w, h, false);
}
syncViewportSize();

// Stadium lighting
const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x164e2c, 0.85);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff7ed, 1.55);
sunLight.position.set(22, 46, 28);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 10;
sunLight.shadow.camera.far = 130;
sunLight.shadow.camera.left = -58;
sunLight.shadow.camera.right = 58;
sunLight.shadow.camera.top = 42;
sunLight.shadow.camera.bottom = -42;
sunLight.shadow.bias = -0.0005;
scene.add(sunLight);

const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.45);
fillLight.position.set(-28, 26, -24);
scene.add(fillLight);

// Build 3D stadium & pitch
buildStadium(scene);

// HUD & Engine
const hud = new BroadcastHUD();
const engine = new GameEngine(scene, camera, hud);

// Modals & Team Builder UI wiring
const menuDialog = document.getElementById('menu-dialog');
const pauseDialog = document.getElementById('pause-dialog');
const fullTimeDialog = document.getElementById('fulltime-dialog');
const teamNameInput = document.getElementById('team-name-input');
const kitPicker = document.getElementById('kit-picker');
const playerPicker = document.getElementById('player-picker');
const rosterCounter = document.getElementById('roster-counter');
const rosterHint = document.getElementById('roster-hint');
const btnStartMatch = document.getElementById('btn-start-match');
const btnCamera = document.getElementById('btn-camera');
const btnFullscreen = document.getElementById('btn-fullscreen');
const btnMute = document.getElementById('btn-mute');
const btnPause = document.getElementById('btn-pause');
const btnSkipCutscene = document.getElementById('btn-skip-cutscene');
const btnCreateRoom = document.getElementById('btn-create-room');
const btnJoinRoom = document.getElementById('btn-join-room');
const roomCodeInput = document.getElementById('room-code-input');
const mpStatus = document.getElementById('mp-status');
const mpShareRow = document.getElementById('mp-share-row');
const mpRoomCode = document.getElementById('mp-room-code');
const btnShareRoom = document.getElementById('btn-share-room');

const mp = new MultiplayerClient();

let selectedKitId = 'blue';
const selectedPlayerIds = new Set(['steevin', 'messi', 'yamal', 'silva']);

function renderKitPicker() {
  kitPicker.innerHTML = '';
  for (const kit of TEAM_KITS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'kit-swatch';
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(kit.id === selectedKitId));
    btn.setAttribute('aria-label', `Camiseta ${kit.label}`);
    btn.title = kit.label;
    btn.style.background = `linear-gradient(135deg, ${kit.primary} 62%, ${kit.secondary} 62%)`;
    btn.addEventListener('click', () => {
      selectedKitId = kit.id;
      renderKitPicker();
    });
    kitPicker.appendChild(btn);
  }
}

function renderPlayerPicker() {
  playerPicker.innerHTML = '';
  const isFull = selectedPlayerIds.size >= 4;

  for (const p of PLAYER_POOL) {
    const checked = selectedPlayerIds.has(p.id);
    const disabled = !checked && isFull;

    const label = document.createElement('label');
    label.className = `player-option${p.superStar ? ' superstar' : p.star ? ' star' : ''}${checked ? ' selected' : ''}${disabled ? ' disabled' : ''}`;

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = checked;
    checkbox.disabled = disabled;
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) {
        if (selectedPlayerIds.size < 4) selectedPlayerIds.add(p.id);
      } else {
        selectedPlayerIds.delete(p.id);
      }
      renderPlayerPicker();
    });

    const num = document.createElement('span');
    num.className = 'player-opt-num';
    num.textContent = `#${p.number}`;

    const info = document.createElement('span');
    info.className = 'player-opt-info';
    info.innerHTML = `
      <span class="player-opt-name">${p.name}</span>
      <span class="player-opt-meta">${p.posLabel} · ${p.trait}</span>
    `;

    label.append(checkbox, num, info);
    if (p.superStar) {
      const star = document.createElement('span');
      star.className = 'player-opt-star superstar-badge';
      star.textContent = '★★ SUPER';
      label.appendChild(star);
    } else if (p.star) {
      const star = document.createElement('span');
      star.className = 'player-opt-star';
      star.textContent = '★';
      label.appendChild(star);
    }

    playerPicker.appendChild(label);
  }

  const count = selectedPlayerIds.size;
  rosterCounter.textContent = `${count} / 4 seleccionados`;
  rosterCounter.classList.toggle('incomplete', count !== 4);

  const missing = 4 - count;
  if (missing > 0) {
    rosterHint.textContent = `Te falta elegir ${missing} jugador${missing > 1 ? 'es' : ''} más para completar tu equipo.`;
    btnStartMatch.disabled = true;
  } else {
    const rivalStars = PLAYER_POOL.filter((p) => p.star && !selectedPlayerIds.has(p.id)).map((p) => p.shortName);
    rosterHint.textContent = rivalStars.length
      ? `Listo: tu rival tendrá a ${rivalStars.join(', ')} en cancha.`
      : 'Listo: ¡tienes a todas las estrellas en tu equipo!';
    btnStartMatch.disabled = false;
  }
}

function getCurrentMatchConfig(extra = {}) {
  return buildCustomMatchConfig({
    teamName: teamNameInput.value,
    kitId: selectedKitId,
    selectedPlayerIds: [...selectedPlayerIds],
    ...extra,
  });
}

// Wire 1v1 Online Multiplayer (PeerJS WebRTC)
mp.setHandlers({
  onStatus: (text, tone, code) => {
    if (mpStatus) {
      mpStatus.textContent = text;
      mpStatus.dataset.tone = tone || 'info';
    }
    if (code && mp.role === 'host') {
      mpRoomCode.textContent = code;
      mpShareRow.hidden = false;
    } else if (tone === 'error') {
      mpShareRow.hidden = true;
    }
  },
  onConnected: (role) => {
    if (role === 'guest') {
      mp.send({
        type: 'hello',
        name: teamNameInput.value,
        kitId: selectedKitId,
      });
    }
  },
  onMessage: (msg) => {
    if (mp.role === 'host') {
      if (msg.type === 'hello') {
        const matchConfig = getCurrentMatchConfig({
          awayTeamName: msg.name || 'RIVAL FC',
          awayKitId: msg.kitId || '',
        });
        engine.setNetworkMode('host', (payload) => mp.send(payload));
        mp.send({ type: 'start', matchConfig });
        if (menuDialog.open) menuDialog.close('online');
        tryAutoLandscapeOnMobile();
        engine.startNewMatch(matchConfig);
      } else if (msg.type === 'input') {
        engine.receiveRemoteInput(msg);
      } else if (msg.type === 'action') {
        engine.receiveRemoteAction(msg.action, msg.value);
      }
    } else if (mp.role === 'guest') {
      if (msg.type === 'start') {
        engine.setNetworkMode('guest', (payload) => mp.send(payload));
        if (menuDialog.open) menuDialog.close('online');
        tryAutoLandscapeOnMobile();
        engine.startGuestMatch(msg.matchConfig);
      } else if (msg.type === 'state') {
        engine.applyRemoteSnapshot(msg.snapshot);
      } else if (msg.type === 'event') {
        engine.applyRemoteEvent(msg);
      }
    }
  },
  onDisconnected: () => {
    hud.showBanner('RIVAL DESCONECTADO', 'Volviendo al modo local', 'foul', 3.0);
    engine.setNetworkMode('solo', null);
    mpShareRow.hidden = true;
    if (mpStatus) {
      mpStatus.textContent = 'Conexión cerrada';
      mpStatus.dataset.tone = 'info';
    }
  },
});

btnCreateRoom?.addEventListener('click', () => {
  mp.createRoom();
});

btnJoinRoom?.addEventListener('click', () => {
  mp.joinRoom(roomCodeInput.value);
});

btnShareRoom?.addEventListener('click', async () => {
  const code = mp.roomCode;
  if (!code) return;
  const url = `${window.location.origin}${window.location.pathname}?sala=${code}`;
  try {
    if (navigator.share) {
      await navigator.share({
        title: 'SteeFC — Reto 1 vs 1',
        text: `¡Únete a mi sala de SteeFC! Código: ${code}`,
        url,
      });
    } else if (navigator.clipboard) {
      await navigator.clipboard.writeText(url);
      btnShareRoom.textContent = '✅ Enlace copiado';
      setTimeout(() => { btnShareRoom.textContent = '📤 Compartir enlace'; }, 2200);
    }
  } catch {}
});

// Auto-fill room code if opened from a shared ?sala=XXXX link
const urlRoomCode = new URLSearchParams(window.location.search).get('sala');
if (urlRoomCode && roomCodeInput) {
  roomCodeInput.value = urlRoomCode.toUpperCase().slice(0, 4);
  if (mpStatus) {
    mpStatus.textContent = `Invitación a sala ${roomCodeInput.value} — pulsa "Unirse"`;
    mpStatus.dataset.tone = 'ready';
  }
}

renderKitPicker();
renderPlayerPicker();

// Open start menu modal on load
menuDialog.showModal();

const btnDismissRotate = document.getElementById('btn-dismiss-rotate');
btnDismissRotate?.addEventListener('click', () => {
  document.body.classList.add('allow-portrait');
});

async function tryAutoLandscapeOnMobile() {
  if (!window.matchMedia?.('(pointer: coarse)').matches) return;
  try {
    const root = document.documentElement;
    if (!isFullscreenActive() && root.requestFullscreen) {
      await root.requestFullscreen({ navigationUI: 'hide' });
    }
    await screen.orientation?.lock?.('landscape');
  } catch {
    // iOS Safari & some browsers block programmatic orientation lock; rotate-overlay handles those gracefully
  }
}

menuDialog.addEventListener('close', () => {
  const val = menuDialog.returnValue;
  menuDialog.returnValue = '';
  if (val === 'online') return; // Match already started via WebRTC room
  mp.disconnect();
  engine.setNetworkMode('solo', null);
  tryAutoLandscapeOnMobile();
  if (val === 'play') {
    engine.startNewMatch(getCurrentMatchConfig());
  } else if (engine.state === 'MENU') {
    engine.startNewMatch(getCurrentMatchConfig());
  }
});

pauseDialog.addEventListener('close', () => {
  const val = pauseDialog.returnValue;
  pauseDialog.returnValue = '';
  if (val === 'restart') {
    engine.startNewMatch(engine.matchConfig);
  } else if (val === 'menu') {
    engine.state = 'MENU';
    menuDialog.showModal();
  } else if (engine.state === 'PAUSED') {
    engine.state = 'PLAYING';
  }
});

fullTimeDialog.addEventListener('close', () => {
  const val = fullTimeDialog.returnValue;
  fullTimeDialog.returnValue = '';
  if (val === 'rematch') {
    engine.startNewMatch(engine.matchConfig);
  } else {
    engine.state = 'MENU';
    menuDialog.showModal();
  }
});

btnCamera.addEventListener('click', () => {
  engine.cycleCamera();
  btnCamera.blur();
});

function isFullscreenActive() {
  return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
}

function updateFullscreenButton() {
  if (!btnFullscreen) return;
  btnFullscreen.textContent = isFullscreenActive() ? '✕ Salir pantalla' : '⛶ Pantalla completa';
}

async function toggleFullscreen() {
  const root = document.documentElement;
  try {
    if (isFullscreenActive()) {
      if (document.exitFullscreen) await document.exitFullscreen();
      else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      screen.orientation?.unlock?.();
    } else if (root.requestFullscreen) {
      await root.requestFullscreen({ navigationUI: 'hide' });
      screen.orientation?.lock?.('landscape').catch(() => {});
    } else if (root.webkitRequestFullscreen) {
      root.webkitRequestFullscreen();
    } else {
      // iPhone Safari fallback guidance (iOS Safari restricts Fullscreen API to <video>)
      hud.showBanner(
        'PANTALLA COMPLETA EN IPHONE',
        'Toca Compartir → "Añadir a pantalla de inicio" para abrirlo sin barras',
        'info',
        4.2
      );
      window.scrollTo(0, 1);
    }
  } catch {
    hud.showBanner(
      'PANTALLA COMPLETA',
      'Si tu navegador lo bloquea, añádelo a la pantalla de inicio para modo sin barras',
      'info',
      3.5
    );
  }
  updateFullscreenButton();
}

btnFullscreen?.addEventListener('click', () => {
  toggleFullscreen();
  btnFullscreen.blur();
});

document.addEventListener('fullscreenchange', () => {
  updateFullscreenButton();
  syncViewportSize();
});

document.addEventListener('webkitfullscreenchange', () => {
  updateFullscreenButton();
  syncViewportSize();
});

btnMute.addEventListener('click', () => {
  const muted = audio.toggleMute();
  btnMute.textContent = muted ? '🔇 Silencio' : '🔊 Audio';
  btnMute.blur();
});

btnPause.addEventListener('click', () => {
  if (engine.state === 'PLAYING' || engine.state === 'SET_PIECE') {
    engine.state = 'PAUSED';
    pauseDialog.showModal();
  }
  btnPause.blur();
});

btnSkipCutscene.addEventListener('click', () => {
  engine.skipCutscene();
  btnSkipCutscene.blur();
});

const celebrationPicker = document.getElementById('celebration-picker');
if (celebrationPicker) {
  for (const btn of celebrationPicker.querySelectorAll('.celeb-btn')) {
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      engine.triggerCelebration(btn.dataset.celeb);
      btn.blur();
    });
  }
}

// Keyboard events
const GAME_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Space', 'Enter', 'KeyX', 'KeyE', 'KeyZ', 'KeyQ', 'KeyC', 'ShiftLeft', 'ShiftRight',
  'Digit1', 'Digit2', 'Digit3', 'Digit4',
]);

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyF' && !menuDialog.open && !pauseDialog.open && !fullTimeDialog.open) {
    e.preventDefault();
    toggleFullscreen();
    return;
  }
  if (e.code === 'KeyP' && (engine.state === 'PLAYING' || engine.state === 'SET_PIECE')) {
    engine.state = 'PAUSED';
    pauseDialog.showModal();
    return;
  }
  if (menuDialog.open || pauseDialog.open || fullTimeDialog.open) return;

  if (GAME_KEYS.has(e.code)) {
    e.preventDefault();
    engine.onKeyDown(e.code);
  }
});

window.addEventListener('keyup', (e) => {
  engine.onKeyUp(e.code);
});

// Touch Controls (Floating Thumb Joystick + Multi-Touch Action Buttons)
const joystickZone = document.getElementById('joystick-zone');
const joystickBase = document.getElementById('joystick-base');
const joystickKnob = document.getElementById('joystick-knob');
const tbtnShoot = document.getElementById('tbtn-shoot');
const tbtnPass = document.getElementById('tbtn-pass');
const tbtnSpecial = document.getElementById('tbtn-special');
const tbtnSprint = document.getElementById('tbtn-sprint');

// Reveal touch UI automatically if touch input is detected on hybrid devices
window.addEventListener(
  'pointerdown',
  (e) => {
    if (e.pointerType === 'touch') {
      document.body.classList.add('touch-active');
    }
  },
  { passive: true }
);

if (joystickZone && joystickBase && joystickKnob) {
  let joyPointerId = null;
  let originX = 0;
  let originY = 0;
  const maxRadius = 46;

  const resetJoystick = () => {
    joyPointerId = null;
    joystickKnob.style.transform = 'translate(0px, 0px)';
    joystickBase.style.left = '';
    joystickBase.style.top = '';
    joystickBase.style.bottom = '';
    engine.setTouchMove(0, 0, false);
  };

  joystickZone.addEventListener('pointerdown', (e) => {
    if (joyPointerId !== null) return;
    e.preventDefault();
    joyPointerId = e.pointerId;
    joystickZone.setPointerCapture(e.pointerId);

    const rect = joystickZone.getBoundingClientRect();
    originX = e.clientX;
    originY = e.clientY;

    // Position floating joystick base right under the user's thumb
    const localX = Math.max(62, Math.min(rect.width - 62, e.clientX - rect.left));
    const localY = Math.max(62, Math.min(rect.height - 62, e.clientY - rect.top));
    joystickBase.style.left = `${localX - 60}px`;
    joystickBase.style.top = `${localY - 60}px`;
    joystickBase.style.bottom = 'auto';
    joystickKnob.style.transform = 'translate(0px, 0px)';
  });

  joystickZone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joyPointerId) return;
    e.preventDefault();
    const dx = e.clientX - originX;
    const dy = e.clientY - originY;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(maxRadius, dist);
    const angle = Math.atan2(dy, dx);
    const kx = Math.cos(angle) * clamped;
    const ky = Math.sin(angle) * clamped;

    joystickKnob.style.transform = `translate(${kx}px, ${ky}px)`;
    const nx = kx / maxRadius;
    const nz = ky / maxRadius;
    const autoSprint = dist > maxRadius * 0.88;
    engine.setTouchMove(nx, nz, autoSprint);
  });

  joystickZone.addEventListener('pointerup', (e) => {
    if (e.pointerId === joyPointerId) resetJoystick();
  });
  joystickZone.addEventListener('pointercancel', (e) => {
    if (e.pointerId === joyPointerId) resetJoystick();
  });
}

function bindHoldButton(btn, onDown, onUp) {
  if (!btn) return;
  let activePointer = null;
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    activePointer = e.pointerId;
    btn.setPointerCapture(e.pointerId);
    btn.classList.add('pressed');
    onDown();
  });
  const end = (e) => {
    if (e.pointerId !== activePointer) return;
    activePointer = null;
    btn.classList.remove('pressed');
    onUp?.();
  };
  btn.addEventListener('pointerup', end);
  btn.addEventListener('pointercancel', end);
}

bindHoldButton(
  tbtnShoot,
  () => engine.touchShootStart(),
  () => engine.touchShootEnd()
);
bindHoldButton(
  tbtnPass,
  () => engine.touchPass(),
  null
);
bindHoldButton(
  tbtnSpecial,
  () => engine.touchSpecialStart(),
  () => engine.touchSpecialEnd()
);
bindHoldButton(
  tbtnSprint,
  () => engine.setTouchSprint(true),
  () => engine.setTouchSprint(false)
);

window.addEventListener('resize', syncViewportSize);
window.addEventListener('orientationchange', () => {
  syncViewportSize();
  setTimeout(syncViewportSize, 120);
  setTimeout(syncViewportSize, 320);
});
window.visualViewport?.addEventListener('resize', syncViewportSize);
if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(syncViewportSize).observe(container);
}

// Main animation loop
let lastTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  syncViewportSize();
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  engine.update(dt);
  renderer.render(scene, camera);
}
requestAnimationFrame(animate);
