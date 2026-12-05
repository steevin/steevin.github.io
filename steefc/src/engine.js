import * as THREE from 'three';
import { buildCustomMatchConfig, CAMERA_MODES, PHYSICS, PITCH } from './constants.js';
import { buildPlayerMesh } from './playerMesh.js';
import { Ball } from './ball.js';
import { audio } from './audio.js';

export class GameEngine {
  constructor(scene, camera, hud) {
    this.scene = scene;
    this.camera = camera;
    this.hud = hud;

    this.ball = new Ball(scene);
    this.players = [];
    this.matchConfig = buildCustomMatchConfig();
    this.preset = this.matchConfig;

    this.state = 'MENU'; // MENU, INTRO, PLAYING, GOAL, SET_PIECE, PAUSED, FULL_TIME
    this.stateTimer = 0;
    this.introElapsed = 0;
    this.goalScorer = null;
    this.goalElapsed = 0;
    this.activeCelebration = null;
    this.celebrationTimer = 0;
    this.matchTime = PHYSICS.MATCH_DURATION;
    this.score = [0, 0];
    this.fouls = [0, 0];
    this.saves = [0, 0];
    this.shots = [0, 0];

    this.activePlayer = null;
    this.activePlayer2 = null;
    this.manualSwitchLock = 0;
    this.manualSwitchLock2 = 0;
    this.passReceive = null;
    this.passReceive2 = null;
    this.cameraModeIndex = 0;
    this.camPos = new THREE.Vector3(0, 24, 34);
    this.camLook = new THREE.Vector3(0, 0, 0);

    // Input state
    this.keys = new Set();
    this.touchMove = { x: 0, z: 0, autoSprint: false };
    this.touchSprint = false;
    this.shotCharge = 0;
    this.isChargingShot = false;
    this.gkRushActive = false;

    // 2-Player Online Multiplayer state ('solo' | 'host' | 'guest')
    this.netMode = 'solo';
    this.localTeam = 0;
    this.onNetEvent = null;
    this.remoteInput = { x: 0, z: 0, sprint: false };
    this.shotCharge2 = 0;
    this.isChargingShot2 = false;
    this.gkRushActive2 = false;
    this.netSyncAccum = 0;
    this.guestTargets = null;

    // Set piece (Free Kick / Penalty) state
    this.setPiece = null;
    this.aimArrow = this.createAimArrow();
    scene.add(this.aimArrow);

    this.setupTeams(this.matchConfig);
  }

