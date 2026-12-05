import { PITCH } from './constants.js';

export class BroadcastHUD {
  constructor() {
    this.elHomeCode = document.getElementById('hud-home-code');
    this.elAwayCode = document.getElementById('hud-away-code');
    this.elHomeColor = document.getElementById('hud-home-color');
    this.elAwayColor = document.getElementById('hud-away-color');
    this.elScore = document.getElementById('hud-score');
    this.elClock = document.getElementById('hud-clock');
    this.elStatsMini = document.getElementById('hud-mini-stats');

    this.elCameraLabel = document.getElementById('hud-camera-label');
    this.elBanner = document.getElementById('event-banner');
    this.elBannerTitle = document.getElementById('event-banner-title');
    this.elBannerSub = document.getElementById('event-banner-sub');

    this.elPlayerNum = document.getElementById('hud-player-num');
    this.elPlayerName = document.getElementById('hud-player-name');
    this.elPlayerStar = document.getElementById('hud-player-star');
    this.elStaminaFill = document.getElementById('hud-stamina-fill');
    this.elPowerWrap = document.getElementById('hud-power-wrap');
    this.elPowerFill = document.getElementById('hud-power-fill');
    this.elFloatPower = document.getElementById('floating-power-meter');
    this.elFloatPowerFill = document.getElementById('floating-power-fill');
    this.elFloatPowerLabel = document.getElementById('floating-power-label');
    this.elContextHint = document.getElementById('hud-context-hint');

    this.tbtnShoot = document.getElementById('tbtn-shoot');
    this.tbtnPass = document.getElementById('tbtn-pass');
    this.tbtnSpecial = document.getElementById('tbtn-special');

    this.radarCanvas = document.getElementById('radar-canvas');
    this.radarCtx = this.radarCanvas ? this.radarCanvas.getContext('2d') : null;

    this.fullTimeDialog = document.getElementById('fulltime-dialog');
    this.elFtScore = document.getElementById('ft-score');
    this.elFtTeams = document.getElementById('ft-teams');
    this.elFtStats = document.getElementById('ft-stats');

    this.elIntroCard = document.getElementById('intro-lineup-card');
    this.elIntroTag = document.getElementById('intro-team-tag');
    this.elIntroName = document.getElementById('intro-team-name');
    this.elIntroRoster = document.getElementById('intro-roster-list');
    this.btnSkipCutscene = document.getElementById('btn-skip-cutscene');
    this.elCelebPicker = document.getElementById('celebration-picker');

    this.bannerTimeout = null;
    this.homeColor = '#1d4ed8';
    this.awayColor = '#dc2626';
  }

  setTeamMeta(home, away) {
    this.homeColor = home.primary;
    this.awayColor = away.primary === '#f8fafc' ? away.secondary : away.primary;
    if (this.elHomeCode) this.elHomeCode.textContent = home.short;
    if (this.elAwayCode) this.elAwayCode.textContent = away.short;
    if (this.elHomeColor) this.elHomeColor.style.background = home.primary;
    if (this.elAwayColor) this.elAwayColor.style.background = this.awayColor;
  }

  setCameraLabel(label) {
    if (this.elCameraLabel) this.elCameraLabel.textContent = label;
  }

  showBanner(title, sub = '', variant = 'info', durationSec = 2.0) {
    if (!this.elBanner) return;
    clearTimeout(this.bannerTimeout);
    this.elBannerTitle.textContent = title;
    this.elBannerSub.textContent = sub;
    this.elBanner.dataset.variant = variant;
    this.elBanner.classList.add('visible');
    this.bannerTimeout = setTimeout(() => {
      this.elBanner.classList.remove('visible');
    }, durationSec * 1000);
  }

  showIntroOverlay(teamConfig, tagLabel) {
    if (!this.elIntroCard) return;
    this.elIntroTag.textContent = tagLabel;
    this.elIntroName.textContent = teamConfig.name;
    this.elIntroCard.style.borderColor = teamConfig.primary === '#f8fafc' ? teamConfig.secondary : teamConfig.primary;
    this.elIntroRoster.innerHTML = teamConfig.players
      .map(
        (p) =>
          `<div class="intro-player${p.star ? ' star' : ''}">
            <span class="intro-pnum">#${p.number}</span>
            <span>${p.name}</span>
            ${p.superStar ? '<span class="intro-star">★★</span>' : p.star ? '<span class="intro-star">★</span>' : ''}
          </div>`
      )
      .join('');
    this.elIntroCard.classList.add('visible');
    this.showSkipButton('Saltar presentación [Espacio]');
  }

  showSkipButton(label = 'Saltar [Espacio]') {
    if (!this.btnSkipCutscene) return;
    this.btnSkipCutscene.textContent = `⏭ ${label}`;
    this.btnSkipCutscene.hidden = false;
  }

  showCelebrationPicker() {
    if (!this.elCelebPicker) return;
    this.elCelebPicker.hidden = false;
    this.setActiveCelebration(null);
  }

  hideCelebrationPicker() {
    if (!this.elCelebPicker) return;
    this.elCelebPicker.hidden = true;
  }

  setActiveCelebration(type) {
    if (!this.elCelebPicker) return;
    for (const btn of this.elCelebPicker.querySelectorAll('.celeb-btn')) {
      btn.classList.toggle('active', btn.dataset.celeb === type);
    }
  }

  hideCutsceneOverlays() {
    if (this.elIntroCard) this.elIntroCard.classList.remove('visible');
    if (this.btnSkipCutscene) this.btnSkipCutscene.hidden = true;
    if (this.elCelebPicker) this.elCelebPicker.hidden = true;
  }

