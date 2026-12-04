import * as THREE from 'three';
import { PHYSICS, PITCH } from './constants.js';

function createBallTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 512, 256);

  // Modern Champions-style geometric panels
  ctx.fillStyle = '#0f172a';
  const spots = [
    [64, 64], [192, 64], [320, 64], [448, 64],
    [128, 128], [256, 128], [384, 128], [0, 128], [512, 128],
    [64, 192], [192, 192], [320, 192], [448, 192],
  ];
  for (const [x, y] of spots) {
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
      const px = x + Math.cos(a) * 26;
      const py = y + Math.sin(a) * 26;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }

  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 128);
  ctx.lineTo(512, 128);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class Ball {
  constructor(scene) {
    this.pos = new THREE.Vector3(0, PHYSICS.BALL_RADIUS, 0);
    this.prevPos = new THREE.Vector3(0, PHYSICS.BALL_RADIUS, 0);
    this.vel = new THREE.Vector3(0, 0, 0);
    this.spin = new THREE.Vector3(0, 0, 0);
    this.owner = null;
    this.lastTouchedBy = null;
    this.kickCooldown = 0;
    this.inGoalNet = 0; // 0 = not in goal, -1 = inside left goal, +1 = inside right goal

    const geo = new THREE.SphereGeometry(PHYSICS.BALL_RADIUS, 24, 24);
    const mat = new THREE.MeshStandardMaterial({
      map: createBallTexture(),
      roughness: 0.35,
      metalness: 0.05,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.castShadow = true;
    this.mesh.position.copy(this.pos);
    scene.add(this.mesh);

    // Soft dark shadow blob under ball when airborne
    const blobGeo = new THREE.CircleGeometry(PHYSICS.BALL_RADIUS * 1.15, 18);
    blobGeo.rotateX(-Math.PI / 2);
    this.shadowBlob = new THREE.Mesh(
      blobGeo,
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32 })
    );
    this.shadowBlob.position.y = 0.03;
    scene.add(this.shadowBlob);
  }

  reset(x = 0, z = 0) {
    this.pos.set(x, PHYSICS.BALL_RADIUS, z);
    this.prevPos.copy(this.pos);
    this.vel.set(0, 0, 0);
    this.spin.set(0, 0, 0);
    this.owner = null;
    this.kickCooldown = 0;
    this.inGoalNet = 0;
    this.syncVisual();
  }

  kick(dirX, dirZ, power, loft = 0, kicker = null, curve = 0, topspin = 0) {
    const len = Math.hypot(dirX, dirZ) || 1;
    this.vel.set((dirX / len) * power, loft, (dirZ / len) * power);
    this.spin.set(topspin, curve, 0);
    this.owner = null;
    this.lastTouchedBy = kicker;
    this.kickCooldown = 0.16;
  }

  update(dt, callbacks = {}) {
    if (this.kickCooldown > 0) this.kickCooldown -= dt;

    if (this.owner) {
      this.prevPos.copy(this.pos);
      const p = this.owner;
      const forwardX = Math.sin(p.facing);
      const forwardZ = Math.cos(p.facing);
      const dist = PHYSICS.PLAYER_RADIUS + PHYSICS.BALL_RADIUS + 0.14;
      const targetX = p.pos.x + forwardX * dist;
      const targetZ = p.pos.z + forwardZ * dist;
      this.pos.x = THREE.MathUtils.lerp(this.pos.x, targetX, Math.min(1, dt * 22));
      this.pos.z = THREE.MathUtils.lerp(this.pos.z, targetZ, Math.min(1, dt * 22));
      this.pos.y = PHYSICS.BALL_RADIUS;
      this.vel.set(p.vel.x, 0, p.vel.z);

      // Roll ball visually while dribbling
      const speed = Math.hypot(p.vel.x, p.vel.z);
      if (speed > 0.2) {
        this.mesh.rotation.x += (p.vel.z * dt) / PHYSICS.BALL_RADIUS;
        this.mesh.rotation.z -= (p.vel.x * dt) / PHYSICS.BALL_RADIUS;
      }
      this.syncVisual();
      return;
    }

    // Sub-step fast shots so the ball never tunnels through posts, crossbar, or goal nets
    const speed = this.vel.length();
    const steps = speed > 28 ? 4 : speed > 14 ? 2 : 1;
    const subDt = dt / steps;

    for (let s = 0; s < steps; s++) {
      this.stepFreeBall(subDt, callbacks);
    }

    this.syncVisual();
  }

  stepFreeBall(dt, callbacks) {
    this.prevPos.copy(this.pos);

    const horizSpeed = Math.hypot(this.vel.x, this.vel.z);
    const totalSpeed = this.vel.length();

    // 3D Magnus effect: lateral finesse curve (spin.y) + topspin dip (spin.x)
    if (horizSpeed > 2.2) {
      if (Math.abs(this.spin.y) > 0.01) {
        const perpX = -this.vel.z / horizSpeed;
        const perpZ = this.vel.x / horizSpeed;
        this.vel.x += perpX * this.spin.y * Math.min(28, horizSpeed) * 0.24 * dt;
        this.vel.z += perpZ * this.spin.y * Math.min(28, horizSpeed) * 0.24 * dt;
      }
      if (Math.abs(this.spin.x) > 0.01 && this.pos.y > PHYSICS.BALL_RADIUS + 0.05) {
        // Topspin pulls high-speed shots downward so they dip under the crossbar
        this.vel.y -= this.spin.x * Math.min(30, horizSpeed) * 0.16 * dt;
      }
    }
    this.spin.y *= Math.pow(0.62, dt);
    this.spin.x *= Math.pow(0.68, dt);

    // Quadratic aerodynamic air drag (realistic slowdown of fast shots)
    if (totalSpeed > 0.1) {
      const aeroDrag = 1 / (1 + 0.0085 * totalSpeed * dt);
      this.vel.multiplyScalar(aeroDrag);
    }

    // Gravity
    this.vel.y -= PHYSICS.GRAVITY * dt;

    // Integrate
    this.pos.addScaledVector(this.vel, dt);

    // Ground bounce & stadium turf friction
    if (this.pos.y <= PHYSICS.BALL_RADIUS) {
      this.pos.y = PHYSICS.BALL_RADIUS;
      if (this.vel.y < -1.6) {
        this.vel.y = -this.vel.y * 0.56;
        // Grass impact absorbs a bit of horizontal energy
        this.vel.x *= 0.89;
        this.vel.z *= 0.89;
      } else {
        this.vel.y = 0;
        const grassFriction = Math.pow(0.978, dt * 60);
        this.vel.x *= grassFriction;
        this.vel.z *= grassFriction;
        if (Math.hypot(this.vel.x, this.vel.z) < 0.14) {
          this.vel.x = 0;
          this.vel.z = 0;
        }
      }
    }

    // Visual roll + spin
    this.mesh.rotation.x += (this.vel.z * dt) / PHYSICS.BALL_RADIUS;
    this.mesh.rotation.z -= (this.vel.x * dt) / PHYSICS.BALL_RADIUS;
    this.mesh.rotation.y += this.spin.y * dt * 2.2;

    // Goal post, crossbar, goal-line entry & net physics
    this.checkGoalFrameAndNet(callbacks);
  }

  checkGoalFrameAndNet(callbacks) {
    const r = PHYSICS.BALL_RADIUS;
    const postR = 0.14;
    const hw = PITCH.GOAL_HALF_W;
    const h = PITCH.GOAL_H;
    const d = PITCH.GOAL_D;

    // 1. Posts & Crossbar rigid collisions
    for (const side of [-1, 1]) {
      const gx = side * PITCH.HALF_L;

      for (const zs of [-1, 1]) {
        const pz = zs * hw;
        if (this.pos.y <= h + r) {
          const dx = this.pos.x - gx;
          const dz = this.pos.z - pz;
          const dist = Math.hypot(dx, dz);
          if (dist < r + postR && dist > 0.0001) {
            const nx = dx / dist;
            const nz = dz / dist;
            this.pos.x = gx + nx * (r + postR);
            this.pos.z = pz + nz * (r + postR);
            const dot = this.vel.x * nx + this.vel.z * nz;
            if (dot < 0) {
              this.vel.x = (this.vel.x - 2 * dot * nx) * 0.72;
              this.vel.z = (this.vel.z - 2 * dot * nz) * 0.72;
              callbacks.onPostHit?.();
            }
          }
        }
      }

      if (Math.abs(this.pos.z) <= hw + r) {
        const dx = this.pos.x - gx;
        const dy = this.pos.y - h;
        const dist = Math.hypot(dx, dy);
        if (dist < r + postR && dist > 0.0001) {
          const nx = dx / dist;
          const ny = dy / dist;
          this.pos.x = gx + nx * (r + postR);
          this.pos.y = h + ny * (r + postR);
          const dot = this.vel.x * nx + this.vel.y * ny;
          if (dot < 0) {
            this.vel.x = (this.vel.x - 2 * dot * nx) * 0.72;
            this.vel.y = (this.vel.y - 2 * dot * ny) * 0.72;
            callbacks.onPostHit?.();
          }
        }
      }
    }

    // 2. Detect valid goal-line crossing ONLY from the pitch side, strictly between posts & under crossbar
    if (this.inGoalNet === 0) {
      for (const side of [-1, 1]) {
        const gx = side * PITCH.HALF_L;
        const crossedLine =
          (side === 1 && this.prevPos.x <= gx && this.pos.x > gx) ||
          (side === -1 && this.prevPos.x >= gx && this.pos.x < gx);

        if (crossedLine) {
          const denom = this.pos.x - this.prevPos.x;
          const t = Math.abs(denom) > 0.0001 ? (gx - this.prevPos.x) / denom : 1;
          const crossZ = THREE.MathUtils.lerp(this.prevPos.z, this.pos.z, t);
          const crossY = THREE.MathUtils.lerp(this.prevPos.y, this.pos.y, t);

          if (Math.abs(crossZ) < hw - postR - r * 0.35 && crossY < h - postR - r * 0.25) {
            this.inGoalNet = side;
          }
        }
      }
    }

    // 3. Inside-net containment (soft mesh physics: ball stays trapped inside the goal!)
    if (this.inGoalNet !== 0) {
      const side = this.inGoalNet;
      const gx = side * PITCH.HALF_L;
      const backX = gx + side * (d - r);

      // Back net
      if ((side === 1 && this.pos.x > backX) || (side === -1 && this.pos.x < backX)) {
        this.pos.x = backX;
        this.vel.x *= -0.16;
        this.vel.y *= 0.42;
        this.vel.z *= 0.45;
      }

      // Left & right side nets (inside)
      if (Math.abs(this.pos.z) > hw - r) {
        this.pos.z = Math.sign(this.pos.z) * (hw - r);
        this.vel.z *= -0.2;
        this.vel.x *= 0.55;
      }

      // Top net (inside)
      if (this.pos.y > h - r) {
        this.pos.y = h - r;
        this.vel.y = -Math.abs(this.vel.y) * 0.18;
        this.vel.x *= 0.5;
        this.vel.z *= 0.6;
      }

      return;
    }

    // 4. Outside-net collision: prevent wide shots from passing through the outside of the side/top/back nets!
    for (const side of [-1, 1]) {
      const minX = side === 1 ? PITCH.HALF_L : -(PITCH.HALF_L + d);
      const maxX = side === 1 ? PITCH.HALF_L + d : -PITCH.HALF_L;

      if (this.pos.x + r > minX && this.pos.x - r < maxX && this.pos.y - r < h) {
        // Side netting from outside
        if (Math.abs(this.prevPos.z) >= hw && Math.abs(this.pos.z) < hw + r) {
          const zSign = Math.sign(this.prevPos.z) || Math.sign(this.pos.z) || 1;
          this.pos.z = zSign * (hw + r);
          this.vel.z = zSign * Math.abs(this.vel.z) * 0.25;
          this.vel.x *= 0.6;
        }
        // Top netting from above
        if (this.prevPos.y >= h && this.pos.y < h + r && Math.abs(this.pos.z) < hw + r) {
          this.pos.y = h + r;
          this.vel.y = Math.abs(this.vel.y) * 0.28;
          this.vel.x *= 0.65;
        }
      }
    }
  }

  syncVisual() {
    this.mesh.position.copy(this.pos);
    this.shadowBlob.position.set(this.pos.x, 0.03, this.pos.z);
    const heightFactor = Math.max(0.35, 1 - this.pos.y * 0.11);
    this.shadowBlob.scale.setScalar(heightFactor);
    this.shadowBlob.material.opacity = 0.34 * heightFactor;
  }
}