  createAimArrow() {
    const group = new THREE.Group();
    const shaft = new THREE.Mesh(
      new THREE.PlaneGeometry(0.45, 5.2),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.78, side: THREE.DoubleSide })
    );
    shaft.rotation.x = -Math.PI / 2;
    shaft.position.set(0, 0.08, 2.8);
    group.add(shaft);

    const tip = new THREE.Mesh(
      new THREE.ConeGeometry(0.65, 1.3, 3),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 })
    );
    tip.rotation.x = Math.PI / 2;
    tip.position.set(0, 0.1, 5.9);
    group.add(tip);

    group.visible = false;
    return group;
  }

  setupTeams(matchConfig = this.matchConfig) {
    this.matchConfig = matchConfig || buildCustomMatchConfig();
    this.preset = this.matchConfig;

    // Clear existing players
    for (const p of this.players) {
      this.scene.remove(p.visual.root);
    }
    this.players = [];

    const teams = [this.preset.home, this.preset.away];
    teams.forEach((teamCfg, teamIdx) => {
      teamCfg.players.forEach((pCfg, idx) => {
        const visual = buildPlayerMesh(pCfg, teamCfg);
        this.scene.add(visual.root);
        const player = {
          id: `${teamIdx}_${idx}`,
          team: teamIdx,
          name: pCfg.name,
          shortName: pCfg.shortName || pCfg.name,
          number: pCfg.number,
          role: pCfg.role,
          star: !!pCfg.star,
          stats: pCfg.stats,
          homePos: new THREE.Vector3(pCfg.homePos[0], 0, pCfg.homePos[1]),
          pos: new THREE.Vector3(pCfg.homePos[0], 0, pCfg.homePos[1]),
          vel: new THREE.Vector3(),
          facing: teamIdx === 0 ? Math.PI / 2 : -Math.PI / 2,
          stamina: 100,
          animTime: Math.random() * 6,
          tackleTimer: 0,
          tackleCooldown: 0,
          tackleDir: new THREE.Vector3(1, 0, 0),
          stunTimer: 0,
          diveTimer: 0,
          diveDir: 0,
          kickAnim: 0,
          yellowCards: 0,
          aiDecisionTimer: 0.3 + Math.random() * 0.4,
          visual,
        };
        this.players.push(player);
      });
    });

    this.selectInitialHumanPlayer();
    this.resetKickoff(0);
    this.hud.setTeamMeta(this.preset.home, this.preset.away);
  }

  selectInitialHumanPlayer() {
    const homeOutfield = this.players.filter((p) => p.team === 0 && p.role !== 'GK');
    this.activePlayer = homeOutfield.find((p) => p.role === 'FWD') || homeOutfield[0];
    const awayOutfield = this.players.filter((p) => p.team === 1 && p.role !== 'GK');
    this.activePlayer2 = awayOutfield.find((p) => p.role === 'FWD') || awayOutfield[0];
  }

  setNetworkMode(mode, onNetEvent = null) {
    this.netMode = mode;
    this.localTeam = mode === 'guest' ? 1 : 0;
    this.onNetEvent = onNetEvent;
    this.remoteInput = { x: 0, z: 0, sprint: false };
    this.isChargingShot2 = false;
    this.shotCharge2 = 0;
    this.gkRushActive2 = false;
    this.guestTargets = null;
  }

  emitNet(payload) {
    if (this.onNetEvent) this.onNetEvent(payload);
  }

  emitBanner(title, sub = '', variant = 'info', durationSec = 2.0) {
    this.hud.showBanner(title, sub, variant, durationSec);
    if (this.netMode === 'host') {
      this.emitNet({ type: 'event', kind: 'banner', title, sub, variant, durationSec });
    }
  }

  startGuestMatch(matchConfig) {
    this.setupTeams(matchConfig);
    this.score = [0, 0];
    this.fouls = [0, 0];
    this.saves = [0, 0];
    this.shots = [0, 0];
    this.matchTime = PHYSICS.MATCH_DURATION;
    this.state = 'INTRO';
    this.introElapsed = 0;
    this.goalScorer = null;
    this.setPiece = null;
    this.aimArrow.visible = false;
    this.setupIntroLineup();
    this.hud.showIntroOverlay(this.preset.home, 'EQUIPO LOCAL');
  }

  receiveRemoteInput(data) {
    if (this.netMode !== 'host') return;
    this.remoteInput.x = THREE.MathUtils.clamp(Number(data.moveX) || 0, -1, 1);
    this.remoteInput.z = THREE.MathUtils.clamp(Number(data.moveZ) || 0, -1, 1);
    this.remoteInput.sprint = Boolean(data.sprint);
  }

  receiveRemoteAction(action, value) {
    if (this.netMode !== 'host') return;
    if (this.state === 'INTRO') {
      if (action === 'skip' || action === 'shootStart' || action === 'pass') {
        this.skipCutscene();
      }
      return;
    }
    if (this.state === 'GOAL') {
      if (action === 'celeb' && this.lastGoalTeam === 1) {
        this.triggerCelebration(value);
      } else if (action === 'skip') {
        this.skipCutscene();
      }
      return;
    }
    if (this.state === 'SET_PIECE' && this.setPiece?.team === 1) {
      if (action === 'shootStart') {
        this.isChargingShot2 = true;
        this.shotCharge2 = 0;
      } else if (action === 'shootEnd' && this.isChargingShot2) {
        this.isChargingShot2 = false;
        this.executeSetPieceShot(this.shotCharge2);
        this.shotCharge2 = 0;
      } else if (action === 'pass') {
        this.executeSetPiecePass();
      }
      return;
    }
    if (this.state !== 'PLAYING') return;

    const p2HasBall = Boolean(
      this.ball.owner &&
      this.ball.owner.team === 1 &&
      (this.ball.owner === this.activePlayer2 || this.ball.owner.role === 'GK')
    );

    if (action === 'shootStart') {
      if (p2HasBall) {
        this.isChargingShot2 = true;
        this.shotCharge2 = 0;
      } else {
        this.triggerSlideTackle(this.activePlayer2, this.remoteInput);
      }
    } else if (action === 'shootEnd') {
      if (this.isChargingShot2) {
        this.isChargingShot2 = false;
        if (this.ball.owner && this.ball.owner.team === 1) {
          this.performShot(this.ball.owner, this.shotCharge2);
        }
        this.shotCharge2 = 0;
      }
    } else if (action === 'pass') {
      if (p2HasBall) {
        this.performPass(this.ball.owner, false);
      } else {
        this.switchToBestDefenderForTeam(1);
      }
    } else if (action === 'specialStart') {
      if (p2HasBall) {
        this.performPass(this.ball.owner, true);
      } else {
        this.gkRushActive2 = true;
        this.triggerManualGkSaveBoostForTeam(1);
      }
    } else if (action === 'specialEnd') {
      this.gkRushActive2 = false;
    }
  }

  buildSnapshot() {
    const ownerIdx = this.ball.owner ? this.players.indexOf(this.ball.owner) : -1;
    const active0 = this.activePlayer ? this.players.indexOf(this.activePlayer) : 0;
    const active1 = this.activePlayer2 ? this.players.indexOf(this.activePlayer2) : 5;
    const scorerIdx = this.goalScorer ? this.players.indexOf(this.goalScorer) : -1;
    return {
      state: this.state,
      t: this.matchTime,
      sc: this.score,
      fl: this.fouls,
      sv: this.saves,
      sh: this.shots,
      ie: this.introElapsed,
      ge: this.goalElapsed,
      gt: this.lastGoalTeam ?? 0,
      gs: scorerIdx,
      gc: this.activeCelebration,
      gct: this.celebrationTimer,
      a0: active0,
      a1: active1,
      c1: this.shotCharge2,
      ch1: this.isChargingShot2 ? 1 : 0,
      b: [
        this.ball.pos.x, this.ball.pos.y, this.ball.pos.z,
        this.ball.vel.x, this.ball.vel.y, this.ball.vel.z,
        ownerIdx,
      ],
      sp: this.setPiece
        ? {
            team: this.setPiece.team,
            spotX: this.setPiece.spotX,
            spotZ: this.setPiece.spotZ,
            aimAngle: this.setPiece.aimAngle,
            isFirstPersonAim: this.setPiece.isFirstPersonAim,
            isCorner: !!this.setPiece.isCorner,
            isThrowIn: !!this.setPiece.isThrowIn,
            isPenalty: !!this.setPiece.isPenalty,
            takerIdx: this.setPiece.taker ? this.players.indexOf(this.setPiece.taker) : -1,
          }
        : null,
      ps: this.players.map((p) => [
        p.pos.x, p.pos.z, p.facing,
        p.vel.x, p.vel.z,
        Math.round(p.stamina),
        p.tackleTimer, p.stunTimer, p.diveTimer, p.diveDir, p.kickAnim,
        p.visual.root.visible ? 1 : 0,
      ]),
    };
  }

  applyRemoteSnapshot(snap) {
    if (this.netMode !== 'guest' || !snap) return;
    this.state = snap.state;
    this.matchTime = snap.t;
    this.score = snap.sc;
    this.fouls = snap.fl;
    this.saves = snap.sv;
    this.shots = snap.sh;
    this.introElapsed = snap.ie || 0;
    this.goalElapsed = snap.ge || 0;
    this.lastGoalTeam = snap.gt || 0;
    this.goalScorer = snap.gs >= 0 ? this.players[snap.gs] : null;
    this.activeCelebration = snap.gc || null;
    this.celebrationTimer = snap.gct || 0;
    this.activePlayer = this.players[snap.a0] || this.activePlayer;
    this.activePlayer2 = this.players[snap.a1] || this.activePlayer2;
    this.shotCharge2 = snap.c1 || 0;
    this.isChargingShot2 = Boolean(snap.ch1);
    this.ball.owner = snap.b[6] >= 0 ? this.players[snap.b[6]] : null;

    if (snap.sp) {
      this.setPiece = {
        ...snap.sp,
        taker: snap.sp.takerIdx >= 0 ? this.players[snap.sp.takerIdx] : null,
      };
      if (this.setPiece.team === 1) {
        this.aimArrow.visible = true;
        this.aimArrow.position.set(this.setPiece.spotX, 0.08, this.setPiece.spotZ);
        this.aimArrow.rotation.y = this.setPiece.aimAngle;
      } else {
        this.aimArrow.visible = false;
      }
    } else {
      this.setPiece = null;
      this.aimArrow.visible = false;
    }

    this.guestTargets = snap;
  }

  applyRemoteEvent(evt) {
    if (this.netMode !== 'guest' || !evt) return;
    if (evt.kind === 'banner') {
      this.hud.showBanner(evt.title, evt.sub, evt.variant, evt.durationSec);
    } else if (evt.kind === 'audio') {
      if (evt.sound === 'kick') audio.playKick(evt.arg ?? 0.5);
      else if (evt.sound === 'save') audio.playSave();
      else if (evt.sound === 'whistle') audio.playWhistle(Boolean(evt.arg));
      else if (evt.sound === 'goal') audio.playGoalRoar();
      else if (evt.sound === 'post') audio.playPostHit();
    } else if (evt.kind === 'intro') {
      const teamCfg = evt.team === 0 ? this.preset.home : this.preset.away;
      this.hud.showIntroOverlay(teamCfg, evt.team === 1 ? 'TU EQUIPO' : 'EQUIPO RIVAL');
    } else if (evt.kind === 'celebPicker') {
      if (evt.team === 1) this.hud.showCelebrationPicker();
      this.hud.showSkipButton('Saltar festejo [Espacio]');
    } else if (evt.kind === 'hideCelebPicker') {
      this.hud.hideCelebrationPicker();
    } else if (evt.kind === 'hideCutscene') {
      this.hud.hideCutsceneOverlays();
    } else if (evt.kind === 'fulltime') {
      this.hud.showFullTime(this.score, this.preset, this.shots, this.saves, this.fouls);
    }
  }

  startNewMatch(matchConfig = this.matchConfig) {
    this.setupTeams(matchConfig);
    this.score = [0, 0];
    this.fouls = [0, 0];
    this.saves = [0, 0];
    this.shots = [0, 0];
    this.matchTime = PHYSICS.MATCH_DURATION;
    this.state = 'INTRO';
    this.introElapsed = 0;
    this.stateTimer = 6.2;
    this.goalScorer = null;
    this.setPiece = null;
    this.passReceive = null;
    this.aimArrow.visible = false;
    this.setupIntroLineup();
    this.hud.showIntroOverlay(this.preset.home, 'TU EQUIPO');
  }

  setupIntroLineup() {
    this.ball.reset(0, 2.2);
    const homePlayers = this.players.filter((p) => p.team === 0);
    const awayPlayers = this.players.filter((p) => p.team === 1);

    homePlayers.forEach((p, idx) => {
      p.pos.set(-11 + idx * 2.1, 0, -1.5);
      p.vel.set(0, 0, 0);
      p.facing = 0; // Face south broadcast camera
      p.visual.root.visible = true;
      p.visual.root.position.copy(p.pos);
      p.visual.root.rotation.y = 0;
      p.visual.nameTag.visible = true;
    });

    awayPlayers.forEach((p, idx) => {
      p.pos.set(2.6 + idx * 2.1, 0, -1.5);
      p.vel.set(0, 0, 0);
      p.facing = 0;
      p.visual.root.visible = true;
      p.visual.root.position.copy(p.pos);
      p.visual.root.rotation.y = 0;
      p.visual.nameTag.visible = true;
    });

    this.camPos.set(-13, 4.2, 10.5);
    this.camLook.set(-7, 1.4, -1.5);
  }

  finishIntroAndKickoff() {
    this.hud.hideCutsceneOverlays();
    if (this.netMode === 'host') {
      this.emitNet({ type: 'event', kind: 'hideCutscene' });
      this.emitNet({ type: 'event', kind: 'audio', sound: 'whistle', arg: false });
    }
    this.state = 'PLAYING';
    this.stateTimer = 0;
    this.resetKickoff(0);
    audio.playWhistle(false);
    this.emitBanner('¡PITAZO INICIAL!', `${this.preset.home.name} vs ${this.preset.away.name}`, 'info', 2.0);
  }

  skipCutscene() {
    if (this.netMode === 'guest') {
      this.emitNet({ type: 'action', action: 'skip' });
      return;
    }
    if (this.state === 'INTRO') {
      this.finishIntroAndKickoff();
    } else if (this.state === 'GOAL' && this.goalElapsed > 0.7) {
      this.finishGoalCelebration();
    }
  }

  finishGoalCelebration() {
    this.hud.hideCutsceneOverlays();
    if (this.netMode === 'host') {
      this.emitNet({ type: 'event', kind: 'hideCutscene' });
      this.emitNet({ type: 'event', kind: 'audio', sound: 'whistle', arg: false });
    }
    for (const p of this.players) {
      p.visual.body.position.y = 0;
      p.visual.body.rotation.set(0, 0, 0);
      p.visual.leftArm.rotation.set(0, 0, 0);
      p.visual.rightArm.rotation.set(0, 0, 0);
      p.visual.leftLeg.rotation.set(0, 0, 0);
      p.visual.rightLeg.rotation.set(0, 0, 0);
    }
    this.goalScorer = null;
    this.activeCelebration = null;
    this.celebrationTimer = 0;
    this.state = 'PLAYING';
    this.resetKickoff(1 - this.lastGoalTeam);
    audio.playWhistle(false);
  }

  triggerCelebration(type) {
    if (this.netMode === 'guest') {
      this.emitNet({ type: 'action', action: 'celeb', value: type });
      this.hud.hideCelebrationPicker();
      return;
    }
    if (this.state !== 'GOAL' || !this.goalScorer) return;
    this.activeCelebration = type;
    this.celebrationTimer = 0;
    // Ensure enough time to enjoy the full celebration animation
    this.stateTimer = Math.max(this.stateTimer, 3.0);

    const labels = {
      siuuu: ['¡SIUUUUU!', 'Celebración estilo Cristiano Ronaldo'],
      messi: ['¡AL CIELO!', 'Celebración estilo Lionel Messi'],
      yamal: ['¡304!', 'Celebración estilo Lamine Yamal'],
      steevin: ['¡BACKFLIP STEEVIN!', 'Celebración Super Estrella'],
    };
    const [title, sub] = labels[type] || ['¡GOOOOOL!', ''];
    this.emitBanner(title, `${this.goalScorer.name} — ${sub}`, 'goal', 2.4);
    this.hud.hideCelebrationPicker();
    if (this.netMode === 'host') this.emitNet({ type: 'event', kind: 'hideCelebPicker' });
  }

  getDefaultCelebration(scorer) {
    if (!scorer) return 'siuuu';
    if (scorer.shortName === 'CRISTIANO') return 'siuuu';
    if (scorer.shortName === 'MESSI') return 'messi';
    if (scorer.shortName === 'YAMAL') return 'yamal';
    if (scorer.shortName === 'STEEVIN') return 'steevin';
    return 'messi';
  }

  resetKickoff(kickoffTeam = 0) {
    this.ball.reset(0, 0);
    this.isChargingShot = false;
    this.shotCharge = 0;
    this.passReceive = null;

    for (const p of this.players) {
      p.pos.copy(p.homePos);
      p.vel.set(0, 0, 0);
      p.tackleTimer = 0;
      p.tackleCooldown = 0;
      p.stunTimer = 0;
      p.diveTimer = 0;
      p.facing = p.team === 0 ? Math.PI / 2 : -Math.PI / 2;
      p.visual.root.visible = true;
      p.visual.root.position.copy(p.pos);
    }

    // Place kickoff striker near center
    const striker = this.players.find((p) => p.team === kickoffTeam && p.role === 'FWD');
    if (striker) {
      striker.pos.set(kickoffTeam === 0 ? -1.4 : 1.4, 0, 0);
      if (kickoffTeam === 0) this.activePlayer = striker;
    }
  }

  cycleCamera() {
    this.cameraModeIndex = (this.cameraModeIndex + 1) % CAMERA_MODES.length;
    const mode = CAMERA_MODES[this.cameraModeIndex];
    this.hud.setCameraLabel(mode.label);
    this.hud.showBanner(`CÁMARA: ${mode.label.toUpperCase()}`, '', 'subtle', 1.4);
  }

  onKeyDown(code) {
    if (this.keys.has(code)) return;
    this.keys.add(code);

    if (code === 'KeyC') {
      this.cycleCamera();
      return;
    }

    if (this.netMode === 'guest') {
      if (this.state === 'INTRO') {
        if (code === 'Space' || code === 'Enter' || code === 'KeyE') this.emitNet({ type: 'action', action: 'skip' });
        return;
      }
      if (this.state === 'GOAL') {
        if (this.lastGoalTeam === 1) {
          if (code === 'Digit1') { this.triggerCelebration('siuuu'); return; }
          if (code === 'Digit2') { this.triggerCelebration('messi'); return; }
          if (code === 'Digit3') { this.triggerCelebration('yamal'); return; }
          if (code === 'Digit4') { this.triggerCelebration('steevin'); return; }
        }
        if (code === 'Space' || code === 'Enter') this.emitNet({ type: 'action', action: 'skip' });
        return;
      }
      if (code === 'Space' || code === 'KeyX') this.emitNet({ type: 'action', action: 'shootStart' });
      else if (code === 'KeyE' || code === 'KeyZ') this.emitNet({ type: 'action', action: 'pass' });
      else if (code === 'KeyQ') this.emitNet({ type: 'action', action: 'specialStart' });
      return;
    }

    if (this.state === 'INTRO') {
      if (code === 'Space' || code === 'Enter' || code === 'KeyE') {
        this.skipCutscene();
      }
      return;
    }

    if (this.state === 'GOAL') {
      if (this.lastGoalTeam === 0) {
        if (code === 'Digit1') { this.triggerCelebration('siuuu'); return; }
        if (code === 'Digit2') { this.triggerCelebration('messi'); return; }
        if (code === 'Digit3') { this.triggerCelebration('yamal'); return; }
        if (code === 'Digit4') { this.triggerCelebration('steevin'); return; }
      }
      if (code === 'Space' || code === 'Enter') {
        this.skipCutscene();
      }
      return;
    }

    if (this.state === 'SET_PIECE' && this.setPiece?.team === 0) {
      if (code === 'Space' || code === 'KeyX') {
        this.isChargingShot = true;
        this.shotCharge = 0;
      } else if (code === 'KeyE' || code === 'KeyZ') {
        this.executeSetPiecePass();
      }
      return;
    }

    if (this.state !== 'PLAYING') return;

    const hasBall = Boolean(
      this.ball.owner &&
      this.ball.owner.team === 0 &&
      (this.ball.owner === this.activePlayer || this.ball.owner.role === 'GK')
    );

    if (code === 'Space' || code === 'KeyX') {
      if (hasBall) {
        this.isChargingShot = true;
        this.shotCharge = 0;
      } else {
        this.triggerSlideTackle(this.activePlayer);
      }
    } else if (code === 'KeyE' || code === 'KeyZ') {
      if (hasBall) {
        this.performPass(this.ball.owner, false);
      } else {
        this.switchToBestDefender();
      }
    } else if (code === 'KeyQ') {
      if (hasBall) {
        this.performPass(this.ball.owner, true);
      } else {
        this.gkRushActive = true;
        this.triggerManualGkSaveBoost();
      }
    }
  }

  onKeyUp(code) {
    this.keys.delete(code);

    if (this.netMode === 'guest') {
      if (code === 'Space' || code === 'KeyX') this.emitNet({ type: 'action', action: 'shootEnd' });
      else if (code === 'KeyQ') this.emitNet({ type: 'action', action: 'specialEnd' });
      return;
    }

    if (code === 'KeyQ') {
      this.gkRushActive = false;
    }

    if ((code === 'Space' || code === 'KeyX') && this.isChargingShot) {
      this.isChargingShot = false;
      if (this.state === 'SET_PIECE' && this.setPiece?.team === 0) {
        this.executeSetPieceShot(this.shotCharge);
      } else if (this.state === 'PLAYING' && this.ball.owner && this.ball.owner.team === 0) {
        this.performShot(this.ball.owner, this.shotCharge);
      }
      this.shotCharge = 0;
    }
  }

  setTouchMove(x, z, autoSprint = false) {
    this.touchMove.x = x;
    this.touchMove.z = z;
    this.touchMove.autoSprint = autoSprint;
  }

  setTouchSprint(active) {
    this.touchSprint = active;
  }

  touchShootStart() {
    if (this.netMode === 'guest') {
      this.emitNet({ type: 'action', action: 'shootStart' });
      return;
    }
    if (this.state === 'SET_PIECE' && this.setPiece?.team === 0) {
      this.isChargingShot = true;
      this.shotCharge = 0;
      return;
    }
    if (this.state !== 'PLAYING') return;
    const hasBall = Boolean(
      this.ball.owner &&
      this.ball.owner.team === 0 &&
      (this.ball.owner === this.activePlayer || this.ball.owner.role === 'GK')
    );
    if (hasBall) {
      this.isChargingShot = true;
      this.shotCharge = 0;
    } else {
      this.triggerSlideTackle(this.activePlayer);
    }
  }

  touchShootEnd() {
    if (this.netMode === 'guest') {
      this.emitNet({ type: 'action', action: 'shootEnd' });
      return;
    }
    if (!this.isChargingShot) return;
    this.isChargingShot = false;
    if (this.state === 'SET_PIECE' && this.setPiece?.team === 0) {
      this.executeSetPieceShot(this.shotCharge);
    } else if (this.state === 'PLAYING' && this.ball.owner && this.ball.owner.team === 0) {
      this.performShot(this.ball.owner, this.shotCharge);
    }
    this.shotCharge = 0;
  }

  touchPass() {
    if (this.netMode === 'guest') {
      this.emitNet({ type: 'action', action: 'pass' });
      return;
    }
    if (this.state === 'SET_PIECE' && this.setPiece?.team === 0) {
      this.executeSetPiecePass();
      return;
    }
    if (this.state !== 'PLAYING') return;
    const hasBall = Boolean(
      this.ball.owner &&
      this.ball.owner.team === 0 &&
      (this.ball.owner === this.activePlayer || this.ball.owner.role === 'GK')
    );
    if (hasBall) {
      this.performPass(this.ball.owner, false);
    } else {
      this.switchToBestDefender();
    }
  }

  touchSpecialStart() {
    if (this.netMode === 'guest') {
      this.emitNet({ type: 'action', action: 'specialStart' });
      return;
    }
    if (this.state !== 'PLAYING') return;
    const hasBall = Boolean(
      this.ball.owner &&
      this.ball.owner.team === 0 &&
      (this.ball.owner === this.activePlayer || this.ball.owner.role === 'GK')
    );
    if (hasBall) {
      this.performPass(this.ball.owner, true);
    } else {
      this.gkRushActive = true;
      this.triggerManualGkSaveBoost();
    }
  }

  touchSpecialEnd() {
    if (this.netMode === 'guest') {
      this.emitNet({ type: 'action', action: 'specialEnd' });
      return;
    }
    this.gkRushActive = false;
  }

  getMovementInput() {
    let ix = 0;
    let iz = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) iz -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) iz += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) ix -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) ix += 1;

    if (ix === 0 && iz === 0 && (Math.abs(this.touchMove.x) > 0.04 || Math.abs(this.touchMove.z) > 0.04)) {
      ix = this.touchMove.x;
      iz = this.touchMove.z;
    }

    // In Pro camera, align controls with camera forward/right
    if (CAMERA_MODES[this.cameraModeIndex].id === 'pro' && (ix !== 0 || iz !== 0)) {
      const fwd = new THREE.Vector3();
      this.camera.getWorldDirection(fwd);
      fwd.y = 0;
      fwd.normalize();
      const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
      const wx = right.x * ix - fwd.x * iz;
      const wz = right.z * ix - fwd.z * iz;
      const len = Math.hypot(wx, wz) || 1;
      const mag = Math.min(1, Math.hypot(ix, iz));
      return { x: (wx / len) * mag, z: (wz / len) * mag };
    }

    const len = Math.hypot(ix, iz);
    if (len > 1) return { x: ix / len, z: iz / len };
    return { x: ix, z: iz };
  }

  switchToBestDefender() {
    this.switchToBestDefenderForTeam(0);
  }

  switchToBestDefenderForTeam(team) {
    const cur = team === 0 ? this.activePlayer : this.activePlayer2;
    const candidates = this.players.filter((p) => p.team === team && p.role !== 'GK' && p !== cur);
    if (!candidates.length) return;
    candidates.sort((a, b) => a.pos.distanceTo(this.ball.pos) - b.pos.distanceTo(this.ball.pos));
    if (team === 0) {
      this.activePlayer = candidates[0];
      this.manualSwitchLock = 0.8;
      this.passReceive = null;
    } else {
      this.activePlayer2 = candidates[0];
      this.manualSwitchLock2 = 0.8;
      this.passReceive2 = null;
    }
  }

  triggerManualGkSaveBoost() {
    this.triggerManualGkSaveBoostForTeam(0);
  }

  triggerManualGkSaveBoostForTeam(team) {
    const gk = this.players.find((p) => p.team === team && p.role === 'GK');
    if (!gk || gk.diveTimer > 0) return;
    const incoming = team === 0 ? this.ball.vel.x < -5 && this.ball.pos.x < -12 : this.ball.vel.x > 5 && this.ball.pos.x > 12;
    if (incoming) {
      const dz = this.ball.pos.z - gk.pos.z;
      gk.diveDir = Math.sign(dz) || 1;
      gk.diveTimer = 0.55;
      gk.vel.z = gk.diveDir * 11.5;
    }
  }

  performPass(player, throughBall = false) {
    const isP1 = player.team === 0;
    const isP2 = player.team === 1 && this.netMode === 'host';
    const isHuman = isP1 || isP2;
    const input = isP1 ? this.getMovementInput() : isP2 ? this.remoteInput : { x: 0, z: 0 };
    let aimX = isHuman && (input.x !== 0 || input.z !== 0) ? input.x : isHuman ? Math.sin(player.facing) : -1;
    let aimZ = isHuman && (input.x !== 0 || input.z !== 0) ? input.z : isHuman ? Math.cos(player.facing) : 0;
    const aimLen = Math.hypot(aimX, aimZ) || 1;
    aimX /= aimLen;
    aimZ /= aimLen;

    const teammates = this.players.filter((p) => p.team === player.team && p !== player);
    let best = null;
    let bestScore = -Infinity;

    for (const mate of teammates) {
      const dx = mate.pos.x - player.pos.x;
      const dz = mate.pos.z - player.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 2.2) continue;
      const dot = (dx / dist) * aimX + (dz / dist) * aimZ;
      const score = dot * 4.2 - dist * 0.025 + (mate.role !== 'GK' ? 0.5 : -0.9);
      if (score > bestScore) {
        bestScore = score;
        best = mate;
      }
    }

    let dirX = aimX;
    let dirZ = aimZ;
    let power = throughBall ? 21 : 17.5;

    if (best) {
      const lead = throughBall ? 4.2 : 1.2;
      const leadX = best.pos.x + (player.team === 0 ? lead : -lead);
      const leadZ = best.pos.z + best.vel.z * 0.25;
      dirX = leadX - player.pos.x;
      dirZ = leadZ - player.pos.z;
      const dist = Math.hypot(dirX, dirZ);
      power = THREE.MathUtils.clamp(dist * 0.85 + (throughBall ? 6.5 : 4.5), 12, 26);
      if (player.team === 0 && best.role !== 'GK') {
        this.activePlayer = best;
        this.passReceive = { player: best, timer: 2.2 };
      } else if (isP2 && best.role !== 'GK') {
        this.activePlayer2 = best;
        this.passReceive2 = { player: best, timer: 2.2 };
      }
    }

    player.facing = Math.atan2(dirX, dirZ);
    player.kickAnim = 0.24;
    this.ball.kick(dirX, dirZ, power, throughBall ? 2.4 : 0.7, player, 0);
    audio.playKick(0.45);
    if (this.netMode === 'host') this.emitNet({ type: 'event', kind: 'audio', sound: 'kick', arg: 0.45 });
  }

  performShot(player, charge = 0.65) {
    const targetGoalX = player.team === 0 ? PITCH.HALF_L : -PITCH.HALF_L;
    const isP1 = player.team === 0;
    const isP2 = player.team === 1 && this.netMode === 'host';
    const input = isP1 ? this.getMovementInput() : isP2 ? this.remoteInput : { x: 0, z: 0 };

    // Assisted aim toward goal corners (human players use their own direction)
    let targetZ = THREE.MathUtils.clamp(input.z * 4.2, -PITCH.GOAL_HALF_W + 0.55, PITCH.GOAL_HALF_W - 0.55);
    if ((!isP1 && !isP2) || Math.abs(input.z) < 0.1) {
      const oppGk = this.players.find((p) => p.team !== player.team && p.role === 'GK');
      targetZ = oppGk && oppGk.pos.z > 0 ? -3.1 : 3.1;
    }

    const dirX = targetGoalX - player.pos.x;
    const dirZ = targetZ - player.pos.z;
    const shootStat = player.stats?.shoot || 1.0;
    const c = THREE.MathUtils.clamp(charge, 0, 1);

    // FIFA-style power & loft curve: soft tap = low & gentle, sweet spot = crisp & rising, overcharge = rockets high
    let power;
    let loft;
    if (c < 0.25) {
      const t = c / 0.25;
      power = THREE.MathUtils.lerp(11, 18.5, t) * shootStat;
      loft = THREE.MathUtils.lerp(0.35, 1.5, t);
    } else if (c <= 0.85) {
      const t = (c - 0.25) / 0.6;
      power = THREE.MathUtils.lerp(18.5, 35.5, t) * shootStat;
      loft = THREE.MathUtils.lerp(1.5, 7.2, t);
    } else {
      const t = (c - 0.85) / 0.15;
      power = THREE.MathUtils.lerp(35.5, 42, t) * shootStat;
      loft = THREE.MathUtils.lerp(7.2, 12.6, t);
    }

    // Star player finesse curve + realistic topspin dip
    let curve = 0;
    let topspin = 0.55 + c * 1.45;
    if (player.shortName === 'STEEVIN') {
      curve = -Math.sign(targetZ) * (1.2 + c * 2.1);
      topspin = 0.9 + c * 1.8;
    } else if (player.shortName === 'MESSI' || player.shortName === 'YAMAL') {
      curve = -Math.sign(targetZ) * (0.9 + c * 1.7);
      topspin = 0.8 + c * 1.5;
    } else if (player.shortName === 'CRISTIANO') {
      curve = (Math.random() - 0.5) * (0.4 + c * 1.0); // Knuckleball
      topspin = 1.1 + c * 2.1; // Famous Cristiano dipping strike
    }

    player.facing = Math.atan2(dirX, dirZ);
    player.kickAnim = 0.32;
    this.ball.kick(dirX, dirZ, power, loft, player, curve, topspin);
    this.shots[player.team]++;
    audio.playKick(0.35 + c * 0.75);
  }

  triggerSlideTackle(player, overrideInput = null) {
    if (!player || player.tackleCooldown > 0 || player.tackleTimer > 0 || player.stunTimer > 0) return;
    const input = overrideInput || this.getMovementInput();
    let dx = input.x;
    let dz = input.z;
    if (dx === 0 && dz === 0) {
      dx = this.ball.pos.x - player.pos.x;
      dz = this.ball.pos.z - player.pos.z;
    }
    const len = Math.hypot(dx, dz) || 1;
    player.tackleDir.set(dx / len, 0, dz / len);
    player.facing = Math.atan2(player.tackleDir.x, player.tackleDir.z);
    player.tackleTimer = PHYSICS.TACKLE_DURATION;
    player.tackleCooldown = PHYSICS.TACKLE_COOLDOWN;
    player.tackleHitBall = false;
  }

  callFoul(offender, victim) {
    this.fouls[offender.team]++;
    offender.yellowCards++;
    victim.stunTimer = 0.9;
    this.isChargingShot = false;
    this.shotCharge = 0;
    audio.playWhistle(true);

    const fouledTeam = victim.team;
    const attackSide = fouledTeam === 0 ? 1 : -1;
    const inPenaltyBox =
      (attackSide === 1 && victim.pos.x >= PITCH.HALF_L - PITCH.BOX_DEPTH && Math.abs(victim.pos.z) <= PITCH.BOX_HALF_W) ||
      (attackSide === -1 && victim.pos.x <= -(PITCH.HALF_L - PITCH.BOX_DEPTH) && Math.abs(victim.pos.z) <= PITCH.BOX_HALF_W);

    const spotX = inPenaltyBox
      ? attackSide * (PITCH.HALF_L - PITCH.PENALTY_SPOT_DIST)
      : THREE.MathUtils.clamp(victim.pos.x, -PITCH.HALF_L + 4, PITCH.HALF_L - 4);
    const spotZ = inPenaltyBox ? 0 : THREE.MathUtils.clamp(victim.pos.z, -PITCH.HALF_W + 3, PITCH.HALF_W - 3);

    const cardText = offender.yellowCards >= 2 ? `🟥 Amarilla #${offender.yellowCards} a ${offender.shortName}` : `🟨 Tarjeta amarilla a ${offender.shortName}`;
    this.hud.showBanner(
      inPenaltyBox ? '¡PENAL!' : '¡FALTA! TIRO LIBRE',
      `${cardText} sobre ${victim.shortName}`,
      'foul',
      2.4
    );

    this.setupSetPiece(fouledTeam, spotX, spotZ, inPenaltyBox);
  }

  setupSetPiece(team, spotX, spotZ, isPenalty) {
    this.state = 'SET_PIECE';
    this.ball.reset(spotX, spotZ);

    const attackGoalX = team === 0 ? PITCH.HALF_L : -PITCH.HALF_L;
    const distToGoal = Math.hypot(attackGoalX - spotX, spotZ);
    const isHumanTaker = team === 0 || (team === 1 && this.netMode === 'host');
    const isFirstPersonAim = isHumanTaker && (isPenalty || distToGoal <= 32);
    const taker = this.players.find((p) => p.team === team && p.star) || this.players.find((p) => p.team === team && p.role === 'FWD');
    const dirToGoalX = attackGoalX - spotX;
    const dirToGoalZ = 0 - spotZ;
    const baseAngle = Math.atan2(dirToGoalX, dirToGoalZ);

    if (taker) {
      taker.pos.set(spotX - Math.sin(baseAngle) * 1.6, 0, spotZ - Math.cos(baseAngle) * 1.6);
      taker.facing = baseAngle;
      taker.vel.set(0, 0, 0);
      if (team === 0) this.activePlayer = taker;
    }

    // Position defenders: wall for free kick, outside box for penalty
    const defenders = this.players.filter((p) => p.team !== team && p.role !== 'GK');
    defenders.forEach((d, idx) => {
      d.vel.set(0, 0, 0);
      d.tackleTimer = 0;
      if (isPenalty) {
        const edgeX = attackGoalX - Math.sign(attackGoalX) * (PITCH.BOX_DEPTH + 2.5);
        d.pos.set(edgeX, 0, (idx - 1.5) * 4.5);
      } else {
        // Mini 2-man wall 8m toward goal
        const dist = idx < 2 ? 7.8 : 13;
        const lateral = idx === 0 ? -0.6 : idx === 1 ? 0.6 : (idx - 2) * 6;
        const perpX = -Math.cos(baseAngle);
        const perpZ = Math.sin(baseAngle);
        d.pos.set(
          THREE.MathUtils.clamp(spotX + Math.sin(baseAngle) * dist + perpX * lateral, -PITCH.HALF_L + 2, PITCH.HALF_L - 2),
          0,
          THREE.MathUtils.clamp(spotZ + Math.cos(baseAngle) * dist + perpZ * lateral, -PITCH.HALF_W + 2, PITCH.HALF_W - 2)
        );
      }
      d.facing = Math.atan2(spotX - d.pos.x, spotZ - d.pos.z);
    });

    // Position opposing GK on goal line
    const oppGk = this.players.find((p) => p.team !== team && p.role === 'GK');
    if (oppGk) {
      oppGk.pos.set(attackGoalX - Math.sign(attackGoalX) * 1.6, 0, 0);
      oppGk.vel.set(0, 0, 0);
      oppGk.diveTimer = 0;
    }

    this.setPiece = {
      team,
      taker,
      spotX,
      spotZ,
      isPenalty,
      isFirstPersonAim,
      aimAngle: baseAngle,
      baseAngle,
      aiDelay: 1.35,
    };

    if (isFirstPersonAim && taker) {
      taker.visual.root.visible = false;
    }

    if (team === 0) {
      this.aimArrow.visible = true;
      this.aimArrow.position.set(spotX, 0.04, spotZ);
      this.aimArrow.rotation.y = baseAngle;
    } else {
      this.aimArrow.visible = false;
    }
  }

  setupCornerKick(team, cornerX, cornerZ) {
    this.state = 'SET_PIECE';
    this.ball.reset(cornerX, cornerZ);
    this.isChargingShot = false;
    this.shotCharge = 0;
    this.passReceive = null;
    audio.playWhistle(false);

    const attackGoalX = team === 0 ? PITCH.HALF_L : -PITCH.HALF_L;
    const inwardSign = team === 0 ? -1 : 1;
    // Aim initially toward the penalty spot / 6-yard box
    const targetX = attackGoalX + inwardSign * 8.5;
    const targetZ = 0;
    const baseAngle = Math.atan2(targetX - cornerX, targetZ - cornerZ);

    const teamOutfield = this.players.filter((p) => p.team === team && p.role !== 'GK');
    const taker = teamOutfield.find((p) => p.role === 'MID') || teamOutfield.find((p) => p.star) || teamOutfield[0];

    if (taker) {
      taker.pos.set(
        THREE.MathUtils.clamp(cornerX - Math.sin(baseAngle) * 1.4, -PITCH.HALF_L - 0.3, PITCH.HALF_L + 0.3),
        0,
        THREE.MathUtils.clamp(cornerZ - Math.cos(baseAngle) * 1.4, -PITCH.HALF_W - 0.3, PITCH.HALF_W + 0.3)
      );
      taker.facing = baseAngle;
      taker.vel.set(0, 0, 0);
      if (team === 0) {
        this.activePlayer = taker;
        taker.visual.root.visible = false;
      }
    }

    // Position attacking teammates inside the penalty box ready for the cross!
    const attackers = teamOutfield.filter((p) => p !== taker);
    const boxSlots = [
      [attackGoalX + inwardSign * 7.5, -3.5],
      [attackGoalX + inwardSign * 9.5, 1.5],
      [attackGoalX + inwardSign * 13.0, cornerZ > 0 ? -6.5 : 6.5],
    ];
    attackers.forEach((att, idx) => {
      const slot = boxSlots[idx] || [attackGoalX + inwardSign * 11, 0];
      att.pos.set(slot[0], 0, slot[1]);
      att.vel.set(0, 0, 0);
      att.facing = Math.atan2(attackGoalX - att.pos.x, 0 - att.pos.z);
    });

    // Position defenders marking inside the box
    const defenders = this.players.filter((p) => p.team !== team && p.role !== 'GK');
    const defSlots = [
      [attackGoalX + inwardSign * 5.8, cornerZ > 0 ? 3.5 : -3.5],
      [attackGoalX + inwardSign * 7.8, -1.5],
      [attackGoalX + inwardSign * 10.5, 3.2],
      [attackGoalX + inwardSign * 14.5, 0],
    ];
    defenders.forEach((d, idx) => {
      const slot = defSlots[idx] || [attackGoalX + inwardSign * 9, 0];
      d.pos.set(slot[0], 0, slot[1]);
      d.vel.set(0, 0, 0);
      d.tackleTimer = 0;
      d.facing = Math.atan2(cornerX - d.pos.x, cornerZ - d.pos.z);
    });

    const oppGk = this.players.find((p) => p.team !== team && p.role === 'GK');
    if (oppGk) {
      oppGk.pos.set(attackGoalX + inwardSign * 1.8, 0, cornerZ > 0 ? 1.4 : -1.4);
      oppGk.vel.set(0, 0, 0);
      oppGk.diveTimer = 0;
      oppGk.facing = Math.atan2(cornerX - oppGk.pos.x, cornerZ - oppGk.pos.z);
    }

    this.setPiece = {
      team,
      taker,
      spotX: cornerX,
      spotZ: cornerZ,
      isPenalty: false,
      isCorner: true,
      isFirstPersonAim: team === 0 || (team === 1 && this.netMode === 'host'),
      aimAngle: baseAngle,
      baseAngle,
      aiDelay: 1.35,
    };

    if (team === 0) {
      this.aimArrow.visible = true;
      this.aimArrow.position.set(cornerX, 0.04, cornerZ);
      this.aimArrow.rotation.y = baseAngle;
    } else {
      this.aimArrow.visible = false;
    }

    const teamName = team === 0 ? this.preset.home.name : this.preset.away.name;
    this.hud.showBanner('¡TIRO DE ESQUINA!', `Cobra ${taker ? taker.shortName : teamName}`, 'info', 2.0);
  }

  setupThrowIn(team, spotX, spotZ) {
    this.state = 'SET_PIECE';
    this.isChargingShot = false;
    this.shotCharge = 0;
    this.passReceive = null;
    audio.playWhistle(false);

    const zSign = spotZ >= 0 ? 1 : -1;
    const clampedX = THREE.MathUtils.clamp(spotX, -PITCH.HALF_L + 3.5, PITCH.HALF_L - 3.5);
    const lineZ = zSign * (PITCH.HALF_W + 0.15);
    // Point directly inward into the pitch (-Z from south sideline, +Z from north sideline)
    const baseAngle = zSign > 0 ? Math.PI : 0;

    const teamOutfield = this.players.filter((p) => p.team === team && p.role !== 'GK');
    teamOutfield.sort((a, b) => Math.hypot(a.pos.x - clampedX, a.pos.z - lineZ) - Math.hypot(b.pos.x - clampedX, b.pos.z - lineZ));
    const taker = teamOutfield[0];

    if (taker) {
      taker.pos.set(clampedX, 0, lineZ);
      taker.facing = baseAngle;
      taker.vel.set(0, 0, 0);
      if (team === 0) this.activePlayer = taker;
    }

    // Place ball overhead in the thrower's hands
    this.ball.reset(clampedX, lineZ);
    this.ball.pos.set(clampedX, 2.05, lineZ);
    this.ball.syncVisual();

    // Offer 2 open teammates inward from the touchline
    const attackDir = team === 0 ? 1 : -1;
    const mates = teamOutfield.filter((p) => p !== taker);
    mates.forEach((m, idx) => {
      const rx = THREE.MathUtils.clamp(clampedX + attackDir * (idx === 0 ? 7.5 : -4.5), -PITCH.HALF_L + 5, PITCH.HALF_L - 5);
      const rz = zSign * (PITCH.HALF_W - (idx === 0 ? 7.5 : 13.5));
      m.pos.set(rx, 0, rz);
      m.vel.set(0, 0, 0);
      m.facing = Math.atan2(clampedX - rx, lineZ - rz);
    });

    // Keep opposing defenders at least 4.5m back from the throw-in spot
    for (const opp of this.players) {
      if (opp.team === team || opp.role === 'GK') continue;
      const dx = opp.pos.x - clampedX;
      const dz = opp.pos.z - lineZ;
      const d = Math.hypot(dx, dz);
      if (d < 4.5) {
        opp.pos.set(
          THREE.MathUtils.clamp(clampedX + (dx / (d || 1)) * 5.2, -PITCH.HALF_L + 4, PITCH.HALF_L - 4),
          0,
          THREE.MathUtils.clamp(lineZ - zSign * 5.5, -PITCH.HALF_W + 3, PITCH.HALF_W - 3)
        );
      }
      opp.vel.set(0, 0, 0);
      opp.tackleTimer = 0;
    }

    this.setPiece = {
      team,
      taker,
      spotX: clampedX,
      spotZ: lineZ,
      isPenalty: false,
      isCorner: false,
      isThrowIn: true,
      isFirstPersonAim: false,
      aimAngle: baseAngle,
      baseAngle,
      aiDelay: 1.0,
    };

    if (team === 0) {
      this.aimArrow.visible = true;
      this.aimArrow.position.set(clampedX, 0.08, zSign * (PITCH.HALF_W - 0.3));
      this.aimArrow.rotation.y = baseAngle;
    } else {
      this.aimArrow.visible = false;
    }

    const teamName = team === 0 ? this.preset.home.name : this.preset.away.name;
    this.hud.showBanner('SAQUE LATERAL', `Saca ${taker ? taker.shortName : teamName}`, 'subtle', 1.7);
  }

  executeSetPieceShot(charge) {
    if (!this.setPiece) return;
    const { taker, aimAngle, isPenalty, isCorner, isThrowIn, spotZ } = this.setPiece;
    const dirX = Math.sin(aimAngle);
    const dirZ = Math.cos(aimAngle);
    const shootStat = taker?.stats?.shoot || 1.0;
    const c = THREE.MathUtils.clamp(charge, 0, 1);

    let power;
    let loft;
    if (isThrowIn) {
      // Overhead throw-in: soft tap = short throw to feet, hold = long throw down the line
      power = THREE.MathUtils.lerp(10.5, 20.5, c);
      loft = THREE.MathUtils.lerp(2.2, 5.2, c);
    } else if (isCorner) {
      if (c < 0.25) {
        const t = c / 0.25;
        power = THREE.MathUtils.lerp(13, 20, t);
        loft = THREE.MathUtils.lerp(0.8, 3.2, t);
      } else if (c <= 0.82) {
        const t = (c - 0.25) / 0.57;
        power = THREE.MathUtils.lerp(20, 32, t) * Math.min(1.12, shootStat);
        loft = THREE.MathUtils.lerp(4.2, 9.6, t);
      } else {
        const t = (c - 0.82) / 0.18;
        power = THREE.MathUtils.lerp(32, 38, t);
        loft = THREE.MathUtils.lerp(9.6, 13.2, t);
      }
    } else if (c < 0.25) {
      // Soft / low shot under the wall or gentle placed penalty
      const t = c / 0.25;
      power = THREE.MathUtils.lerp(11.5, 18.5, t) * shootStat;
      loft = THREE.MathUtils.lerp(0.45, isPenalty ? 1.4 : 2.0, t);
    } else if (c <= 0.82) {
      // Sweet spot: clears wall cleanly and dips toward top corners
      const t = (c - 0.25) / 0.57;
      power = THREE.MathUtils.lerp(18.5, 34, t) * shootStat;
      loft = THREE.MathUtils.lerp(isPenalty ? 1.4 : 2.4, isPenalty ? 5.8 : 7.8, t);
    } else {
      // Overcharged: rockets high over the crossbar
      const t = (c - 0.82) / 0.18;
      power = THREE.MathUtils.lerp(34, 41, t) * shootStat;
      loft = THREE.MathUtils.lerp(isPenalty ? 5.8 : 7.8, 13.0, t);
    }

    const curve = isThrowIn
      ? 0
      : isCorner
        ? (spotZ > 0 ? -1 : 1) * (1.4 + c * 2.1)
        : taker && (taker.shortName === 'STEEVIN' || taker.shortName === 'MESSI' || taker.shortName === 'YAMAL')
          ? (aimAngle - this.setPiece.baseAngle) * (2.2 + c * 2.4)
          : 0;

    const topspin = isThrowIn ? 0.15 : isCorner ? 0.5 + c * 0.9 : 0.7 + c * 1.75;

    if (taker) {
      taker.visual.root.visible = true;
      taker.kickAnim = isThrowIn ? 0 : 0.35;
      taker.facing = aimAngle;
    }
    this.ball.kick(dirX, dirZ, power, loft, taker, curve, topspin);
    if (!isCorner && !isThrowIn) this.shots[this.setPiece.team]++;
    audio.playKick(isThrowIn ? 0.3 : 0.35 + c * 0.75);

    // Auto-activate receiving teammate on home corners or throw-ins!
    if ((isCorner || isThrowIn) && this.setPiece.team === 0) {
      const mates = this.players.filter((p) => p.team === 0 && p.role !== 'GK' && p !== taker);
      let targetMate = null;
      if (isThrowIn) {
        let bestDot = -Infinity;
        for (const m of mates) {
          const dx = m.pos.x - this.setPiece.spotX;
          const dz = m.pos.z - this.setPiece.spotZ;
          const dist = Math.hypot(dx, dz) || 1;
          const score = (dx / dist) * dirX + (dz / dist) * dirZ - dist * 0.02;
          if (score > bestDot) {
            bestDot = score;
            targetMate = m;
          }
        }
      } else {
        targetMate = mates.sort((a, b) => b.pos.x - a.pos.x)[0];
      }
      if (targetMate) {
        this.activePlayer = targetMate;
        this.passReceive = { player: targetMate, timer: 1.9 };
      }
    }

    this.setPiece = null;
    this.aimArrow.visible = false;
    this.state = 'PLAYING';
  }

  executeSetPiecePass() {
    if (!this.setPiece) return;
    if (this.setPiece.isThrowIn) {
      this.executeSetPieceShot(0.32);
      return;
    }
    const { taker } = this.setPiece;
    if (taker) taker.visual.root.visible = true;
    this.setPiece = null;
    this.aimArrow.visible = false;
    this.state = 'PLAYING';
    if (taker) this.performPass(taker, false);
  }

  update(dt) {
    if (this.netMode === 'guest') {
      this.updateGuest(dt);
      return;
    }

    if (this.state === 'MENU' || this.state === 'PAUSED' || this.state === 'FULL_TIME') {
      this.updateCamera(dt);
      this.updateHUD();
      return;
    }

    if (this.state === 'INTRO') {
      this.introElapsed += dt;
      this.stateTimer -= dt;
      // Switch lineup card halfway from Home to Away
      if (this.introElapsed >= 3.0 && this.introElapsed - dt < 3.0) {
        this.hud.showIntroOverlay(this.preset.away, 'EQUIPO RIVAL');
        if (this.netMode === 'host') this.emitNet({ type: 'event', kind: 'intro', team: 1 });
      }
      // Subtle breathing/idle animation during lineup
      for (const p of this.players) {
        p.visual.body.position.y = Math.sin(this.introElapsed * 3 + p.number) * 0.04;
      }
      if (this.stateTimer <= 0) {
        this.finishIntroAndKickoff();
      }
      this.updateCamera(dt);
      this.updateHUD();
      this.broadcastHostState(dt);
      return;
    }

    if (this.state === 'GOAL') {
      this.goalElapsed += dt;
      this.stateTimer -= dt;
      this.ball.update(dt);

      const scorer = this.goalScorer;
      if (scorer) {
        // Auto-trigger scorer's signature celebration after running for 1.6s if user hasn't picked one
        if (!this.activeCelebration && this.goalElapsed >= 1.6) {
          this.activeCelebration = this.getDefaultCelebration(scorer);
          this.celebrationTimer = 0;
          this.hud.hideCelebrationPicker();
        }

        const v = scorer.visual;
        if (!this.activeCelebration) {
          // Running toward the touchline/camera while user picks a celebration!
          const celebTargetX = THREE.MathUtils.clamp(scorer.pos.x * 0.65, -24, 24);
          this.steerPlayerToward(scorer, celebTargetX, 16, 8.4, dt);
          v.root.position.set(scorer.pos.x, 0, scorer.pos.z);
          v.root.rotation.y = scorer.facing;
          scorer.animTime += dt * 11;
          const swing = Math.sin(scorer.animTime) * 0.85;
          v.leftLeg.rotation.x = swing;
          v.rightLeg.rotation.x = -swing;
          v.leftArm.rotation.x = -2.3;
          v.rightArm.rotation.x = -2.3;
          v.leftArm.rotation.z = -0.3;
          v.rightArm.rotation.z = 0.3;
        } else {
          this.celebrationTimer += dt;
          const ct = this.celebrationTimer;
          scorer.vel.multiplyScalar(0.85);
          v.root.position.set(scorer.pos.x, 0, scorer.pos.z);

          if (this.activeCelebration === 'siuuu') {
            // Cristiano Ronaldo: high leap + 360° mid-air spin + wide power landing!
            if (ct < 0.72) {
              const p = ct / 0.72;
              v.body.position.y = Math.sin(p * Math.PI) * 1.45;
              v.body.rotation.set(0, p * Math.PI * 2, 0);
              v.leftArm.rotation.set(-2.4, 0, -0.35);
              v.rightArm.rotation.set(-2.4, 0, 0.35);
              v.leftLeg.rotation.set(0.3, 0, 0);
              v.rightLeg.rotation.set(-0.3, 0, 0);
            } else {
              v.body.position.y = 0;
              v.body.rotation.set(-0.08, 0, 0);
              v.root.rotation.y = 0; // Face camera!
              v.leftArm.rotation.set(0.15, 0, -1.15);
              v.rightArm.rotation.set(0.15, 0, 1.15);
              v.leftLeg.rotation.set(0, 0, -0.22);
              v.rightLeg.rotation.set(0, 0, 0.22);
            }
          } else if (this.activeCelebration === 'messi') {
            // Lionel Messi: calm gaze upward + both arms pointing straight to the sky
            v.root.rotation.y = lerpAngle(v.root.rotation.y, 0, Math.min(1, dt * 8));
            v.body.position.y = Math.sin(ct * 2.5) * 0.04;
            v.body.rotation.set(-0.14, 0, 0);
            v.leftArm.rotation.set(-3.02, 0, -0.14);
            v.rightArm.rotation.set(-3.02, 0, 0.14);
            v.leftLeg.rotation.set(0, 0, 0);
            v.rightLeg.rotation.set(0, 0, 0);
          } else if (this.activeCelebration === 'yamal') {
            // Lamine Yamal: iconic "304" hands-at-chest swagger bounce facing camera
            v.root.rotation.y = lerpAngle(v.root.rotation.y, 0, Math.min(1, dt * 10));
            const groove = Math.sin(ct * 9.5);
            v.body.position.y = Math.abs(groove) * 0.16;
            v.body.rotation.set(0.12, groove * 0.18, 0);
            v.leftArm.rotation.set(-1.35 + groove * 0.15, 0, 0.65);
            v.rightArm.rotation.set(-1.35 - groove * 0.15, 0, -0.65);
            v.leftLeg.rotation.set(groove * 0.18, 0, -0.12);
            v.rightLeg.rotation.set(-groove * 0.18, 0, 0.12);
          } else if (this.activeCelebration === 'steevin') {
            // Steevin Super Estrella: acrobatic 360° backflip + heroic flex victory pose!
            v.root.rotation.y = 0;
            if (ct < 0.85) {
              const p = ct / 0.85;
              v.body.position.y = Math.sin(p * Math.PI) * 2.05;
              v.body.rotation.set(-p * Math.PI * 2, 0, 0);
              v.leftArm.rotation.set(-2.6, 0, -0.4);
              v.rightArm.rotation.set(-2.6, 0, 0.4);
              v.leftLeg.rotation.set(0.6, 0, 0);
              v.rightLeg.rotation.set(0.6, 0, 0);
            } else {
              const pulse = Math.sin((ct - 0.85) * 6) * 0.08;
              v.body.position.y = 0;
              v.body.rotation.set(-0.08, 0, 0);
              v.leftArm.rotation.set(-1.9 + pulse, 0, -1.05);
              v.rightArm.rotation.set(-1.9 + pulse, 0, 1.05);
              v.leftLeg.rotation.set(0, 0, -0.2);
              v.rightLeg.rotation.set(0, 0, 0.2);
            }
          }
        }
      }

      for (const p of this.players) {
        if (p === scorer) continue;
        if (p.team === this.lastGoalTeam && p.role !== 'GK' && scorer) {
          this.steerPlayerToward(p, scorer.pos.x + ((p.number % 3) - 1) * 2.6, scorer.pos.z - 2.4, 6.8, dt);
          p.visual.root.position.set(p.pos.x, 0, p.pos.z);
          p.visual.root.rotation.y = p.facing;
          p.visual.leftArm.rotation.x = -2.2;
          p.visual.rightArm.rotation.x = -2.2;
        }
      }

      if (this.stateTimer <= 0) {
        this.finishGoalCelebration();
      }
      this.updateCamera(dt);
      this.updateHUD();
      this.broadcastHostState(dt);
      return;
    }

    if (this.state === 'SET_PIECE') {
      this.updateSetPiece(dt);
      this.updatePlayerVisuals(dt);
      this.updateCamera(dt);
      this.updateHUD();
      this.broadcastHostState(dt);
      return;
    }

    // PLAYING state
    this.matchTime = Math.max(0, this.matchTime - dt);
    if (this.matchTime <= 0) {
      this.state = 'FULL_TIME';
      audio.playWhistle(true);
      this.hud.showFullTime(this.score, this.preset, this.shots, this.saves, this.fouls);
      if (this.netMode === 'host') {
        this.emitNet({ type: 'event', kind: 'audio', sound: 'whistle', arg: true });
        this.emitNet({ type: 'event', kind: 'fulltime' });
        this.emitNet({ type: 'state', snapshot: this.buildSnapshot() });
      }
      return;
    }

    if (this.isChargingShot) {
      this.shotCharge = Math.min(1, this.shotCharge + dt * 1.15);
    }
    if (this.isChargingShot2) {
      this.shotCharge2 = Math.min(1, this.shotCharge2 + dt * 1.15);
    }

    this.updateHumanPlayer(dt);
    if (this.netMode === 'host') {
      this.updateRemoteHumanPlayer(dt);
    }
    this.updateAIPlayers(dt);
    this.resolvePlayerCollisions();

    this.ball.update(dt, {
      onPostHit: () => {
        audio.playPostHit();
        if (this.netMode === 'host') this.emitNet({ type: 'event', kind: 'audio', sound: 'post' });
        this.emitBanner('¡AL PALO!', 'Casi entra ese remate', 'subtle', 1.3);
      },
    });

    this.checkBallPickupsAndSaves();
    this.checkGoalsAndBounds();
    this.updatePlayerVisuals(dt);
    this.updateCamera(dt);
    this.updateHUD();
    this.broadcastHostState(dt);
  }

  broadcastHostState(dt) {
    if (this.netMode !== 'host') return;
    this.netSyncAccum += dt;
    if (this.netSyncAccum >= 0.04) {
      this.netSyncAccum = 0;
      this.emitNet({ type: 'state', snapshot: this.buildSnapshot() });
    }
  }

  updateGuest(dt) {
    // Send Guest's local movement input to Host at ~30Hz
    this.netSyncAccum += dt;
    if (this.netSyncAccum >= 0.033) {
      this.netSyncAccum = 0;
      const input = this.getMovementInput();
      const sprint = Boolean(
        this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchSprint || this.touchMove.autoSprint
      );
      this.emitNet({ type: 'input', moveX: input.x, moveZ: input.z, sprint });
    }

    // Smoothly interpolate ball and players from latest Host snapshot
    const snap = this.guestTargets;
    if (snap) {
      const k = Math.min(1, dt * 18);
      this.ball.pos.x = THREE.MathUtils.lerp(this.ball.pos.x, snap.b[0], k);
      this.ball.pos.y = THREE.MathUtils.lerp(this.ball.pos.y, snap.b[1], k);
      this.ball.pos.z = THREE.MathUtils.lerp(this.ball.pos.z, snap.b[2], k);
      this.ball.vel.set(snap.b[3], snap.b[4], snap.b[5]);
      this.ball.mesh.rotation.x += (this.ball.vel.z * dt) / PHYSICS.BALL_RADIUS;
      this.ball.mesh.rotation.z -= (this.ball.vel.x * dt) / PHYSICS.BALL_RADIUS;
      this.ball.syncVisual();

      for (let i = 0; i < this.players.length && i < snap.ps.length; i++) {
        const p = this.players[i];
        const s = snap.ps[i];
        p.pos.x = THREE.MathUtils.lerp(p.pos.x, s[0], k);
        p.pos.z = THREE.MathUtils.lerp(p.pos.z, s[1], k);
        p.facing = lerpAngle(p.facing, s[2], k);
        p.vel.set(s[3], 0, s[4]);
        p.stamina = s[5];
        p.tackleTimer = s[6];
        p.stunTimer = s[7];
        p.diveTimer = s[8];
        p.diveDir = s[9];
        p.kickAnim = s[10];
        p.visual.root.visible = Boolean(s[11]);
      }
    }

    if (this.state !== 'GOAL') {
      this.updatePlayerVisuals(dt);
    } else if (this.goalScorer) {
      this.updatePlayerVisuals(dt);
    }
    this.updateCamera(dt);
    this.updateHUD();
  }

  updateRemoteHumanPlayer(dt) {
    if (this.manualSwitchLock2 > 0) this.manualSwitchLock2 = Math.max(0, this.manualSwitchLock2 - dt);

    if (this.passReceive2) {
      this.passReceive2.timer -= dt;
      const ballSpeed = Math.hypot(this.ball.vel.x, this.ball.vel.z);
      if (this.ball.owner || this.passReceive2.timer <= 0 || (ballSpeed < 1.2 && this.passReceive2.timer < 1.8)) {
        this.passReceive2 = null;
      } else {
        const receiver = this.passReceive2.player;
        this.activePlayer2 = receiver;
        this.stepPlayerTimers(receiver, dt);
        if (receiver.stunTimer <= 0) {
          const interceptX = THREE.MathUtils.clamp(this.ball.pos.x + this.ball.vel.x * 0.22, -PITCH.HALF_L + 1, PITCH.HALF_L - 1);
          const interceptZ = THREE.MathUtils.clamp(this.ball.pos.z + this.ball.vel.z * 0.22, -PITCH.HALF_W + 1, PITCH.HALF_W - 1);
          const receiveSpeed = PHYSICS.BASE_SPEED * (receiver.stats?.pace || 1.0) * 1.15;
          this.steerPlayerToward(receiver, interceptX, interceptZ, receiveSpeed, dt);
        }
        return;
      }
    }

    if (this.ball.owner && this.ball.owner.team === 1 && this.ball.owner.role !== 'GK') {
      this.activePlayer2 = this.ball.owner;
    } else if (this.manualSwitchLock2 <= 0 && (!this.activePlayer2 || this.activePlayer2.tackleTimer <= 0)) {
      const distToBall = (player) => Math.hypot(player.pos.x - this.ball.pos.x, player.pos.z - this.ball.pos.z);
      let closest = null;
      let closestDist = Infinity;
      for (const candidate of this.players) {
        if (candidate.team === 1 && candidate.role !== 'GK' && candidate.stunTimer <= 0) {
          const d = distToBall(candidate);
          if (d < closestDist) {
            closestDist = d;
            closest = candidate;
          }
        }
      }
      if (closest && closest !== this.activePlayer2) {
        const currentDist = this.activePlayer2 ? distToBall(this.activePlayer2) : Infinity;
        if (closestDist + 1.2 < currentDist) {
          this.activePlayer2 = closest;
        }
      }
    }

    const p = this.activePlayer2;
    if (!p) return;
    this.stepPlayerTimers(p, dt);
    if (p.stunTimer > 0) {
      p.vel.multiplyScalar(0.85);
      return;
    }
    if (p.tackleTimer > 0) {
      p.vel.copy(p.tackleDir).multiplyScalar(PHYSICS.TACKLE_SPEED);
      p.pos.addScaledVector(p.vel, dt);
      this.clampPlayerToPitch(p);
      this.checkSlideTackleImpact(p);
      return;
    }

    const input = this.remoteInput;
    const sprinting = input.sprint && p.stamina > 6;
    const speedBase = PHYSICS.BASE_SPEED * (p.stats?.pace || 1.0);
    const hasBall = this.ball.owner === p;
    const maxSpeed = speedBase * (sprinting ? PHYSICS.SPRINT_MULT : 1.0) * (hasBall ? PHYSICS.DRIBBLE_SPEED_MULT : 1.0);

    if (Math.abs(input.x) > 0.04 || Math.abs(input.z) > 0.04) {
      p.vel.x = THREE.MathUtils.lerp(p.vel.x, input.x * maxSpeed, Math.min(1, dt * 14));
      p.vel.z = THREE.MathUtils.lerp(p.vel.z, input.z * maxSpeed, Math.min(1, dt * 14));
      p.facing = lerpAngle(p.facing, Math.atan2(input.x, input.z), Math.min(1, dt * 14));
      if (sprinting) p.stamina = Math.max(0, p.stamina - dt * 22);
      else p.stamina = Math.min(100, p.stamina + dt * 10);
    } else {
      p.vel.x *= Math.pow(0.08, dt);
      p.vel.z *= Math.pow(0.08, dt);
      p.stamina = Math.min(100, p.stamina + dt * 18);
    }

    p.pos.addScaledVector(p.vel, dt);
    this.clampPlayerToPitch(p);
  }

  updateSetPiece(dt) {
    if (!this.setPiece) return;
    if (this.setPiece.team === 0) {
      let rawLeftRight = 0;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) rawLeftRight -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) rawLeftRight += 1;
      if (rawLeftRight === 0 && Math.abs(this.touchMove.x) > 0.08) rawLeftRight = this.touchMove.x;

      let rawUpDown = 0;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) rawUpDown -= 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) rawUpDown += 1;
      if (rawUpDown === 0 && Math.abs(this.touchMove.z) > 0.08) rawUpDown = this.touchMove.z;

      // In first-person aim: Left/Right directly turns camera left/right; in throw-in: Left/Right sweeps along the sideline; in broadcast free kick: Up/Down or Left/Right
      const zSign = this.setPiece.spotZ >= 0 ? 1 : -1;
      const steer = this.setPiece.isThrowIn
        ? rawLeftRight * -zSign
        : this.setPiece.isFirstPersonAim
          ? -rawLeftRight
          : rawUpDown !== 0
            ? -rawUpDown
            : -rawLeftRight;
      const speed = this.setPiece.isFirstPersonAim ? 0.95 : 1.45;
      const maxSpread = this.setPiece.isThrowIn ? 1.15 : this.setPiece.isCorner ? 0.65 : 0.48;
      this.setPiece.aimAngle = THREE.MathUtils.clamp(
        this.setPiece.aimAngle + steer * dt * speed,
        this.setPiece.baseAngle - maxSpread,
        this.setPiece.baseAngle + maxSpread
      );
      this.aimArrow.rotation.y = this.setPiece.aimAngle;
      if (this.setPiece.isThrowIn && this.setPiece.taker) {
        this.setPiece.taker.facing = this.setPiece.aimAngle;
      }
      if (this.isChargingShot) {
        this.shotCharge = Math.min(1, this.shotCharge + dt * 1.1);
      }
    } else if (this.setPiece.team === 1 && this.netMode === 'host') {
      const zSign = this.setPiece.spotZ >= 0 ? 1 : -1;
      const steer = this.setPiece.isThrowIn
        ? this.remoteInput.x * -zSign
        : this.setPiece.isFirstPersonAim
          ? -this.remoteInput.x
          : Math.abs(this.remoteInput.z) > 0.08
            ? -this.remoteInput.z
            : -this.remoteInput.x;
      const speed = this.setPiece.isFirstPersonAim ? 0.95 : 1.45;
      const maxSpread = this.setPiece.isThrowIn ? 1.15 : this.setPiece.isCorner ? 0.65 : 0.48;
      this.setPiece.aimAngle = THREE.MathUtils.clamp(
        this.setPiece.aimAngle + steer * dt * speed,
        this.setPiece.baseAngle - maxSpread,
        this.setPiece.baseAngle + maxSpread
      );
      if (this.setPiece.isThrowIn && this.setPiece.taker) {
        this.setPiece.taker.facing = this.setPiece.aimAngle;
      }
      if (this.isChargingShot2) {
        this.shotCharge2 = Math.min(1, this.shotCharge2 + dt * 1.1);
      }
    } else {
      this.setPiece.aiDelay -= dt;
      if (this.setPiece.aiDelay <= 0) {
        this.setPiece.aimAngle = this.setPiece.baseAngle + (Math.random() - 0.5) * 0.28;
        this.executeSetPieceShot(0.55 + Math.random() * 0.35);
      }
    }
  }

  updateHumanPlayer(dt) {
    if (this.manualSwitchLock > 0) this.manualSwitchLock = Math.max(0, this.manualSwitchLock - dt);

    // Handle active pass-receive assist: receiver runs automatically to meet the ball until they catch it
    if (this.passReceive) {
      this.passReceive.timer -= dt;
      const ballSpeed = Math.hypot(this.ball.vel.x, this.ball.vel.z);
      if (this.ball.owner || this.passReceive.timer <= 0 || (ballSpeed < 1.2 && this.passReceive.timer < 1.8)) {
        this.passReceive = null;
      } else {
        const receiver = this.passReceive.player;
        this.activePlayer = receiver;
        this.stepPlayerTimers(receiver, dt);
        if (receiver.stunTimer <= 0) {
          const interceptX = THREE.MathUtils.clamp(this.ball.pos.x + this.ball.vel.x * 0.22, -PITCH.HALF_L + 1, PITCH.HALF_L - 1);
          const interceptZ = THREE.MathUtils.clamp(this.ball.pos.z + this.ball.vel.z * 0.22, -PITCH.HALF_W + 1, PITCH.HALF_W - 1);
          const receiveSpeed = PHYSICS.BASE_SPEED * (receiver.stats?.pace || 1.0) * 1.15;
          this.steerPlayerToward(receiver, interceptX, interceptZ, receiveSpeed, dt);
        }
        return;
      }
    }

    // Auto-switch to ball owner if a home outfield teammate has the ball
    if (this.ball.owner && this.ball.owner.team === 0 && this.ball.owner.role !== 'GK') {
      this.activePlayer = this.ball.owner;
    } else if (this.manualSwitchLock <= 0 && (!this.activePlayer || this.activePlayer.tackleTimer <= 0)) {
      // Automatically activate the home outfield player closest to the ball (loose ball or opponent possession)
      const distToBall = (player) => Math.hypot(player.pos.x - this.ball.pos.x, player.pos.z - this.ball.pos.z);
      let closest = null;
      let closestDist = Infinity;

      for (const candidate of this.players) {
        if (candidate.team === 0 && candidate.role !== 'GK' && candidate.stunTimer <= 0) {
          const d = distToBall(candidate);
          if (d < closestDist) {
            closestDist = d;
            closest = candidate;
          }
        }
      }

      if (closest && closest !== this.activePlayer) {
        const currentDist = this.activePlayer ? distToBall(this.activePlayer) : Infinity;
        // Small 1.2m hysteresis avoids rapid flickering when two teammates are almost equidistant
        if (closestDist + 1.2 < currentDist) {
          this.activePlayer = closest;
        }
      }
    }

    const p = this.activePlayer;
    if (!p) return;

    this.stepPlayerTimers(p, dt);
    if (p.stunTimer > 0) {
      p.vel.multiplyScalar(0.85);
      return;
    }

    if (p.tackleTimer > 0) {
      p.vel.copy(p.tackleDir).multiplyScalar(PHYSICS.TACKLE_SPEED);
      p.pos.addScaledVector(p.vel, dt);
      this.clampPlayerToPitch(p);
      this.checkSlideTackleImpact(p);
      return;
    }

    const input = this.getMovementInput();
    const sprinting =
      (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchSprint || this.touchMove.autoSprint) &&
      p.stamina > 6;
    const speedBase = PHYSICS.BASE_SPEED * (p.stats?.pace || 1.0);
    const hasBall = this.ball.owner === p;
    const maxSpeed = speedBase * (sprinting ? PHYSICS.SPRINT_MULT : 1.0) * (hasBall ? PHYSICS.DRIBBLE_SPEED_MULT : 1.0);

    if (input.x !== 0 || input.z !== 0) {
      p.vel.x = THREE.MathUtils.lerp(p.vel.x, input.x * maxSpeed, Math.min(1, dt * 14));
      p.vel.z = THREE.MathUtils.lerp(p.vel.z, input.z * maxSpeed, Math.min(1, dt * 14));
      const targetAngle = Math.atan2(input.x, input.z);
      p.facing = lerpAngle(p.facing, targetAngle, Math.min(1, dt * 14));
      if (sprinting) p.stamina = Math.max(0, p.stamina - dt * 22);
      else p.stamina = Math.min(100, p.stamina + dt * 10);
    } else {
      p.vel.x *= Math.pow(0.08, dt);
      p.vel.z *= Math.pow(0.08, dt);
      p.stamina = Math.min(100, p.stamina + dt * 18);
    }

    p.pos.addScaledVector(p.vel, dt);
    this.clampPlayerToPitch(p);
  }

  updateAIPlayers(dt) {
    // Identify closest AI presser on Away team
    const awayOutfield = this.players.filter((p) => p.team === 1 && p.role !== 'GK');
    awayOutfield.sort((a, b) => a.pos.distanceTo(this.ball.pos) - b.pos.distanceTo(this.ball.pos));
    const awayPresser = awayOutfield[0];

    for (const p of this.players) {
      if (p === this.activePlayer) continue;
      if (this.netMode === 'host' && p === this.activePlayer2) continue;
      this.stepPlayerTimers(p, dt);

      if (p.stunTimer > 0) {
        p.vel.multiplyScalar(0.85);
        continue;
      }

      if (p.role === 'GK') {
        this.updateGoalkeeperAI(p, dt);
        continue;
      }

      if (p.tackleTimer > 0) {
        p.vel.copy(p.tackleDir).multiplyScalar(PHYSICS.TACKLE_SPEED);
        p.pos.addScaledVector(p.vel, dt);
        this.clampPlayerToPitch(p);
        this.checkSlideTackleImpact(p);
        continue;
      }

      const speed = PHYSICS.BASE_SPEED * (p.stats?.pace || 1.0) * (p.team === 1 ? 0.94 : 0.96);

      // If AI player has the ball (Away team or Home GK)
      if (this.ball.owner === p) {
        this.updateAIBallCarrier(p, dt, speed);
        continue;
      }

      let targetX = p.homePos.x;
      let targetZ = p.homePos.z;
      const attackDir = p.team === 0 ? 1 : -1;
      const teamHasBall = this.ball.owner && this.ball.owner.team === p.team;

      if (p === awayPresser && (!this.ball.owner || this.ball.owner.team === 0)) {
        // Press the ball carrier or chase loose ball
        targetX = this.ball.pos.x;
        targetZ = this.ball.pos.z;

        // Occasional slide tackle if close behind/beside carrier
        const distToBall = p.pos.distanceTo(this.ball.pos);
        if (this.ball.owner && this.ball.owner.team === 0 && distToBall < 3.2 && distToBall > 1.6 && p.tackleCooldown <= 0 && Math.random() < dt * 0.35) {
          const dx = this.ball.owner.pos.x - p.pos.x;
          const dz = this.ball.owner.pos.z - p.pos.z;
          const len = Math.hypot(dx, dz) || 1;
          p.tackleDir.set(dx / len, 0, dz / len);
          p.facing = Math.atan2(dx, dz);
          p.tackleTimer = PHYSICS.TACKLE_DURATION;
          p.tackleCooldown = PHYSICS.TACKLE_COOLDOWN * 1.8;
          p.tackleHitBall = false;
        }
      } else if (teamHasBall) {
        // Make smart attacking support runs
        const shift = this.ball.pos.x * 0.45 + attackDir * (p.role === 'FWD' ? 14 : p.role === 'MID' ? 9 : 2);
        targetX = THREE.MathUtils.clamp(p.homePos.x * 0.4 + shift, -PITCH.HALF_L + 6, PITCH.HALF_L - 6);
        targetZ = THREE.MathUtils.clamp(p.homePos.z + (this.ball.pos.z - p.homePos.z) * 0.25, -PITCH.HALF_W + 4, PITCH.HALF_W - 4);
      } else {
        // Hold defensive shape shifted toward ball
        targetX = THREE.MathUtils.clamp(p.homePos.x + this.ball.pos.x * 0.32, -PITCH.HALF_L + 5, PITCH.HALF_L - 5);
        targetZ = THREE.MathUtils.clamp(p.homePos.z * 0.7 + this.ball.pos.z * 0.35, -PITCH.HALF_W + 4, PITCH.HALF_W - 4);
      }

      this.steerPlayerToward(p, targetX, targetZ, speed, dt);
    }
  }

  updateAIBallCarrier(p, dt, speed) {
    const goalX = p.team === 0 ? PITCH.HALF_L : -PITCH.HALF_L;
    const distToGoal = Math.hypot(goalX - p.pos.x, -p.pos.z);

    p.aiDecisionTimer -= dt;

    // Shoot when within range! (Steevin & Cristiano shoot from farther!)
    const shootRange = p.shortName === 'STEEVIN' ? 30 : p.shortName === 'CRISTIANO' ? 27 : 22;
    if (distToGoal < shootRange && p.aiDecisionTimer <= 0) {
      this.performShot(p, 0.55 + Math.random() * 0.38);
      p.aiDecisionTimer = 0.7;
      return;
    }

    // Pass if pressured by opponent
    const nearestOpp = this.players
      .filter((o) => o.team !== p.team && o.role !== 'GK')
      .sort((a, b) => a.pos.distanceTo(p.pos) - b.pos.distanceTo(p.pos))[0];

    if (nearestOpp && nearestOpp.pos.distanceTo(p.pos) < 3.6 && p.aiDecisionTimer <= 0) {
      if (Math.random() < 0.65) {
        this.performPass(p, Math.random() < 0.3);
        p.aiDecisionTimer = 0.6;
        return;
      }
    }

    // Dribble toward opponent goal while weaving slightly around defenders
    let targetZ = Math.sin(performance.now() * 0.0015 + p.number) * 6;
    if (nearestOpp && nearestOpp.pos.distanceTo(p.pos) < 7) {
      targetZ = p.pos.z + (p.pos.z > nearestOpp.pos.z ? 5 : -5);
    }
    this.steerPlayerToward(p, goalX, THREE.MathUtils.clamp(targetZ, -16, 16), speed * 0.9, dt);
  }

  updateGoalkeeperAI(gk, dt) {
    const side = gk.team === 0 ? -1 : 1;
    const goalLineX = side * (PITCH.HALF_L - 1.6);

    // If GK has caught the ball, quickly distribute to a teammate
    if (this.ball.owner === gk) {
      gk.aiDecisionTimer -= dt;
      if (gk.aiDecisionTimer <= 0) {
        this.performPass(gk, false);
        gk.aiDecisionTimer = 0.7;
      }
      return;
    }

    if (gk.diveTimer > 0) {
      gk.pos.z = THREE.MathUtils.clamp(gk.pos.z + gk.vel.z * dt, -PITCH.GOAL_HALF_W - 1.2, PITCH.GOAL_HALF_W + 1.2);
      return;
    }

    // Check if an incoming shot requires a dive!
    const ballMovingTowardGoal = (side === -1 && this.ball.vel.x < -7.5) || (side === 1 && this.ball.vel.x > 7.5);
    const distX = Math.abs(this.ball.pos.x - goalLineX);
    if (!this.ball.owner && ballMovingTowardGoal && distX < 18) {
      const timeToLine = distX / Math.abs(this.ball.vel.x);
      if (timeToLine < 0.85) {
        const predZ = this.ball.pos.z + this.ball.vel.z * timeToLine;
        if (Math.abs(predZ) <= PITCH.GOAL_HALF_W + 1.4 && Math.abs(predZ - gk.pos.z) > 0.9) {
          gk.diveDir = Math.sign(predZ - gk.pos.z);
          gk.diveTimer = 0.58;
          gk.vel.z = gk.diveDir * 10.5;
          gk.facing = side === -1 ? Math.PI / 2 : -Math.PI / 2;
          return;
        }
      }
    }

    // Normal positioning: track ball Z along goal line, rush out if Q pressed or 1v1
    const rushOut = (gk.team === 0 && this.gkRushActive) || (gk.team === 1 && this.netMode === 'host' && this.gkRushActive2);
    const desiredX = rushOut
      ? THREE.MathUtils.clamp(this.ball.pos.x, side === -1 ? -PITCH.HALF_L + 1.5 : PITCH.HALF_L - 11, side === -1 ? -PITCH.HALF_L + 11 : PITCH.HALF_L - 1.5)
      : goalLineX - side * Math.min(3.2, Math.max(0, 22 - distX) * 0.14);
    const desiredZ = THREE.MathUtils.clamp(this.ball.pos.z * 0.62, -PITCH.GOAL_HALF_W + 0.6, PITCH.GOAL_HALF_W - 0.6);

    this.steerPlayerToward(gk, desiredX, desiredZ, rushOut ? 9.6 : 7.8, dt);
    gk.facing = Math.atan2(this.ball.pos.x - gk.pos.x, this.ball.pos.z - gk.pos.z);
  }

  steerPlayerToward(p, tx, tz, speed, dt) {
    const dx = tx - p.pos.x;
    const dz = tz - p.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.45) {
      const nx = dx / dist;
      const nz = dz / dist;
      const targetSpeed = Math.min(speed, dist * 4.2);
      p.vel.x = THREE.MathUtils.lerp(p.vel.x, nx * targetSpeed, Math.min(1, dt * 10));
      p.vel.z = THREE.MathUtils.lerp(p.vel.z, nz * targetSpeed, Math.min(1, dt * 10));
      p.facing = lerpAngle(p.facing, Math.atan2(nx, nz), Math.min(1, dt * 10));
    } else {
      p.vel.x *= Math.pow(0.05, dt);
      p.vel.z *= Math.pow(0.05, dt);
    }
    p.pos.addScaledVector(p.vel, dt);
    this.clampPlayerToPitch(p);
  }

  stepPlayerTimers(p, dt) {
    if (p.tackleTimer > 0) p.tackleTimer = Math.max(0, p.tackleTimer - dt);
    if (p.tackleCooldown > 0) p.tackleCooldown = Math.max(0, p.tackleCooldown - dt);
    if (p.stunTimer > 0) p.stunTimer = Math.max(0, p.stunTimer - dt);
    if (p.diveTimer > 0) p.diveTimer = Math.max(0, p.diveTimer - dt);
    if (p.kickAnim > 0) p.kickAnim = Math.max(0, p.kickAnim - dt);
  }

  checkSlideTackleImpact(tackler) {
    // 1. Generous clean-ball window: if tackler reaches the ball, it's a clean tackle
    const ballDist = Math.hypot(this.ball.pos.x - tackler.pos.x, this.ball.pos.z - tackler.pos.z);
    if (ballDist < 1.55 && this.ball.pos.y < 1.25) {
      tackler.tackleHitBall = true;
      if (this.ball.owner && this.ball.owner.team !== tackler.team) {
        this.ball.owner = null;
      }
      this.ball.kick(tackler.tackleDir.x, tackler.tackleDir.z, 11.5, 0.8, tackler, 0);
      audio.playKick(0.4);
      if (tackler.team === 0) {
        this.hud.showBanner('¡QUITE LIMPIO!', `${tackler.shortName} recupera el balón`, 'subtle', 1.2);
      }
      return;
    }

    // 2. Only call a foul on clear reckless leg contact when the tackler clearly missed the ball
    if (tackler.tackleHitBall || ballDist < 1.4) return;

    for (const opp of this.players) {
      if (opp.team === tackler.team || opp.role === 'GK') continue;
      const dist = Math.hypot(tackler.pos.x - opp.pos.x, tackler.pos.z - opp.pos.z);
      if (dist >= 0.82) continue;

      const oppFwdX = Math.sin(opp.facing);
      const oppFwdZ = Math.cos(opp.facing);
      const fromBehind = tackler.tackleDir.x * oppFwdX + tackler.tackleDir.z * oppFwdZ > 0.2;
      const isCarrier = opp === this.ball.owner;

      // Foul only if tripping the ball carrier without getting the ball, or a clear late/behind tackle
      if (isCarrier || (fromBehind && ballDist > 2.2)) {
        tackler.tackleTimer = 0;
        this.callFoul(tackler, opp);
        return;
      }
    }
  }

  checkBallPickupsAndSaves() {
    if (this.ball.kickCooldown > 0) return;

    // Goalkeeper saves check first
    for (const gk of this.players) {
      if (gk.role !== 'GK') continue;
      const dx = this.ball.pos.x - gk.pos.x;
      const dz = this.ball.pos.z - gk.pos.z;
      const horizDist = Math.hypot(dx, dz);
      const reach = gk.diveTimer > 0 ? 2.15 : 1.35;
      const maxH = gk.diveTimer > 0 ? 2.85 : 2.35;

      if (horizDist < reach && this.ball.pos.y < maxH) {
        const ballSpeed = this.ball.vel.length();
        const isShot = !this.ball.owner && ballSpeed > 9 && this.ball.lastTouchedBy && this.ball.lastTouchedBy.team !== gk.team;

        if (isShot) {
          this.saves[gk.team]++;
          audio.playSave();

          const forwardToPitch = gk.team === 0 ? 1 : -1;
          const outSideZ = Math.sign(dz) || (Math.random() > 0.5 ? 1 : -1);
          const isStretchedDive = gk.diveTimer > 0 || Math.abs(dz) > 0.75 || this.ball.pos.y > 1.75;

          if (ballSpeed > 18 && isStretchedDive) {
            // Realistic fingertip deflection behind the endline / over the bar -> Corner Kick!
            this.hud.showBanner('¡ATAJADÓN AL CÓRNER!', `${gk.name} desvía con la punta de los dedos`, 'save', 1.7);
            const tipOverBar = this.ball.pos.y > 2.05;
            const deflectX = -forwardToPitch * (tipOverBar ? 0.55 : 0.42);
            const deflectZ = tipOverBar ? outSideZ * 0.45 : outSideZ * 0.92;
            const deflectPower = Math.max(9, Math.min(16, ballSpeed * 0.46));
            const deflectLoft = tipOverBar ? 6.8 : 2.8 + Math.random() * 2.2;
            this.ball.kick(deflectX, deflectZ, deflectPower, deflectLoft, gk, 0, 0.2);
          } else if (ballSpeed > 21) {
            // Hard central shot -> parry wide toward the flank/box
            this.hud.showBanner('¡ATAJADÓN!', `${gk.name} rechaza el remate`, 'save', 1.6);
            this.ball.kick(forwardToPitch * 0.55, outSideZ * 0.82, 12.5, 2.6, gk, 0, 0.3);
          } else {
            // Controlled shot -> clean catch
            this.hud.showBanner('¡ATAJADA!', `${gk.name} controla el balón`, 'save', 1.5);
            this.ball.owner = gk;
            this.ball.lastTouchedBy = gk;
            gk.aiDecisionTimer = 0.65;
          }
          return;
        } else if (!this.ball.owner) {
          this.ball.owner = gk;
          this.ball.lastTouchedBy = gk;
          gk.aiDecisionTimer = 0.55;
          return;
        }
      }
    }

    // Outfield player pickups / standing tackles
    for (const p of this.players) {
      if (p.role === 'GK' || p.stunTimer > 0 || p.tackleTimer > 0) continue;
      const dist = Math.hypot(this.ball.pos.x - p.pos.x, this.ball.pos.z - p.pos.z);
      if (dist < 1.05 && this.ball.pos.y < 1.35) {
        if (!this.ball.owner) {
          this.ball.owner = p;
          this.ball.lastTouchedBy = p;
          if (p.team === 0) this.activePlayer = p;
          return;
        } else if (this.ball.owner.team !== p.team && p.tackleCooldown <= 0) {
          // Standing steal contest
          const stealChance = 0.14 * ((p.stats?.dribble || 1) / (this.ball.owner.stats?.dribble || 1));
          if (Math.random() < stealChance) {
            this.ball.owner = p;
            this.ball.lastTouchedBy = p;
            p.tackleCooldown = 0.6;
            audio.playKick(0.25);
            if (p.team === 0) this.activePlayer = p;
            return;
          }
        }
      }
    }
  }

  checkGoalsAndBounds() {
    const bx = this.ball.pos.x;
    const bz = this.ball.pos.z;

    // Valid goal ONLY when ball legally crossed goal line between posts & under crossbar into net
    if (this.ball.inGoalNet === 1) {
      this.onGoalScored(0);
      return;
    }
    if (this.ball.inGoalNet === -1) {
      this.onGoalScored(1);
      return;
    }

    // Sideline out-of-bounds -> Throw-in for the opposing team!
    if (Math.abs(bz) > PITCH.HALF_W + 0.45 && Math.abs(bx) <= PITCH.HALF_L + 0.4) {
      const lastTeam = this.ball.lastTouchedBy ? this.ball.lastTouchedBy.team : 1;
      const throwTeam = 1 - lastTeam;
      this.ball.owner = null;
      this.passReceive = null;
      this.setupThrowIn(throwTeam, bx, bz);
      return;
    }

    // Out past endline (wide of post or over crossbar) -> Corner Kick if defending team touched last, else Goal Kick!
    if (this.ball.inGoalNet === 0 && Math.abs(bx) > PITCH.HALF_L + 0.55) {
      const side = Math.sign(bx); // -1 = left endline (Home defends), +1 = right endline (Away defends)
      const defendingTeam = side === -1 ? 0 : 1;
      const attackingTeam = 1 - defendingTeam;
      this.ball.owner = null;
      this.passReceive = null;

      if (this.ball.lastTouchedBy && this.ball.lastTouchedBy.team === defendingTeam) {
        const cornerX = side * (PITCH.HALF_L - 0.65);
        const cornerZ = (bz >= 0 ? 1 : -1) * (PITCH.HALF_W - 0.65);
        this.setupCornerKick(attackingTeam, cornerX, cornerZ);
        return;
      }

      const gk = this.players.find((p) => p.team === defendingTeam && p.role === 'GK');
      if (gk) {
        this.ball.reset(side * (PITCH.HALF_L - 4.5), Math.sign(bz) * 2.5);
        this.ball.owner = gk;
        gk.aiDecisionTimer = 0.65;
        this.hud.showBanner('SAQUE DE META', `${gk.name} reanuda el juego`, 'subtle', 1.2);
      }
    }
  }

  onGoalScored(scoringTeam) {
    this.score[scoringTeam]++;
    this.lastGoalTeam = scoringTeam;
    this.state = 'GOAL';
    this.goalElapsed = 0;
    this.activeCelebration = null;
    this.celebrationTimer = 0;
    this.stateTimer = 5.4;
    this.ball.owner = null;
    this.passReceive = null;
    this.isChargingShot = false;
    this.shotCharge = 0;

    const scorer = this.ball.lastTouchedBy && this.ball.lastTouchedBy.team === scoringTeam
      ? this.ball.lastTouchedBy
      : this.players.find((p) => p.team === scoringTeam && p.role === 'FWD');
    this.goalScorer = scorer || null;

    audio.playWhistle(false);
    audio.playGoalRoar();
    const teamName = scoringTeam === 0 ? this.preset.home.name : this.preset.away.name;
    this.emitBanner(
      '¡GOOOOOL!',
      `${scorer ? `${scorer.name} (#${scorer.number})` : teamName} marca para ${teamName}`,
      'goal',
      4.4
    );
    if (scoringTeam === 0) {
      this.hud.showCelebrationPicker();
    }
    this.hud.showSkipButton('Saltar festejo [Espacio]');
    if (this.netMode === 'host') {
      this.emitNet({ type: 'event', kind: 'audio', sound: 'whistle', arg: false });
      this.emitNet({ type: 'event', kind: 'audio', sound: 'goal' });
      this.emitNet({ type: 'event', kind: 'celebPicker', team: scoringTeam });
    }
  }

  resolvePlayerCollisions() {
    const minDist = PHYSICS.PLAYER_RADIUS * 1.9;
    for (let i = 0; i < this.players.length; i++) {
      for (let j = i + 1; j < this.players.length; j++) {
        const a = this.players[i];
        const b = this.players[j];
        const dx = b.pos.x - a.pos.x;
        const dz = b.pos.z - a.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist < minDist && dist > 0.001) {
          const push = (minDist - dist) * 0.5;
          const nx = dx / dist;
          const nz = dz / dist;
          a.pos.x -= nx * push;
          a.pos.z -= nz * push;
          b.pos.x += nx * push;
          b.pos.z += nz * push;
        }
      }
    }
  }

  clampPlayerToPitch(p) {
    p.pos.x = THREE.MathUtils.clamp(p.pos.x, -PITCH.HALF_L - 0.5, PITCH.HALF_L + 0.5);
    p.pos.z = THREE.MathUtils.clamp(p.pos.z, -PITCH.HALF_W - 0.5, PITCH.HALF_W + 0.5);
  }

  updatePlayerVisuals(dt) {
    for (const p of this.players) {
      const v = p.visual;
      v.root.position.set(p.pos.x, 0, p.pos.z);
      v.root.rotation.y = p.facing;

      const speed = Math.hypot(p.vel.x, p.vel.z);

      // Special poses: GK dive, slide tackle, stunned, or running
      if (p.diveTimer > 0) {
        v.body.rotation.x = 0;
        v.body.rotation.z = -p.diveDir * 1.35;
        v.body.position.y = 0.55;
        v.leftArm.rotation.x = -2.6;
        v.rightArm.rotation.x = -2.6;
      } else if (p.tackleTimer > 0) {
        v.body.rotation.x = -1.15;
        v.body.rotation.z = 0;
        v.body.position.y = 0.35;
        v.rightLeg.rotation.x = -0.8;
        v.leftLeg.rotation.x = 0.4;
      } else if (p.stunTimer > 0) {
        v.body.rotation.x = 0.45;
        v.body.rotation.z = 0;
        v.body.position.y = 0;
      } else {
        v.body.rotation.x = THREE.MathUtils.lerp(v.body.rotation.x, speed * 0.015, Math.min(1, dt * 12));
        v.body.rotation.z = THREE.MathUtils.lerp(v.body.rotation.z, 0, Math.min(1, dt * 12));
        if (this.state !== 'GOAL') v.body.position.y = 0;

        if (speed > 0.4) {
          p.animTime += dt * (4.5 + speed * 0.72);
          const swing = Math.sin(p.animTime) * Math.min(0.85, speed * 0.08);
          v.leftLeg.rotation.x = swing;
          v.rightLeg.rotation.x = -swing;
          v.leftArm.rotation.x = -swing * 0.7;
          v.rightArm.rotation.x = swing * 0.7;
        } else {
          v.leftLeg.rotation.x *= 0.85;
          v.rightLeg.rotation.x *= 0.85;
          v.leftArm.rotation.x *= 0.85;
          v.rightArm.rotation.x *= 0.85;
        }

        if (p.kickAnim > 0) {
          v.rightLeg.rotation.x = -1.15;
        }

        // Overhead throw-in pose while holding the ball on the touchline
        if (this.state === 'SET_PIECE' && this.setPiece?.isThrowIn && this.setPiece.taker === p) {
          v.leftArm.rotation.x = -2.85;
          v.rightArm.rotation.x = -2.85;
        }
      }

      // Indicators (FIFA ring & overhead cursor for local player)
      const localActive = this.localTeam === 1 ? this.activePlayer2 : this.activePlayer;
      const isHumanActive = p === localActive;
      const isCarrier = p === this.ball.owner;
      v.cursor.visible = isHumanActive;
      if (isHumanActive) {
        v.cursor.position.y = 2.68 + Math.sin(performance.now() * 0.008) * 0.12;
      }

      const isCompact = window.matchMedia?.('(pointer: coarse)').matches || Math.min(window.innerWidth, window.innerHeight) < 520;
      v.ringMat.opacity = isHumanActive ? 0.88 : p.star ? 0.24 : 0.0;
      v.ringMat.color.setHex(isHumanActive ? 0x38bdf8 : p.team === 0 ? 0xfacc15 : 0xf87171);
      v.nameTag.visible = isCompact ? isHumanActive || isCarrier : p.star || isHumanActive || isCarrier;
    }
  }

  updateCamera(dt) {
    const mode = CAMERA_MODES[this.cameraModeIndex].id;
    const bx = this.ball.pos.x;
    const bz = this.ball.pos.z;

    let targetPos = new THREE.Vector3();
    let targetLook = new THREE.Vector3();

    if (this.state === 'INTRO') {
      // Dramatic FIFA broadcast pan across Home lineup, then Away lineup
      if (this.introElapsed < 3.0) {
        const t = this.introElapsed / 3.0;
        const panX = THREE.MathUtils.lerp(-12, -2, t);
        targetPos.set(panX, 3.6, 8.2);
        targetLook.set(panX + 1.2, 1.35, -1.5);
      } else {
        const t = Math.min(1, (this.introElapsed - 3.0) / 3.0);
        const panX = THREE.MathUtils.lerp(2.2, 12.2, t);
        targetPos.set(panX, 3.6, 8.2);
        targetLook.set(panX - 1.0, 1.35, -1.5);
      }
      const introSmooth = 1 - Math.exp(-dt * 3.8);
      this.camPos.lerp(targetPos, introSmooth);
      this.camLook.lerp(targetLook, introSmooth);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      return;
    }

    if (this.state === 'GOAL' && this.goalScorer) {
      // Close-up celebration camera tracking the goalscorer!
      const s = this.goalScorer;
      targetPos.set(s.pos.x + 2.5, 3.4, s.pos.z + 8.5);
      targetLook.set(s.pos.x, 1.5, s.pos.z);
      const celebSmooth = 1 - Math.exp(-dt * 4.5);
      this.camPos.lerp(targetPos, celebSmooth);
      this.camLook.lerp(targetLook, celebSmooth);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      return;
    }

    if (this.state === 'SET_PIECE' && this.setPiece?.isFirstPersonAim && this.setPiece.team === this.localTeam) {
      // First-person aiming view right behind the ball looking over the wall toward goal
      const { spotX, spotZ, aimAngle } = this.setPiece;
      const dirX = Math.sin(aimAngle);
      const dirZ = Math.cos(aimAngle);
      targetPos.set(spotX - dirX * 3.1, 1.72, spotZ - dirZ * 3.1);
      targetLook.set(spotX + dirX * 24, 1.45, spotZ + dirZ * 24);
      const fpSmooth = 1 - Math.exp(-dt * 8.5);
      this.camPos.lerp(targetPos, fpSmooth);
      this.camLook.lerp(targetLook, fpSmooth);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      return;
    }

    if (mode === 'fifa') {
      // Classic FIFA Tele Broadcast angle: elevated on south touchline, smooth horizontal lead & box zoom
      const boxProximity = Math.max(0, (Math.abs(bx) - 24) / 20); // 0..1 near penalty box
      const leadX = this.ball.owner ? (this.ball.owner.team === 0 ? 3.2 : -3.2) : THREE.MathUtils.clamp(this.ball.vel.x * 0.25, -4, 4);
      targetPos.set(
        THREE.MathUtils.clamp(bx * 0.82 + leadX, -32, 32),
        22.5 - boxProximity * 3.0,
        bz * 0.42 + 31.5 - boxProximity * 3.5
      );
      targetLook.set(
        THREE.MathUtils.clamp(bx * 0.88 + leadX * 0.4, -36, 36),
        1.1,
        bz * 0.52
      );
    } else if (mode === 'wide') {
      // FIFA Co-op / Wide broadcast
      targetPos.set(THREE.MathUtils.clamp(bx * 0.6, -24, 24), 30.5, bz * 0.3 + 40);
      targetLook.set(bx * 0.65, 0.5, bz * 0.35);
    } else {
      // Pro behind-the-player camera
      const p = this.activePlayer || this.players[4];
      const backX = -Math.sin(p.facing) * 11;
      const backZ = -Math.cos(p.facing) * 11;
      targetPos.set(p.pos.x + backX, 6.2, p.pos.z + backZ);
      targetLook.set(p.pos.x * 0.4 + bx * 0.6, 1.4, p.pos.z * 0.4 + bz * 0.6);
    }

    const smooth = 1 - Math.exp(-dt * 4.8);
    this.camPos.lerp(targetPos, smooth);
    this.camLook.lerp(targetLook, smooth);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  updateHUD() {
    const isGuest = this.localTeam === 1;
    this.hud.update({
      score: this.score,
      matchTime: this.matchTime,
      activePlayer: isGuest ? this.activePlayer2 : this.activePlayer,
      ballOwner: this.ball.owner,
      shotCharge: isGuest ? this.shotCharge2 : this.shotCharge,
      isChargingShot: isGuest ? this.isChargingShot2 : this.isChargingShot,
      players: this.players,
      ball: this.ball,
      fouls: this.fouls,
      saves: this.saves,
      state: this.state,
      setPiece: this.setPiece,
      localTeam: this.localTeam,
    });
  }
}

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}
