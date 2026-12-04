import * as THREE from 'three';
import { PITCH } from './constants.js';

function createPitchTexture() {
  const w = 2048;
  const h = 1280;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Mowed grass stripes
  const stripes = 18;
  const stripeW = w / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#2f853c' : '#287534';
    ctx.fillRect(i * stripeW, 0, stripeW + 1, h);
  }

  // Subtle turf grain noise
  ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
  for (let i = 0; i < 6000; i++) {
    const rx = Math.random() * w;
    const ry = Math.random() * h;
    ctx.fillRect(rx, ry, 2, 2);
  }

  // Helper to convert pitch meters to canvas pixels
  const marginX = 72;
  const marginY = 58;
  const playW = w - marginX * 2;
  const playH = h - marginY * 2;
  const toX = (mx) => marginX + ((mx + PITCH.HALF_L) / PITCH.LENGTH) * playW;
  const toY = (mz) => marginY + ((mz + PITCH.HALF_W) / PITCH.WIDTH) * playH;
  const scaleX = playW / PITCH.LENGTH;
  const scaleY = playH / PITCH.WIDTH;

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.lineWidth = 5;

  // Outer boundary
  ctx.strokeRect(toX(-PITCH.HALF_L), toY(-PITCH.HALF_W), playW, playH);

  // Halfway line
  ctx.beginPath();
  ctx.moveTo(toX(0), toY(-PITCH.HALF_W));
  ctx.lineTo(toX(0), toY(PITCH.HALF_W));
  ctx.stroke();

  // Center circle & spot
  ctx.beginPath();
  ctx.ellipse(toX(0), toY(0), PITCH.CENTER_CIRCLE_R * scaleX, PITCH.CENTER_CIRCLE_R * scaleY, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(toX(0), toY(0), 7, 0, Math.PI * 2);
  ctx.fill();

  // Penalty boxes & 6-yard boxes (both sides)
  for (const side of [-1, 1]) {
    const goalX = side * PITCH.HALF_L;
    const boxStartX = side === -1 ? goalX : goalX - PITCH.BOX_DEPTH;
    ctx.strokeRect(
      toX(boxStartX),
      toY(-PITCH.BOX_HALF_W),
      PITCH.BOX_DEPTH * scaleX,
      PITCH.BOX_HALF_W * 2 * scaleY
    );

    const sixStartX = side === -1 ? goalX : goalX - PITCH.SIX_YARD_DEPTH;
    ctx.strokeRect(
      toX(sixStartX),
      toY(-PITCH.SIX_YARD_HALF_W),
      PITCH.SIX_YARD_DEPTH * scaleX,
      PITCH.SIX_YARD_HALF_W * 2 * scaleY
    );

    // Penalty spot
    const penX = side * (PITCH.HALF_L - PITCH.PENALTY_SPOT_DIST);
    ctx.beginPath();
    ctx.arc(toX(penX), toY(0), 6, 0, Math.PI * 2);
    ctx.fill();

    // Penalty arc
    ctx.beginPath();
    const arcR = 7.2 * scaleX;
    if (side === -1) {
      ctx.arc(toX(penX), toY(0), arcR, -0.66, 0.66);
    } else {
      ctx.arc(toX(penX), toY(0), arcR, Math.PI - 0.66, Math.PI + 0.66);
    }
    ctx.stroke();

    // Corner arcs
    for (const cz of [-1, 1]) {
      ctx.beginPath();
      const cx = toX(side * PITCH.HALF_L);
      const cy = toY(cz * PITCH.HALF_W);
      let startA = 0;
      if (side === -1 && cz === -1) startA = 0;
      else if (side === 1 && cz === -1) startA = Math.PI * 0.5;
      else if (side === 1 && cz === 1) startA = Math.PI;
      else startA = Math.PI * 1.5;
      ctx.arc(cx, cy, 18, startA, startA + Math.PI * 0.5);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return { tex, extraX: (marginX / playW) * PITCH.LENGTH * 2, extraZ: (marginY / playH) * PITCH.WIDTH * 2 };
}

function createNetTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(245, 250, 255, 0.72)';
  ctx.lineWidth = 3;
  const step = 16;
  for (let i = 0; i <= 128; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 128);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(128, i);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 2);
  return tex;
}

function createAdBoardTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 128;
  const ctx = c.getContext('2d');
  const panels = [
    { bg: '#0f172a', fg: '#38bdf8', text: '★ STEEFC ARENA 3D ★' },
    { bg: '#1d4ed8', fg: '#facc15', text: 'STEEVIN #99  •  MESSI #10' },
    { bg: '#991b1b', fg: '#ffffff', text: 'CRISTIANO #7  •  YAMAL #19' },
    { bg: '#064e3b', fg: '#34d399', text: 'STEEFC  •  CHAMPIONS LIVE' },
  ];
  const pw = c.width / panels.length;
  panels.forEach((p, i) => {
    ctx.fillStyle = p.bg;
    ctx.fillRect(i * pw, 0, pw, c.height);
    ctx.fillStyle = p.fg;
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.text, i * pw + pw / 2, c.height / 2);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildGoal(side) {
  const group = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25, metalness: 0.3 });
  const postR = 0.11;
  const h = PITCH.GOAL_H;
  const hw = PITCH.GOAL_HALF_W;
  const d = PITCH.GOAL_D;

  // Front posts
  const postGeo = new THREE.CylinderGeometry(postR, postR, h, 14);
  const leftPost = new THREE.Mesh(postGeo, postMat);
  leftPost.position.set(0, h / 2, -hw);
  leftPost.castShadow = true;
  group.add(leftPost);

  const rightPost = new THREE.Mesh(postGeo, postMat);
  rightPost.position.set(0, h / 2, hw);
  rightPost.castShadow = true;
  group.add(rightPost);

  // Crossbar
  const barGeo = new THREE.CylinderGeometry(postR, postR, PITCH.GOAL_W + postR * 2, 14);
  barGeo.rotateX(Math.PI / 2);
  const crossbar = new THREE.Mesh(barGeo, postMat);
  crossbar.position.set(0, h, 0);
  crossbar.castShadow = true;
  group.add(crossbar);

  // Back frame
  const dir = side; // -1 for left goal (net goes -x), +1 for right goal (net goes +x)
  const backBarGeo = new THREE.CylinderGeometry(0.07, 0.07, PITCH.GOAL_W, 10);
  backBarGeo.rotateX(Math.PI / 2);
  const backTop = new THREE.Mesh(backBarGeo, postMat);
  backTop.position.set(dir * d, h - 0.15, 0);
  group.add(backTop);

  const backBottom = new THREE.Mesh(backBarGeo, postMat);
  backBottom.position.set(dir * d, 0.08, 0);
  group.add(backBottom);

  // Nets
  const netTex = createNetTexture();
  const netMat = new THREE.MeshBasicMaterial({
    map: netTex,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const backNet = new THREE.Mesh(new THREE.PlaneGeometry(PITCH.GOAL_W, h), netMat);
  backNet.rotation.y = Math.PI / 2;
  backNet.position.set(dir * d, h / 2, 0);
  group.add(backNet);

  const topNet = new THREE.Mesh(new THREE.PlaneGeometry(d, PITCH.GOAL_W), netMat);
  topNet.rotation.x = Math.PI / 2;
  topNet.position.set(dir * (d / 2), h - 0.05, 0);
  group.add(topNet);

  for (const zs of [-1, 1]) {
    const sideNet = new THREE.Mesh(new THREE.PlaneGeometry(d, h), netMat);
    sideNet.position.set(dir * (d / 2), h / 2, zs * hw);
    group.add(sideNet);
  }

  group.position.set(side * PITCH.HALF_L, 0, 0);
  return group;
}

export function buildStadium(scene) {
  const stadiumGroup = new THREE.Group();

  // Surround dark turf / track
  const outerGround = new THREE.Mesh(
    new THREE.PlaneGeometry(180, 140),
    new THREE.MeshStandardMaterial({ color: 0x163020, roughness: 0.95 })
  );
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.04;
  outerGround.receiveShadow = true;
  stadiumGroup.add(outerGround);

  // Pitch plane
  const { tex: pitchTex, extraX, extraZ } = createPitchTexture();
  const pitchMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(PITCH.LENGTH + extraX, PITCH.WIDTH + extraZ),
    new THREE.MeshStandardMaterial({ map: pitchTex, roughness: 0.86, metalness: 0.02 })
  );
  pitchMesh.rotation.x = -Math.PI / 2;
  pitchMesh.receiveShadow = true;
  stadiumGroup.add(pitchMesh);

  // Goals
  const leftGoal = buildGoal(-1);
  const rightGoal = buildGoal(1);
  stadiumGroup.add(leftGoal, rightGoal);

  // Corner flags
  const flagPoleMat = new THREE.MeshStandardMaterial({ color: 0xffffff });
  const flagMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, side: THREE.DoubleSide });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.5, 8), flagPoleMat);
      pole.position.set(sx * PITCH.HALF_L, 0.75, sz * PITCH.HALF_W);
      stadiumGroup.add(pole);
      const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.35), flagMat);
      cloth.position.set(sx * PITCH.HALF_L - sx * 0.25, 1.32, sz * PITCH.HALF_W);
      stadiumGroup.add(cloth);
    }
  }

  // LED Ad boards around pitch (north, west, east; keep south low so camera never clips)
  const adTex = createAdBoardTexture();
  const adMat = new THREE.MeshStandardMaterial({ map: adTex, roughness: 0.4, emissive: 0x111827, emissiveIntensity: 0.5 });

  const northBoard = new THREE.Mesh(new THREE.BoxGeometry(PITCH.LENGTH + 8, 1.15, 0.3), adMat);
  northBoard.position.set(0, 0.58, -(PITCH.HALF_W + 4.2));
  stadiumGroup.add(northBoard);

  for (const sx of [-1, 1]) {
    const endBoard = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.15, PITCH.WIDTH + 8), adMat);
    endBoard.position.set(sx * (PITCH.HALF_L + 5.2), 0.58, 0);
    stadiumGroup.add(endBoard);
  }

  // Stadium stands (North, West, East — South kept low/open for FIFA broadcast camera)
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 });
  const tierColors = [0x1d4ed8, 0xdc2626, 0x334155, 0xfacc15, 0xe2e8f0, 0x0ea5e9];

  // North main stand (clearly visible in FIFA camera!)
  for (let tier = 0; tier < 6; tier++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(PITCH.LENGTH + 20, 1.4, 2.4), concreteMat);
    step.position.set(0, 1.2 + tier * 1.4, -(PITCH.HALF_W + 8 + tier * 2.3));
    step.receiveShadow = true;
    stadiumGroup.add(step);
  }

  // Roof over north stand
  const northRoof = new THREE.Mesh(
    new THREE.BoxGeometry(PITCH.LENGTH + 22, 0.6, 15),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 })
  );
  northRoof.position.set(0, 13.8, -(PITCH.HALF_W + 15.5));
  northRoof.rotation.x = 0.14;
  stadiumGroup.add(northRoof);

  // West & East stands behind goals
  for (const sx of [-1, 1]) {
    for (let tier = 0; tier < 5; tier++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.4, PITCH.WIDTH + 14), concreteMat);
      step.position.set(sx * (PITCH.HALF_L + 9.5 + tier * 2.3), 1.2 + tier * 1.4, 0);
      stadiumGroup.add(step);
    }
  }

  // Instanced crowd dots in the stands for authentic FIFA stadium atmosphere
  const crowdCount = 720;
  const crowdGeo = new THREE.BoxGeometry(0.55, 0.85, 0.45);
  const crowdMat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  const crowd = new THREE.InstancedMesh(crowdGeo, crowdMat, crowdCount);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let idx = 0;

  // North stand crowd
  for (let i = 0; i < 420 && idx < crowdCount; i++) {
    const tier = Math.floor(Math.random() * 6);
    dummy.position.set(
      (Math.random() - 0.5) * (PITCH.LENGTH + 16),
      2.1 + tier * 1.4,
      -(PITCH.HALF_W + 7.8 + tier * 2.3) + (Math.random() - 0.5) * 0.6
    );
    dummy.rotation.y = (Math.random() - 0.5) * 0.4;
    dummy.updateMatrix();
    crowd.setMatrixAt(idx, dummy.matrix);
    color.setHex(tierColors[Math.floor(Math.random() * tierColors.length)]);
    crowd.setColorAt(idx, color);
    idx++;
  }
  // West & East stand crowd
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 150 && idx < crowdCount; i++) {
      const tier = Math.floor(Math.random() * 5);
      dummy.position.set(
        sx * (PITCH.HALF_L + 9.3 + tier * 2.3),
        2.1 + tier * 1.4,
        (Math.random() - 0.5) * (PITCH.WIDTH + 10)
      );
      dummy.rotation.y = sx * Math.PI * 0.5;
      dummy.updateMatrix();
      crowd.setMatrixAt(idx, dummy.matrix);
      color.setHex(tierColors[Math.floor(Math.random() * tierColors.length)]);
      crowd.setColorAt(idx, color);
      idx++;
    }
  }
  crowd.instanceMatrix.needsUpdate = true;
  if (crowd.instanceColor) crowd.instanceColor.needsUpdate = true;
  stadiumGroup.add(crowd);

  // 4 Floodlight towers
  const towerMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.4 });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfffbeb });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.7, 28, 8), towerMat);
      pole.position.set(sx * (PITCH.HALF_L + 14), 14, sz * (PITCH.HALF_W + 14));
      stadiumGroup.add(pole);

      const head = new THREE.Mesh(new THREE.BoxGeometry(5.5, 2.2, 1.2), lampMat);
      head.position.set(sx * (PITCH.HALF_L + 13), 27.5, sz * (PITCH.HALF_W + 13));
      head.lookAt(0, 0, 0);
      stadiumGroup.add(head);
    }
  }

  scene.add(stadiumGroup);
  return { stadiumGroup, leftGoal, rightGoal, crowd };
}
