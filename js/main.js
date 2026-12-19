(function (global) {
  'use strict';

  document.addEventListener('DOMContentLoaded', () => {
    const dom = {
      gameContainer: document.getElementById('game-container'),
      webcamVideo: document.getElementById('webcam-video'),
      motionCanvas: document.getElementById('motion-canvas'),
      minimapCanvas: document.getElementById('minimap-canvas'),

      hudTop: document.getElementById('hud-top'),
      hudBottom: document.getElementById('hud-bottom'),
      webcamPanel: document.getElementById('webcam-panel'),
      cityNavHud: document.getElementById('city-nav-hud'),
      minimapPanel: document.getElementById('minimap-panel'),
      toastBanner: document.getElementById('toast-banner'),

      navIcon: document.getElementById('nav-icon'),
      navText: document.getElementById('nav-text'),
      trafficSignalBox: document.getElementById('traffic-signal-box'),
      sigRed: document.getElementById('sig-red'),
      sigYellow: document.getElementById('sig-yellow'),
      sigLeft: document.getElementById('sig-left'),
      sigGreen: document.getElementById('sig-green'),
      sigLabel: document.getElementById('sig-label'),

      hudScore: document.getElementById('hud-score'),
      hudDistance: document.getElementById('hud-distance'),
      hudLives: document.getElementById('hud-lives'),
      hudBest: document.getElementById('hud-best'),
      hudVersionTag: document.getElementById('hud-version-tag'),
      startVersionBadge: document.getElementById('start-version-badge'),
      startBuildMeta: document.getElementById('start-build-meta'),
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
      assetLoadingBox: document.getElementById('asset-loading-box'),
      assetLoadingText: document.getElementById('asset-loading-text'),
      assetLoadingPct: document.getElementById('asset-loading-pct'),
      assetProgressFill: document.getElementById('asset-progress-fill'),
      cameraErrorBox: document.getElementById('camera-error-box'),

      courseModeSelect: document.getElementById('select-course-mode'),
      handModeSelect: document.getElementById('select-hand-mode'),
      accelModeGroup: document.getElementById('accel-mode-group'),
      accelModeSelect: document.getElementById('select-accel-mode'),
      guideSteer: document.getElementById('guide-steer'),
      guidePedal: document.getElementById('guide-pedal'),
      sensitivityRange: document.getElementById('range-sensitivity'),
      sensitivityValue: document.getElementById('sensitivity-value'),

      btnStart: document.getElementById('btn-start'),
      btnBgm: document.getElementById('btn-bgm'),
      btnMute: document.getElementById('btn-mute'),
      btnRecenter: document.getElementById('btn-recenter'),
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
    let activeCourse = null;
    let game = null;

    // 버전 표시 동기화 (최신 배포 확인용)
    const appVer = global.GAME_CONFIG.APP_VERSION || 'v1.6.0';
    const buildLabel = global.GAME_CONFIG.BUILD_LABEL || '';
    if (dom.hudVersionTag) dom.hudVersionTag.textContent = appVer;
    if (dom.startVersionBadge) dom.startVersionBadge.textContent = appVer;
    if (dom.startBuildMeta) dom.startBuildMeta.textContent = `${appVer} · ${buildLabel}`;

    // 시작 화면 첫 상호작용 시 메뉴 BGM 자동 시작 (브라우저 자동재생 정책 대응)
    const unlockMenuBgm = () => {
      if (!game || game.state === 'MENU') {
        sound.startBgm('menu');
      }
    };
    dom.startOverlay.addEventListener('pointerdown', unlockMenuBgm, { once: true });

    function showToast(message) {
      dom.toastBanner.textContent = message;
      dom.toastBanner.classList.remove('hidden');
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        dom.toastBanner.classList.add('hidden');
      }, 1500);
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

    function updateCityNavUi(cityNav) {
      if (!cityNav) return;
      dom.navIcon.textContent = cityNav.icon;
      dom.navText.textContent = cityNav.text;

      const sig = cityNav.signal;
      dom.sigRed.classList.toggle('on', sig === 'RED');
      dom.sigYellow.classList.toggle('on', sig === 'YELLOW');
      dom.sigLeft.classList.toggle('on', sig === 'LEFT' || sig === 'STRAIGHT_LEFT');
      dom.sigGreen.classList.toggle('on', sig === 'STRAIGHT' || sig === 'STRAIGHT_LEFT');

      if (sig === 'RED') {
        dom.sigLabel.textContent = `적색 정지 (${cityNav.signalDist}m)`;
      } else if (sig === 'YELLOW') {
        dom.sigLabel.textContent = '황색 감속';
      } else if (sig === 'STRAIGHT_LEFT') {
        dom.sigLabel.textContent = '직좌 동시신호';
      } else if (sig === 'LEFT') {
        dom.sigLabel.textContent =
          cityNav.missionType === 'STRAIGHT' ? '좌회전 전용 · 직진 대기' : '좌회전 신호 진행';
      } else if (sig === 'STRAIGHT') {
        dom.sigLabel.textContent =
          cityNav.missionType === 'LEFT' ? '직진 신호 · 좌회전 대기' : '직진 녹색 진행';
      } else {
        dom.sigLabel.textContent = '주행 중';
      }
    }

    function updateHighwayNavUi(highwayNav) {
      if (!highwayNav) return;
      dom.navIcon.textContent = highwayNav.icon;
      dom.navText.textContent = highwayNav.text;
    }

    function buildGameCallbacks() {
      return {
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

          if (data.cityNav) {
            updateCityNavUi(data.cityNav);
          } else if (data.highwayNav) {
            updateHighwayNavUi(data.highwayNav);
          }

          sound.updateEngine(data.speedRatio, game && game.state === 'PLAYING');
        },
        onCoin: (bonus) => {
          sound.playCoin();
          showToast(`코인 획득! +${bonus}`);
        },
        onNearMiss: (bonus) => {
          sound.playNearMiss();
          showToast(`아슬아슬 추월! +${bonus}`);
        },
        onSafeStop: (bonus, customMsg) => {
          sound.playSuccess();
          showToast(customMsg || `신호 정지선 정차 성공! +${bonus}`);
        },
        onRestZoneChange: (inRestZone) => {
          if (game && game.state === 'PLAYING' && activeCourse === 'highway') {
            sound.setBgmTrack(inRestZone ? 'rest' : 'highway');
          }
        },
        onMissionComplete: (turnLabel, bonus) => {
          sound.playSuccess();
          showToast(`사거리 ${turnLabel} 성공! +${bonus}`);
        },
        onWarning: (msg) => {
          sound.playWarning();
          showToast(msg);
        },
        onCrash: (remainingLives, reason) => {
          sound.playCrash();
          if (remainingLives > 0) {
            const prefix = reason || '충돌!';
            showToast(`${prefix} (남은 생명 ${remainingLives})`);
          }
        },
        onGameOver: (stats) => {
          sound.updateEngine(0, false);
          sound.stopBgm();
          dom.finalScore.textContent = stats.score.toLocaleString();
          dom.finalDistance.textContent = `${stats.distance.toLocaleString()} m`;
          dom.finalBest.textContent = stats.bestScore.toLocaleString();
          dom.gameoverOverlay.classList.remove('hidden');
        }
      };
    }

    function initCourseEngine(courseType) {
      if (activeCourse === courseType && game) return true;

      if (game) {
        if (typeof game.dispose === 'function') {
          game.dispose();
        } else if (game.renderer) {
          game.renderer.dispose();
        }
        game = null;
      }

      try {
        const callbacks = buildGameCallbacks();
        if (courseType === 'city') {
          game = new global.CityDrivingGame(dom.gameContainer, dom.minimapCanvas, callbacks);
        } else {
          game = new global.DrivingGame(dom.gameContainer, dom.minimapCanvas, callbacks);
        }
        activeCourse = courseType;
        return true;
      } catch (err) {
        showCameraError(`3D 렌더링 초기화 실패: ${err.message}`);
        return false;
      }
    }

    // 외부 3D 모델 및 텍스처 로딩 후 배경 3D 씬 초기화
    const assetPromise = global.AssetManager
      ? global.AssetManager.loadAll((loaded, total) => {
          const pct = Math.round((loaded / Math.max(1, total)) * 100);
          dom.assetLoadingText.textContent = `3D 디자인 에셋 불러오는 중... (${loaded}/${total})`;
          dom.assetLoadingPct.textContent = `${pct}%`;
          dom.assetProgressFill.style.width = `${pct}%`;
        })
      : Promise.resolve();

    assetPromise.then(() => {
      dom.assetLoadingBox.classList.add('hidden');
      dom.btnStart.disabled = false;
      dom.btnStart.textContent = '드라이브 시작';
      initCourseEngine(dom.courseModeSelect.value);
    });

    // 코스 변경 시 배경 미리보기 즉시 전환
    dom.courseModeSelect.addEventListener('change', () => {
      showCameraError('');
      if (global.AssetManager && !global.AssetManager.isLoaded) return;
      initCourseEngine(dom.courseModeSelect.value);
    });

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

    // 키보드 상태 관리 (키보드 모드 및 비상 수동/후진 조작)
    const keys = {
      left: false,
      right: false,
      up: false,
      down: false,
      reverse: false
    };
    let keyboardSteer = 0;

    global.addEventListener('keydown', (e) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = true;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = true;
      if (e.code === 'ArrowUp' || e.code === 'KeyW') keys.up = true;
      if (e.code === 'ArrowDown' || e.code === 'KeyS') keys.down = true;
      if (e.code === 'KeyR') keys.reverse = true;

      if (e.code === 'KeyC' && game && game.state === 'PLAYING') {
        if (dom.handModeSelect.value === 'one_hand') {
          motion.resetOneHandAnchor();
          showToast('한손 핸들 중앙 기준점을 재설정했습니다');
        }
      }

      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (game && game.state === 'PLAYING') {
          pauseGame();
        } else if (game && game.state === 'PAUSED') {
          resumeGame();
        }
      }
    });

    global.addEventListener('keyup', (e) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = false;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = false;
      if (e.code === 'ArrowUp' || e.code === 'KeyW') keys.up = false;
      if (e.code === 'ArrowDown' || e.code === 'KeyS') keys.down = false;
      if (e.code === 'KeyR') keys.reverse = false;
    });

    function syncHandModeUi() {
      const handMode = dom.handModeSelect.value;
      const isKeyboard = handMode === 'keyboard';
      dom.accelModeGroup.classList.toggle('hidden', isKeyboard);

      if (handMode === 'one_hand') {
        dom.guideSteer.innerHTML = '<strong>한손 조향:</strong> 한 손을 들었을 때의 위치가 자동 0° 기준! 좌/우 이동 또는 손목 기울기로 조향 (<code>C</code>로 재보정)';
        dom.guidePedal.innerHTML = '<strong>가속/정차:</strong> 한 손 주먹 쥐기(출발·가속) · 손바닥 활짝 펴기(빠른 정차)';
      } else if (handMode === 'two_hand') {
        dom.guideSteer.innerHTML = '<strong>양손 조향:</strong> 양손으로 가상 핸들을 잡듯 좌우로 기울이기';
        dom.guidePedal.innerHTML = '<strong>가속/정차:</strong> 주먹 쥐기(출발·가속) · 양손 펴기(브레이크·0km/h 완전 정차)';
      } else {
        dom.guideSteer.innerHTML = '<strong>키보드 조향:</strong> A/D 또는 ←/→ 방향키로 좌우 조향';
        dom.guidePedal.innerHTML = '<strong>가속/정차:</strong> W/↑(가속) · S/↓(브레이크·0km/h 정차) · R(후진)';
      }
    }

    syncHandModeUi();
    dom.handModeSelect.addEventListener('change', syncHandModeUi);

    function getCombinedInput(dt) {
      const handMode = dom.handModeSelect.value;
      const accelMode = dom.accelModeSelect.value;
      const kbActive = keys.left || keys.right || keys.up || keys.down || keys.reverse;

      const targetKbSteer = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
      const steerRate = 5.5 * dt;
      if (targetKbSteer !== 0) {
        keyboardSteer += (targetKbSteer - keyboardSteer) * Math.min(1, steerRate * 1.4);
      } else {
        keyboardSteer *= Math.max(0, 1 - steerRate * 1.8);
        if (Math.abs(keyboardSteer) < 0.01) keyboardSteer = 0;
      }

      if (handMode === 'keyboard' || kbActive) {
        return {
          steer: keyboardSteer,
          steerDeg: keyboardSteer * 75,
          throttle: keys.up ? 1 : 0,
          brake: keys.down ? 1 : 0,
          reverse: keys.reverse,
          autoAccel: false
        };
      }

      const mState = motion.getState();
      return {
        steer: mState.steer,
        steerDeg: mState.steerDeg,
        throttle: mState.throttle,
        brake: mState.brake,
        reverse: false,
        autoAccel: accelMode === 'motion_auto'
      };
    }

    // UI 이벤트 연결
    dom.sensitivityRange.addEventListener('input', () => {
      const val = Number(dom.sensitivityRange.value);
      dom.sensitivityValue.textContent = `${val.toFixed(1)}x`;
      motion.setSensitivity(val);
    });

    dom.btnBgm.addEventListener('click', () => {
      sound.init();
      const enabled = sound.toggleBgm();
      dom.btnBgm.classList.toggle('off', !enabled);
      showToast(enabled ? '배경음악 켜짐' : '배경음악 꺼짐');
    });

    dom.btnMute.addEventListener('click', () => {
      sound.init();
      const muted = sound.toggleMute();
      dom.btnMute.textContent = muted ? '🔇' : '🔊';
    });

    dom.btnRecenter.addEventListener('click', () => {
      motion.resetOneHandAnchor();
      showToast('한손 핸들 중앙 기준점을 재설정했습니다');
    });

    function pauseGame() {
      if (!game) return;
      game.setPaused(true);
      sound.updateEngine(0, false);
      sound.stopBgm();
      dom.pauseOverlay.classList.remove('hidden');
    }

    function resumeGame() {
      if (!game) return;
      dom.pauseOverlay.classList.add('hidden');
      game.setPaused(false);
      sound.startBgm(activeCourse);
    }

    function returnToMenu() {
      motion.stop();
      if (game) game.returnToMenu();
      sound.updateEngine(0, false);
      sound.startBgm('menu');

      dom.hudTop.classList.add('hidden');
      dom.hudBottom.classList.add('hidden');
      dom.webcamPanel.classList.add('hidden');
      dom.btnRecenter.classList.add('hidden');
      dom.cityNavHud.classList.add('hidden');
      dom.minimapPanel.classList.add('hidden');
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
      if (game) {
        game.startNewRun();
        sound.startBgm(activeCourse);
      }
    });

    dom.btnStart.addEventListener('click', async () => {
      showCameraError('');
      sound.init();

      const courseType = dom.courseModeSelect.value;
      if (!initCourseEngine(courseType)) return;

      const handMode = dom.handModeSelect.value;
      const accelMode = dom.accelModeSelect.value;
      motion.setHandMode(handMode);
      motion.setControlMode(accelMode);
      motion.setSensitivity(Number(dom.sensitivityRange.value));

      if (handMode !== 'keyboard') {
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

      const isCity = courseType === 'city';
      dom.cityNavHud.classList.remove('hidden');
      dom.trafficSignalBox.classList.toggle('hidden', !isCity);
      dom.minimapPanel.classList.remove('hidden');
      dom.btnRecenter.classList.toggle('hidden', handMode !== 'one_hand');

      game.startNewRun();
      sound.startBgm(courseType);
    });

    // 메인 60fps 렌더링 루프
    let lastTime = performance.now();
    function mainLoop(now) {
      const dt = (now - lastTime) / 1000;
      lastTime = now;

      if (game) {
        const input = getCombinedInput(Math.min(dt, 0.05));
        game.update(dt, input);
      }
      requestAnimationFrame(mainLoop);
    }

    requestAnimationFrame(mainLoop);
  });
})(window);
