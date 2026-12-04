import * as THREE from 'three';

function createJerseyTexture(primary, secondary, number, shortName) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');

  // Base jersey color
  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle vertical accent stripe
  ctx.fillStyle = secondary;
  ctx.globalAlpha = 0.22;
  ctx.fillRect(108, 0, 40, 256);
  ctx.globalAlpha = 1;

  // Collar trim
  ctx.fillStyle = secondary;
  ctx.fillRect(0, 0, 256, 18);

  // Number on back (mapped to back face)
  ctx.fillStyle = primary === '#f8fafc' ? '#dc2626' : '#ffffff';
  ctx.font = '900 112px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(number), 128, 146);

  if (shortName) {
    ctx.font = '800 32px system-ui, sans-serif';
    ctx.fillText(shortName.slice(0, 10), 128, 56);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createNameTagSprite(text, isStar, teamColor) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');

  ctx.fillStyle = isStar ? 'rgba(15, 23, 42, 0.86)' : 'rgba(15, 23, 42, 0.58)';
  ctx.beginPath();
  ctx.roundRect(14, 12, 228, 40, 20);
  ctx.fill();

  ctx.strokeStyle = isStar ? '#facc15' : teamColor;
  ctx.lineWidth = isStar ? 4 : 2;
  ctx.stroke();

  ctx.fillStyle = isStar ? '#fef08a' : '#f8fafc';
  ctx.font = isStar ? '900 24px system-ui, sans-serif' : '700 20px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 33);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  const isCompactScreen =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(pointer: coarse)').matches || Math.min(window.innerWidth, window.innerHeight) < 520);
  sprite.scale.set(isCompactScreen ? 1.55 : 2.35, isCompactScreen ? 0.39 : 0.58, 1);
  return sprite;
}

