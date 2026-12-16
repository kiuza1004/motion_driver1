(function (global) {
  'use strict';

  document.addEventListener('DOMContentLoaded', () => {
    const dom = {
      gameContainer: document.getElementById('game-container'),
      webcamVideo: document.getElementById('webcam-video'),
      motionCanvas: document.getElementById('motion-canvas'),

      hudTop: document.getElementById('hud-top'),
      hudBottom: document.getElementById('hud-bottom'),
      webcamPanel: document.getElementById('webcam-panel'),
      toastBanner: document.getElementById('toast-banner'),

      hudScore: document.getElementById('hud-score'),
      hudDistance: document.getElementById('hud-distance'),
      hudLives: document.getElementById('hud-lives'),
      hudBest: document.getElementById('hud-best'),
      hudSpeed: document.getElementById('hud-speed'),
      indGas: document.getElementById('ind-gas'),
      indBrake: document.getElementById('ind-brake'),
      wheelSvg: document.getElementById('steering-wheel-svg'),
      hudSteerDeg: document.getElementById('hud-steer-deg'),

      statusDot: document.getElementById('motion-status-dot'),
      statusText: document.getElementById('motion-status-text'),
      gestureLabel: document.getElementById('gesture-label'),

      startOverlay: document.getElementById('start-overlay'),
      pauseOverlay: document.getElementById('pause-overlay'),
      gameoverOverlay: document.getElementById('gameover-overlay'),
      cameraErrorBox: document.getElementById('camera-error-box'),

      inputModeSelect: document.getElementById('select-input-mode'),
      sensitivityRange: document.getElementById('range-sensitivity'),
      sensitivityValue: document.getElementById('sensitivity-value'),

      btnStart: document.getElementById('btn-start'),
      btnMute: document.getElementById('btn-mute'),
      btnPause: document.getElementById('btn-pause'),
      btnResume: document.getElementById('btn-resume'),
      btnQuit: document.getElementById('btn-quit'),
      btnRestart: document.getElementById('btn-restart'),
      btnMenu: document.getElementById('btn-menu'),

      finalScore: document.getElementById('final-score'),
      finalDistance: document.getElementById('final-distance'),
      finalBest: document.getElementById('final-best')
    };

    const sound = new global.SoundManager();
    let toastTimer = null;

    function showToast(message) {
      dom.toastBanner.textContent = message;
      dom.toastBanner.classList.remove('hidden');
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        dom.toastBanner.classList.add('hidden');
      }, 1200);
    }

    function showCameraError(message) {
      if (!message) {
        dom.cameraErrorBox.classList.add('hidden');
        dom.cameraErrorBox.textContent = '';
        return;
      }
      dom.cameraErrorBox.textContent = message;
      dom.cameraErrorBox.classList.remove('hidden');
    }

    // 3D 게임 엔진 초기화
    let game;
    try {
      game = new global.DrivingGame(dom.gameContainer, {
        onHudUpdate: (data) => {
          dom.hudScore.textContent = data.score.toLocaleString();
          dom.hudDistance.textContent = `${data.distance.toLocaleString()} m`;
          dom.hudLives.textContent = '♥'.repeat(Math.max(0, data.lives)) || '—';
          dom.hudBest.textContent = data.bestScore.toLocaleString();
          dom.hudSpeed.textContent = String(data.speedKmh);

          dom.indGas.classList.toggle('active-gas', data.throttle > 0.1);
          dom.indBrake.classList.toggle('active-brake', data.brake > 0.1);

          dom.wheelSvg.style.transform = `rotate(${data.steerDeg.toFixed(1)}deg)`;
          dom.hudSteerDeg.textContent = `${Math.round(data.steerDeg)}°`;

          sound.updateEngine(data.speedRatio, game.state === 'PLAYING');
        },
        onCoin: (bonus) => {
          sound.playCoin();
          showToast(`코인 획득! +${bonus}`);
        },
        onNearMiss: (bonus) => {
          sound.playNearMiss();
          showToast(`아슬아슬 추월! +${bonus}`);
        },
        onCrash: (remainingLives) => {
          sound.playCrash();
          if (remainingLives > 0) {
            showToast(`충돌! 남은 생명 ${remainingLives}`);
          }
        },
        onGameOver: (stats) => {
          sound.updateEngine(0, false);
          dom.finalScore.textContent = stats.score.toLocaleString();
          dom.finalDistance.textContent = `${stats.distance.toLocaleString()} m`;
          dom.finalBest.textContent = stats.bestScore.toLocaleString();
          dom.gameoverOverlay.classList.remove('hidden');
        }
      });
    } catch (err) {
      showCameraError(`3D 렌더링 초기화 실패: ${err.message}`);
      return;
    }

    // 모션캡쳐 컨트롤러 초기화
    const motion = new global.MotionController(dom.webcamVideo, dom.motionCanvas, {
      onStatusChange: (level, text) => {
        dom.statusDot.className = `status-dot ${level}`;
        dom.statusText.textContent = text;
      },
      onGestureUpdate: (text) => {
        dom.gestureLabel.textContent = text;
      }
    });

    // 키보드 상태 관리 (키보드 모드 및 비상 수동 조작)
    const keys = {
      left: false,
      right: false,
      up: false,
      down: false
    };
    let keyboardSteer = 0;

    global.addEventListener('keydown', (e) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = true;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = true;
      if (e.code === 'ArrowUp' || e.code === 'KeyW') keys.up = true;
      if (e.code === 'ArrowDown' || e.code === 'KeyS') keys.down = true;

      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (game.state === 'PLAYING') {
          pauseGame();
        } else if (game.state === 'PAUSED') {
          resumeGame();
        }
      }
    });

    global.addEventListener('keyup', (e) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = false;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = false;
      if (e.code === 'ArrowUp' || e.code === 'KeyW') keys.up = false;
      if (e.code === 'ArrowDown' || e.code === 'KeyS') keys.down = false;
    });

    function getCombinedInput(dt) {
      const mode = dom.inputModeSelect.value;
      const kbActive = keys.left || keys.right || keys.up || keys.down;

      const targetKbSteer = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
      const steerRate = 6.5 * dt;
      if (targetKbSteer !== 0) {
        keyboardSteer += (targetKbSteer - keyboardSteer) * Math.min(1, steerRate * 1.5);
      } else {
        keyboardSteer *= Math.max(0, 1 - steerRate * 1.8);
        if (Math.abs(keyboardSteer) < 0.01) keyboardSteer = 0;
      }

      if (mode === 'keyboard' || kbActive) {
        return {
          steer: keyboardSteer,
          steerDeg: keyboardSteer * 70,
          throttle: keys.up ? 1 : 0,
          brake: keys.down ? 1 : 0
        };
      }

      return motion.getState();
    }

    // UI 이벤트 연결
    dom.sensitivityRange.addEventListener('input', () => {
      const val = Number(dom.sensitivityRange.value);
      dom.sensitivityValue.textContent = `${val.toFixed(1)}x`;
      motion.setSensitivity(val);
    });

    dom.btnMute.addEventListener('click', () => {
      sound.init();
      const muted = sound.toggleMute();
      dom.btnMute.textContent = muted ? '🔇' : '🔊';
    });

    function pauseGame() {
      game.setPaused(true);
      sound.updateEngine(0, false);
      dom.pauseOverlay.classList.remove('hidden');
    }

    function resumeGame() {
      dom.pauseOverlay.classList.add('hidden');
      game.setPaused(false);
    }

    function returnToMenu() {
      motion.stop();
      game.returnToMenu();
      sound.updateEngine(0, false);

      dom.hudTop.classList.add('hidden');
      dom.hudBottom.classList.add('hidden');
      dom.webcamPanel.classList.add('hidden');
      dom.pauseOverlay.classList.add('hidden');
      dom.gameoverOverlay.classList.add('hidden');
      dom.startOverlay.classList.remove('hidden');
    }

    dom.btnPause.addEventListener('click', pauseGame);
    dom.btnResume.addEventListener('click', resumeGame);
    dom.btnQuit.addEventListener('click', returnToMenu);
    dom.btnMenu.addEventListener('click', returnToMenu);

    dom.btnRestart.addEventListener('click', () => {
      dom.gameoverOverlay.classList.add('hidden');
      game.startNewRun();
    });

    dom.btnStart.addEventListener('click', async () => {
      showCameraError('');
      sound.init();

      const mode = dom.inputModeSelect.value;
      motion.setControlMode(mode);
      motion.setSensitivity(Number(dom.sensitivityRange.value));

      if (mode !== 'keyboard') {
        dom.btnStart.disabled = true;
        dom.btnStart.textContent = '웹캠 준비 중...';
        try {
          await motion.start();
          dom.webcamPanel.classList.remove('hidden');
        } catch (err) {
          showCameraError(err.message);
          dom.btnStart.disabled = false;
          dom.btnStart.textContent = '드라이브 시작';
          return;
        }
        dom.btnStart.disabled = false;
        dom.btnStart.textContent = '드라이브 시작';
      } else {
        motion.stop();
        dom.webcamPanel.classList.add('hidden');
      }

      dom.startOverlay.classList.add('hidden');
      dom.gameoverOverlay.classList.add('hidden');
      dom.pauseOverlay.classList.add('hidden');
      dom.hudTop.classList.remove('hidden');
      dom.hudBottom.classList.remove('hidden');

      game.startNewRun();
    });

    // 메인 60fps 렌더링 루프
    let lastTime = performance.now();
    function mainLoop(now) {
      const dt = (now - lastTime) / 1000;
      lastTime = now;

      const input = getCombinedInput(Math.min(dt, 0.05));
      game.update(dt, input);
      requestAnimationFrame(mainLoop);
    }

    requestAnimationFrame(mainLoop);
  });
})(window);