  showFullTime(score, preset, shots, saves, fouls) {
    if (!this.fullTimeDialog) return;
    this.elFtTeams.textContent = `${preset.home.name} vs ${preset.away.name}`;
    this.elFtScore.textContent = `${score[0]} - ${score[1]}`;
    const resultMsg =
      score[0] > score[1]
        ? '¡Victoria para tu equipo!'
        : score[0] < score[1]
          ? 'Derrota ajustada — ¡pide la revancha!'
          : '¡Empate vibrante!';
    this.elFtStats.innerHTML = `
      <p class="ft-result">${resultMsg}</p>
      <div class="ft-grid">
        <span>${shots[0]}</span><span>Remates</span><span>${shots[1]}</span>
        <span>${saves[0]}</span><span>Atajadas</span><span>${saves[1]}</span>
        <span>${fouls[0]}</span><span>Faltas</span><span>${fouls[1]}</span>
      </div>
    `;
    if (!this.fullTimeDialog.open) {
      this.fullTimeDialog.showModal();
    }
  }

  update(snapshot) {
    const {
      score,
      matchTime,
      activePlayer,
      ballOwner,
      shotCharge,
      isChargingShot,
      players,
      ball,
      fouls,
      saves,
      state,
      setPiece,
      localTeam = 0,
    } = snapshot;

    if (this.elScore) this.elScore.textContent = `${score[0]} - ${score[1]}`;
    if (this.elClock) {
      const mins = Math.floor(matchTime / 60);
      const secs = Math.floor(matchTime % 60);
      this.elClock.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
    if (this.elStatsMini) {
      this.elStatsMini.textContent = `Atajadas ${saves[0]}-${saves[1]} · Faltas ${fouls[0]}-${fouls[1]}`;
    }

    if (activePlayer) {
      this.elPlayerNum.textContent = `#${activePlayer.number}`;
      this.elPlayerName.textContent = activePlayer.shortName;
      this.elPlayerStar.hidden = !activePlayer.star;
      this.elStaminaFill.style.width = `${Math.round(activePlayer.stamina)}%`;
    }

    const pct = Math.round(shotCharge * 100);
    if (this.elPowerWrap && this.elPowerFill) {
      this.elPowerWrap.classList.toggle('active', isChargingShot);
      this.elPowerFill.style.width = `${pct}%`;
    }
    if (this.elFloatPower && this.elFloatPowerFill && this.elFloatPowerLabel) {
      this.elFloatPower.classList.toggle('visible', isChargingShot);
      this.elFloatPowerFill.style.width = `${pct}%`;
      this.elFloatPowerLabel.textContent =
        shotCharge < 0.25 ? 'SUAVE / RASO' : shotCharge <= 0.82 ? 'POTENCIA IDEAL' : '¡MUY ALTO!';
    }

    const isAttacking = (state === 'SET_PIECE' && setPiece?.team === localTeam) || (ballOwner && ballOwner.team === localTeam);
    document.body.classList.toggle('in-cutscene', state === 'INTRO' || state === 'GOAL');

    if (this.elContextHint) {
      if (state === 'SET_PIECE' && setPiece?.team === localTeam) {
        this.elContextHint.innerHTML = `<kbd>A/D</kbd> Apuntar · <kbd>Espacio</kbd> Disparar · <kbd>E</kbd> Pase corto`;
      } else if (ballOwner && ballOwner.team === localTeam) {
        this.elContextHint.innerHTML = `<kbd>Espacio</kbd> Disparar · <kbd>E</kbd> Pase · <kbd>Q</kbd> Filtrado · <kbd>Shift</kbd> Correr`;
      } else {
        this.elContextHint.innerHTML = `<kbd>Espacio</kbd> Barrida · <kbd>E</kbd> Cambiar jugador · <kbd>Q</kbd> Tapar / Arquero`;
      }
    }

    // Update mobile touch button labels dynamically (Attack vs Defense)
    if (this.tbtnShoot) {
      this.tbtnShoot.textContent = isAttacking ? 'TIRAR' : 'BARRIDA';
      this.tbtnShoot.dataset.mode = isAttacking ? 'attack' : 'defend';
    }
    if (this.tbtnPass) {
      this.tbtnPass.textContent = isAttacking ? 'PASE' : 'CAMBIAR';
    }
    if (this.tbtnSpecial) {
      this.tbtnSpecial.textContent = isAttacking ? 'FILTRAR' : 'TAPAR';
    }

    this.drawRadar(players, ball, activePlayer);
  }

  drawRadar(players, ball, activePlayer) {
    const ctx = this.radarCtx;
    if (!ctx) return;
    const w = this.radarCanvas.width;
    const h = this.radarCanvas.height;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(15, 42, 26, 0.78)';
    ctx.fillRect(0, 0, w, h);

    // Pitch lines
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.beginPath();
    ctx.moveTo(w / 2, 4);
    ctx.lineTo(w / 2, h - 4);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 12, 0, Math.PI * 2);
    ctx.stroke();

    const toX = (mx) => 4 + ((mx + PITCH.HALF_L) / PITCH.LENGTH) * (w - 8);
    const toY = (mz) => 4 + ((mz + PITCH.HALF_W) / PITCH.WIDTH) * (h - 8);

    // Players
    for (const p of players) {
      const px = toX(p.pos.x);
      const py = toY(p.pos.z);
      ctx.beginPath();
      ctx.arc(px, py, p === activePlayer ? 4.5 : p.star ? 3.8 : 3.0, 0, Math.PI * 2);
      ctx.fillStyle = p.team === 0 ? '#38bdf8' : '#f87171';
      ctx.fill();
      if (p === activePlayer) {
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    }

    // Ball
    ctx.beginPath();
    ctx.arc(toX(ball.pos.x), toY(ball.pos.z), 2.8, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  }
}