export function buildPlayerMesh(playerConfig, teamConfig) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const isGK = playerConfig.role === 'GK';
  const jerseyColor = isGK ? teamConfig.gkColor : teamConfig.primary;
  const accentColor = teamConfig.secondary;
  const scaleH = playerConfig.look?.height || 1.0;

  const skinMat = new THREE.MeshStandardMaterial({ color: playerConfig.look?.skin || 0xd9a077, roughness: 0.65 });
  const shortsMat = new THREE.MeshStandardMaterial({ color: teamConfig.shorts, roughness: 0.75 });
  const sockMat = new THREE.MeshStandardMaterial({ color: jerseyColor, roughness: 0.8 });
  const bootMat = new THREE.MeshStandardMaterial({ color: playerConfig.look?.boots || 0x111827, roughness: 0.35 });
  const hairMat = new THREE.MeshStandardMaterial({ color: playerConfig.look?.hair || 0x1a1512, roughness: 0.85 });

  // Torso with back jersey texture
  const backTex = createJerseyTexture(jerseyColor, accentColor, playerConfig.number, playerConfig.shortName || (playerConfig.star ? playerConfig.name.toUpperCase() : ''));
  const plainJerseyMat = new THREE.MeshStandardMaterial({ color: jerseyColor, roughness: 0.7 });
  const backJerseyMat = new THREE.MeshStandardMaterial({ map: backTex, roughness: 0.65 });

  // BoxGeometry material order: +x, -x, +y, -y, +z (front), -z (back)
  const torsoMats = [plainJerseyMat, plainJerseyMat, plainJerseyMat, plainJerseyMat, plainJerseyMat, backJerseyMat];
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.72, 0.34), torsoMats);
  torso.position.y = 1.18;
  torso.castShadow = true;
  body.add(torso);

  // Shorts
  const shorts = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.3, 0.34), shortsMat);
  shorts.position.y = 0.74;
  shorts.castShadow = true;
  body.add(shorts);

  // Head group
  const headGroup = new THREE.Group();
  headGroup.position.y = 1.76;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 14), skinMat);
  head.castShadow = true;
  headGroup.add(head);

  // Hair styles for Steevin, Cristiano, Messi, Yamal & generics
  const style = playerConfig.look?.hairStyle || 'short';
  if (style === 'steevin') {
    const hairTop = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.36), hairMat);
    hairTop.position.set(0, 0.16, 0.01);
    headGroup.add(hairTop);
    const crownAccent = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.05, 0.28),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3, metalness: 0.5 })
    );
    crownAccent.position.set(0, 0.24, 0.01);
    headGroup.add(crownAccent);
  } else if (style === 'cristiano') {
    // Sleek sculpted top fade
    const hairTop = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.38), hairMat);
    hairTop.position.set(0, 0.16, 0.01);
    headGroup.add(hairTop);
  } else if (style === 'messi') {
    // Classic neat hair + distinct beard
    const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.23, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat);
    hairCap.position.y = 0.02;
    headGroup.add(hairCap);
    const beard = new THREE.Mesh(new THREE.SphereGeometry(0.215, 12, 10, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.42), hairMat);
    beard.position.set(0, -0.02, 0.03);
    headGroup.add(beard);
  } else if (style === 'yamal') {
    // Curly volume with golden tips
    const tipsMat = new THREE.MeshStandardMaterial({ color: playerConfig.look?.hairTips || 0xd4a44a, roughness: 0.75 });
    const curls = new THREE.Mesh(new THREE.SphereGeometry(0.245, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.6), hairMat);
    curls.position.y = 0.04;
    headGroup.add(curls);
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), i % 2 === 0 ? tipsMat : hairMat);
      tuft.position.set(Math.cos(angle) * 0.15, 0.18, Math.sin(angle) * 0.15);
      headGroup.add(tuft);
    }
  } else {
    const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.228, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52), hairMat);
    hairCap.position.y = 0.02;
    headGroup.add(hairCap);
  }
  body.add(headGroup);

  // Arms
  const createArm = (xSign) => {
    const pivot = new THREE.Group();
    pivot.position.set(xSign * 0.39, 1.46, 0);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.24, 0.18), plainJerseyMat);
    sleeve.position.y = -0.1;
    pivot.add(sleeve);
    const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.36, 0.14), isGK ? new THREE.MeshStandardMaterial({ color: 0xf8fafc }) : skinMat);
    forearm.position.y = -0.36;
    forearm.castShadow = true;
    pivot.add(forearm);
    body.add(pivot);
    return pivot;
  };
  const leftArm = createArm(-1);
  const rightArm = createArm(1);

  // Legs
  const createLeg = (xSign) => {
    const pivot = new THREE.Group();
    pivot.position.set(xSign * 0.16, 0.66, 0);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.32, 0.2), skinMat);
    thigh.position.y = -0.16;
    thigh.castShadow = true;
    pivot.add(thigh);
    const sock = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.28, 0.18), sockMat);
    sock.position.y = -0.44;
    pivot.add(sock);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.11, 0.32), bootMat);
    boot.position.set(0, -0.61, 0.06);
    boot.castShadow = true;
    pivot.add(boot);
    body.add(pivot);
    return pivot;
  };
  const leftLeg = createLeg(-1);
  const rightLeg = createLeg(1);

  body.scale.set(1, scaleH, 1);

  // Ground selection ring (FIFA indicator under controlled / star player)
  const ringGeo = new THREE.RingGeometry(0.62, 0.84, 28);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.04;
  root.add(ring);

  // Overhead FIFA triangle cursor for active human player
  const cursorGeo = new THREE.ConeGeometry(0.24, 0.42, 4);
  cursorGeo.rotateX(Math.PI);
  const cursorMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
  const cursor = new THREE.Mesh(cursorGeo, cursorMat);
  cursor.position.y = 2.65 * scaleH;
  cursor.visible = false;
  root.add(cursor);

  // Floating name badge for star / superstar players or active player
  const labelText = playerConfig.superStar
    ? `★★ ${playerConfig.shortName || playerConfig.name} #${playerConfig.number}`
    : playerConfig.star
      ? `${playerConfig.shortName || playerConfig.name} #${playerConfig.number}`
      : `#${playerConfig.number} ${playerConfig.name}`;
  const nameTag = createNameTagSprite(labelText, playerConfig.star, jerseyColor);
  nameTag.position.y = 2.28 * scaleH;
  nameTag.visible = !!playerConfig.star;
  root.add(nameTag);

  return {
    root,
    body,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    ring,
    ringMat,
    cursor,
    nameTag,
  };
}
