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
      hudFpsTag: document.getElementById('hud-fps-tag'),
      hudVersionTag: document.getElementById('hud-version-tag'),
      startVersionBadge: document.getElementById('start-version-badge'),
      mobileModeBadge: document.getElementById('mobile-mode-badge'),
      startBuildMeta: document.getElementById('start-build-meta'),
      guideDetails: document.getElementById('guide-details'),
      hudSpeed: document.getElementById('hud-speed'),
      indGas: document.getElementById('ind-gas'),
      indBrake: document.getElementById('ind-brake'),
      indLka: document.getElementById('ind-lka'),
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
      vehicleSelect: document.getElementById('select-vehicle-id'),
      vehicleFilterTabs: document.getElementById('vehicle-filter-tabs'),
      vehiclePickerGrid: document.getElementById('vehicle-picker-grid'),
      vehicleSpecDesc: document.getElementById('vehicle-spec-desc'),
      btnOpenShowroom: document.getElementById('btn-open-showroom'),
      showroomOverlay: document.getElementById('showroom-overlay'),
      showroomStage: document.getElementById('showroom-stage'),
      showroomPickerGrid: document.getElementById('showroom-picker-grid'),
      showroomVehicleName: document.getElementById('showroom-vehicle-name'),
      showroomVehicleBadge: document.getElementById('showroom-vehicle-badge'),
      showroomVehicleDesc: document.getElementById('showroom-vehicle-desc'),
      srBarAccel: document.getElementById('sr-bar-accel'),
      srBarSpeed: document.getElementById('sr-bar-speed'),
      srBarSteer: document.getElementById('sr-bar-steer'),
      btnShowroomAutorot: document.getElementById('btn-showroom-autorot'),
      btnShowroomZoomIn: document.getElementById('btn-showroom-zoom-in'),
      btnShowroomZoomOut: document.getElementById('btn-showroom-zoom-out'),
      btnShowroomReset: document.getElementById('btn-showroom-reset'),
      btnShowroomClose: document.getElementById('btn-showroom-close'),
      btnShowroomApply: document.getElementById('btn-showroom-apply'),
      handModeSelect: document.getElementById('select-hand-mode'),
      accelModeGroup: document.getElementById('accel-mode-group'),
      accelModeSelect: document.getElementById('select-accel-mode'),
      qualityModeSelect: document.getElementById('select-quality-mode'),
      guideSteer: document.getElementById('guide-steer'),
      guidePedal: document.getElementById('guide-pedal'),
      sensitivityRange: document.getElementById('range-sensitivity'),
      sensitivityValue: document.getElementById('sensitivity-value'),

      btnStart: document.getElementById('btn-start'),
      btnOpenMusicStart: document.getElementById('btn-open-music-start'),
      btnMusicPicker: document.getElementById('btn-music-picker'),
      hudMusicTitle: document.getElementById('hud-music-title'),
      btnMusicNext: document.getElementById('btn-music-next'),
      btnLka: document.getElementById('btn-lka'),
      btnToggleMap: document.getElementById('btn-toggle-map'),
      btnToggleCam: document.getElementById('btn-toggle-cam'),
      btnBgm: document.getElementById('btn-bgm'),
      btnMute: document.getElementById('btn-mute'),
      btnHelp: document.getElementById('btn-help'),
      btnRecenter: document.getElementById('btn-recenter'),
      btnPause: document.getElementById('btn-pause'),
      btnResume: document.getElementById('btn-resume'),
      btnQuit: document.getElementById('btn-quit'),
      btnRestart: document.getElementById('btn-restart'),
      btnMenu: document.getElementById('btn-menu'),

      manualOverlay: document.getElementById('manual-overlay'),
      btnOpenManualStart: document.getElementById('btn-open-manual-start'),
      btnOpenManualPause: document.getElementById('btn-open-manual-pause'),
      btnManualClose: document.getElementById('btn-manual-close'),
      btnManualConfirm: document.getElementById('btn-manual-confirm'),

      musicDrawer: document.getElementById('music-drawer'),
      musicCountBadge: document.getElementById('music-count-badge'),
      btnMusicClose: document.getElementById('btn-music-close'),
      musicNowPlaying: document.getElementById('music-now-playing'),
      btnMusicStop: document.getElementById('btn-music-stop'),
      btnMusicPrev: document.getElementById('btn-music-prev'),
      btnMusicShuffle: document.getElementById('btn-music-shuffle'),
      btnMusicDrawerNext: document.getElementById('btn-music-drawer-next'),
      btnMusicDefault: document.getElementById('btn-music-default'),
      inputMusicSearch: document.getElementById('input-music-search'),
      musicTrackList: document.getElementById('music-track-list'),

      touchControls: document.getElementById('touch-controls'),
      touchSteerPad: document.getElementById('touch-steer-pad'),
      tbtnLeft: document.getElementById('tbtn-left'),
      tbtnRight: document.getElementById('tbtn-right'),
      tbtnGas: document.getElementById('tbtn-gas'),
      tbtnBrake: document.getElementById('tbtn-brake'),
      tbtnRev: document.getElementById('tbtn-rev'),
      tbtnGyroCenter: document.getElementById('tbtn-gyro-center'),

      finalScore: document.getElementById('final-score'),
      finalDistance: document.getElementById('final-distance'),
      finalBest: document.getElementById('final-best')
    };

    const isMobile = Boolean(global.GAME_CONFIG.IS_MOBILE);
    let musicDrawerOpen = false;
    let manualAutoPaused = false;
    let lastRenderedPlaylistSig = '';
    const sound = new global.SoundManager({
      onStateChange: () => syncMusicUi(),
      onError: (msg) => showToast(msg)
    });
    let toastTimer = null;
    let activeCourse = null;
    let game = null;
    let mapVisible = true;
    let camVisible = true;
    let lkaEnabled = true;
    const storageVehicleKey = global.GAME_CONFIG.STORAGE_VEHICLE_KEY || 'motion_driver1_vehicle';
    let selectedVehicleId = 'luxury_gt';
    let vehicleFilter = 'all';
    try {
      const savedVeh = global.localStorage.getItem(storageVehicleKey);
      if (savedVeh) selectedVehicleId = savedVeh;
    } catch (err) {
      // 무시
    }
    if (global.VehicleBuilder) {
      selectedVehicleId = global.VehicleBuilder.getVehicleMeta(selectedVehicleId).id;
    }
    if (dom.vehicleSelect) dom.vehicleSelect.value = selectedVehicleId;
    sound.setVehicleProfile(
      global.VehicleBuilder ? global.VehicleBuilder.getVehicleMeta(selectedVehicleId).engineProfile : 'gt'
    );

    let showroom = null;

    function buildVehicleCardsInto(containerEl, list) {
      if (!containerEl) return;
      containerEl.innerHTML = '';
      const frag = document.createDocumentFragment();
      list.forEach((v) => {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'vehicle-card' + (v.id === selectedVehicleId ? ' selected' : '');
        card.dataset.vehicleId = v.id;
        card.setAttribute('role', 'option');
        card.setAttribute('aria-selected', v.id === selectedVehicleId ? 'true' : 'false');

        const top = document.createElement('div');
        top.className = 'vehicle-card-top';

        const icon = document.createElement('span');
        icon.className = 'vehicle-card-icon';
        icon.textContent = v.icon;

        const badge = document.createElement('span');
        badge.className = 'vehicle-card-badge' + (v.isMoto ? ' moto' : '');
        badge.textContent = v.badge;

        top.appendChild(icon);
        top.appendChild(badge);

        const title = document.createElement('div');
        title.className = 'vehicle-card-name';
        title.textContent = v.shortName;

        card.appendChild(top);
        card.appendChild(title);
        frag.appendChild(card);
      });
      containerEl.appendChild(frag);
      const selectedCard = containerEl.querySelector('.vehicle-card.selected');
      if (selectedCard && typeof selectedCard.scrollIntoView === 'function') {
        selectedCard.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    }

    function syncShowroomMetaUi(meta) {
      if (!meta || !global.VehicleBuilder) return;
      const stats = global.VehicleBuilder.getVehicleStats(meta.id);
      if (dom.showroomVehicleName) dom.showroomVehicleName.textContent = meta.name;
      if (dom.showroomVehicleBadge) dom.showroomVehicleBadge.textContent = `${meta.categoryLabel} · ${meta.badge}`;
      if (dom.showroomVehicleDesc) dom.showroomVehicleDesc.textContent = meta.desc;
      if (dom.srBarAccel) dom.srBarAccel.style.width = `${stats.accel}%`;
      if (dom.srBarSpeed) dom.srBarSpeed.style.width = `${stats.topSpeed}%`;
      if (dom.srBarSteer) dom.srBarSteer.style.width = `${stats.handling}%`;
    }

    function renderVehiclePicker() {
      const catalog = global.VehicleBuilder ? global.VehicleBuilder.CATALOG : [];
      if (!catalog.length) return;

      const filtered = vehicleFilter === 'all'
        ? catalog
        : catalog.filter((v) => v.category === vehicleFilter);

      buildVehicleCardsInto(dom.vehiclePickerGrid, filtered);
      buildVehicleCardsInto(dom.showroomPickerGrid, catalog);

      const meta = global.VehicleBuilder.getVehicleMeta(selectedVehicleId);
      if (dom.vehicleSpecDesc) {
        dom.vehicleSpecDesc.textContent = `${meta.name} (${meta.categoryLabel}) · ${meta.desc}`;
      }
      syncShowroomMetaUi(meta);
    }

    function applySelectedVehicle(vehicleId) {
      const meta = global.VehicleBuilder
        ? global.VehicleBuilder.getVehicleMeta(vehicleId)
        : { id: vehicleId || 'luxury_gt', engineProfile: 'gt' };
      selectedVehicleId = meta.id;
      if (dom.vehicleSelect) dom.vehicleSelect.value = selectedVehicleId;
      try {
        global.localStorage.setItem(storageVehicleKey, selectedVehicleId);
      } catch (err) {
        // 무시
      }
      sound.setVehicleProfile(meta.engineProfile);
      if (game && typeof game.setVehicle === 'function') {
        game.setVehicle(selectedVehicleId);
      }
      if (showroom && showroom.isOpen) {
        showroom.setVehicle(selectedVehicleId);
      }
      renderVehiclePicker();
    }

    function openShowroomModal() {
      if (!dom.showroomOverlay || !global.VehicleShowroom) return;
      if (!showroom) {
        showroom = new global.VehicleShowroom(dom.showroomStage, {
          onVehicleChanged: (meta) => syncShowroomMetaUi(meta)
        });
      }
      dom.showroomOverlay.classList.remove('hidden');
      renderVehiclePicker();
      showroom.open(selectedVehicleId);
    }

    function closeShowroomModal() {
      if (showroom) showroom.close();
      if (dom.showroomOverlay) dom.showroomOverlay.classList.add('hidden');
    }

    renderVehiclePicker();
    if (dom.btnOpenShowroom) {
      dom.btnOpenShowroom.addEventListener('click', openShowroomModal);
    }
    if (dom.btnShowroomClose) {
      dom.btnShowroomClose.addEventListener('click', closeShowroomModal);
    }
    if (dom.btnShowroomApply) {
      dom.btnShowroomApply.addEventListener('click', () => {
        applySelectedVehicle(selectedVehicleId);
        closeShowroomModal();
        const meta = global.VehicleBuilder ? global.VehicleBuilder.getVehicleMeta(selectedVehicleId) : null;
        if (meta) showToast(`${meta.icon} ${meta.name} 선택 완료!`);
      });
    }
    if (dom.btnShowroomAutorot) {
      dom.btnShowroomAutorot.addEventListener('click', () => {
        if (!showroom) return;
        const next = !showroom.autoRotate;
        showroom.setAutoRotate(next);
        dom.btnShowroomAutorot.classList.toggle('active', next);
        dom.btnShowroomAutorot.textContent = next ? '🔄 자동회전 ON' : '🔄 자동회전 OFF';
      });
    }
    if (dom.btnShowroomZoomIn) {
      dom.btnShowroomZoomIn.addEventListener('click', () => showroom && showroom.zoomBy(-0.65));
    }
    if (dom.btnShowroomZoomOut) {
      dom.btnShowroomZoomOut.addEventListener('click', () => showroom && showroom.zoomBy(0.65));
    }
    if (dom.btnShowroomReset) {
      dom.btnShowroomReset.addEventListener('click', () => showroom && showroom.resetView());
    }
    if (dom.showroomPickerGrid) {
      dom.showroomPickerGrid.addEventListener('click', (e) => {
        const card = e.target.closest('.vehicle-card');
        if (!card || !card.dataset.vehicleId) return;
        applySelectedVehicle(card.dataset.vehicleId);
      });
    }
    if (dom.vehicleFilterTabs) {
      dom.vehicleFilterTabs.addEventListener('click', (e) => {
        const btn = e.target.closest('.vehicle-tab-btn');
        if (!btn) return;
        vehicleFilter = btn.dataset.filter || 'all';
        dom.vehicleFilterTabs.querySelectorAll('.vehicle-tab-btn').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        renderVehiclePicker();
      });
    }
    if (dom.vehiclePickerGrid) {
      dom.vehiclePickerGrid.addEventListener('click', (e) => {
        const card = e.target.closest('.vehicle-card');
        if (!card || !card.dataset.vehicleId) return;
        applySelectedVehicle(card.dataset.vehicleId);
      });
    }
    if (dom.vehicleSelect) {
      dom.vehicleSelect.addEventListener('change', () => {
        applySelectedVehicle(dom.vehicleSelect.value);
      });
    }

    // 버전 표시 및 모바일 기본 세팅 동기화
    const appVer = global.GAME_CONFIG.APP_VERSION || 'v2.7.0';
    const buildLabel = global.GAME_CONFIG.BUILD_LABEL || '';
    if (dom.hudVersionTag) dom.hudVersionTag.textContent = appVer;
    if (dom.startVersionBadge) dom.startVersionBadge.textContent = appVer;
    if (dom.startBuildMeta) dom.startBuildMeta.textContent = `${appVer} · ${buildLabel}`;

    if (isMobile) {
      if (dom.mobileModeBadge) dom.mobileModeBadge.classList.remove('hidden');
      if (dom.guideDetails) dom.guideDetails.open = false;
      // 모바일에서는 거치대 없이 바로 쾌적하게 즐길 수 있도록 터치 모드를 기본값으로 선택
      dom.handModeSelect.value = 'touch';
      if (dom.qualityModeSelect) dom.qualityModeSelect.value = 'fast';
    }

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

    const hudCache = {
      score: '', distance: '', lives: '', best: '', speed: '', steerDeg: '',
      navIcon: '', navText: '', sig: '', sigLabel: '', missionType: '', lkaText: ''
    };
    function setCachedText(el, key, val) {
      if (!el || hudCache[key] === val) return;
      hudCache[key] = val;
      el.textContent = val;
    }

    function updateCityNavUi(cityNav) {
      if (!cityNav) return;
      setCachedText(dom.navIcon, 'navIcon', cityNav.icon);
      setCachedText(dom.navText, 'navText', cityNav.text);

      const sig = cityNav.signal;
      if (hudCache.sig !== sig) {
        hudCache.sig = sig;
        dom.sigRed.classList.toggle('on', sig === 'RED');
        dom.sigYellow.classList.toggle('on', sig === 'YELLOW');
        dom.sigLeft.classList.toggle('on', sig === 'LEFT' || sig === 'STRAIGHT_LEFT');
        dom.sigGreen.classList.toggle('on', sig === 'STRAIGHT' || sig === 'STRAIGHT_LEFT');
      }

      let labelText = '주행 중';
      if (sig === 'RED') {
        labelText = `적색 정지 (${cityNav.signalDist}m)`;
      } else if (sig === 'YELLOW') {
        labelText = '황색 감속';
      } else if (sig === 'STRAIGHT_LEFT') {
        labelText = '직좌 동시신호';
      } else if (sig === 'LEFT') {
        labelText = cityNav.missionType === 'STRAIGHT' ? '좌회전 전용 · 직진 대기' : '좌회전 신호 진행';
      } else if (sig === 'STRAIGHT') {
        labelText = cityNav.missionType === 'LEFT' ? '직진 신호 · 좌회전 대기' : '직진 녹색 진행';
      }
      setCachedText(dom.sigLabel, 'sigLabel', labelText);
    }

    function updateHighwayNavUi(highwayNav) {
      if (!highwayNav) return;
      setCachedText(dom.navIcon, 'navIcon', highwayNav.icon);
      setCachedText(dom.navText, 'navText', highwayNav.text);
    }

    function buildGameCallbacks() {
      return {
        vehicleId: selectedVehicleId,
        onHudUpdate: (data) => {
          setCachedText(dom.hudScore, 'score', data.score.toLocaleString());
          setCachedText(dom.hudDistance, 'distance', `${data.distance.toLocaleString()} m`);
          setCachedText(dom.hudLives, 'lives', '♥'.repeat(Math.max(0, data.lives)) || '—');
          setCachedText(dom.hudBest, 'best', data.bestScore.toLocaleString());
          setCachedText(dom.hudSpeed, 'speed', String(data.speedKmh));

          dom.indGas.classList.toggle('active-gas', data.throttle > 0.1);
          dom.indBrake.classList.toggle('active-brake', data.brake > 0.1);
          if (dom.indLka) {
            dom.indLka.classList.toggle('active-lka', data.lkaMode === 'lka');
            dom.indLka.classList.toggle('active-turn', data.lkaMode === 'turn');
            const lkaTxt = data.lkaMode === 'off'
              ? 'LKA OFF'
              : (data.lkaMode === 'turn' ? '회전 보조' : 'LKA');
            setCachedText(dom.indLka, 'lkaText', lkaTxt);
          }

          const degRounded = Math.round(data.steerDeg);
          const degText = `${degRounded}°`;
          if (hudCache.steerDeg !== degText) {
            hudCache.steerDeg = degText;
            dom.wheelSvg.style.transform = `rotate(${degRounded}deg)`;
            dom.hudSteerDeg.textContent = degText;
          }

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
        if (typeof game.setLkaEnabled === 'function') {
          game.setLkaEnabled(lkaEnabled);
        }
        return true;
      } catch (err) {
        showCameraError(`3D 렌더링 초기화 실패: ${err.message}`);
        return false;
      }
    }

    function resolveQualityProfile() {
      const sel = dom.qualityModeSelect ? dom.qualityModeSelect.value : 'auto';
      if (sel === 'fast' || sel === 'balanced' || sel === 'high') return sel;
      return isMobile ? 'fast' : 'balanced';
    }

    function loadAssetsAndPreview(forceRebuild) {
      const q = resolveQualityProfile();
      if (!global.AssetManager) return Promise.resolve();

      dom.btnStart.disabled = true;
      dom.btnStart.textContent = '3D 에셋 로딩 중...';
      dom.assetLoadingBox.classList.remove('hidden');

      return global.AssetManager.loadAll((loaded, total) => {
        const pct = Math.round((loaded / Math.max(1, total)) * 100);
        dom.assetLoadingText.textContent = `3D 디자인 에셋 불러오는 중... (${loaded}/${total})`;
        dom.assetLoadingPct.textContent = `${pct}%`;
        dom.assetProgressFill.style.width = `${pct}%`;
      }, q).then(() => {
        dom.assetLoadingBox.classList.add('hidden');
        dom.btnStart.disabled = false;
        dom.btnStart.textContent = '드라이브 시작';
        if (forceRebuild) activeCourse = null;
        initCourseEngine(dom.courseModeSelect.value);
      });
    }

    loadAssetsAndPreview(false);

    // 코스/품질 변경 시 배경 미리보기 즉시 전환
    dom.courseModeSelect.addEventListener('change', () => {
      showCameraError('');
      if (global.AssetManager && !global.AssetManager.isLoaded) return;
      initCourseEngine(dom.courseModeSelect.value);
    });

    if (dom.qualityModeSelect) {
      dom.qualityModeSelect.addEventListener('change', () => {
        showCameraError('');
        loadAssetsAndPreview(true);
      });
    }

    // 모션캡쳐 컨트롤러 초기화
    const motion = new global.MotionController(dom.webcamVideo, dom.motionCanvas, {
      onStatusChange: (level, text) => {
        dom.statusDot.className = `status-dot ${level}`;
        dom.statusText.textContent = text;
      },
      onGestureUpdate: (text, pedalState) => {
        dom.gestureLabel.textContent = text;
        dom.webcamPanel.classList.toggle('braking', pedalState === 'brake');
        dom.webcamPanel.classList.toggle('accelerating', pedalState === 'gas');
      }
    });

    // 키보드 및 모바일 터치/자이로 상태 관리
    const keys = {
      left: false,
      right: false,
      up: false,
      down: false,
      reverse: false
    };
    const touchState = {
      left: false,
      right: false,
      gas: false,
      brake: false,
      reverse: false
    };
    const gyroState = {
      active: false,
      anchorDeg: null,
      rawDeg: 0,
      hasPrevRaw: false,
      steer: 0,
      steerDeg: 0
    };
    let keyboardSteer = 0;

    function bindHoldButton(el, stateKey) {
      if (!el) return;
      const setPressed = (val) => {
        touchState[stateKey] = val;
        el.classList.toggle('pressed', val);
      };
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (el.setPointerCapture) {
          try { el.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ }
        }
        setPressed(true);
      });
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((evt) => {
        el.addEventListener(evt, (e) => {
          e.preventDefault();
          setPressed(false);
        });
      });
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    bindHoldButton(dom.tbtnLeft, 'left');
    bindHoldButton(dom.tbtnRight, 'right');
    bindHoldButton(dom.tbtnGas, 'gas');
    bindHoldButton(dom.tbtnBrake, 'brake');
    bindHoldButton(dom.tbtnRev, 'reverse');

    function handleDeviceOrientation(e) {
      if (!gyroState.active) return;
      const angle = (global.screen && global.screen.orientation && typeof global.screen.orientation.angle === 'number')
        ? global.screen.orientation.angle
        : (typeof global.orientation === 'number' ? global.orientation : 0);

      let tilt = 0;
      if (angle === 90) {
        tilt = typeof e.beta === 'number' ? e.beta : 0;
      } else if (angle === -90 || angle === 270) {
        tilt = typeof e.beta === 'number' ? -e.beta : 0;
      } else {
        tilt = typeof e.gamma === 'number' ? e.gamma : 0;
      }

      // 기기 수직 상태 근처 짐벌락(순간 180도 급변) 튐 방지
      if (gyroState.hasPrevRaw && Math.abs(tilt - gyroState.rawDeg) > 45) {
        return;
      }
      gyroState.rawDeg = tilt;
      gyroState.hasPrevRaw = true;
      if (gyroState.anchorDeg === null) {
        gyroState.anchorDeg = tilt;
      }

      const relDeg = tilt - gyroState.anchorDeg;
      const deadzone = 3.5;
      let eff = 0;
      if (Math.abs(relDeg) > deadzone) {
        eff = relDeg - Math.sign(relDeg) * deadzone;
      }
      const sens = Number(dom.sensitivityRange.value) || 1.0;
      const maxTilt = 30 / sens;
      const targetSteer = Math.max(-1, Math.min(1, eff / maxTilt));

      gyroState.steer += (targetSteer - gyroState.steer) * 0.24;
      gyroState.steerDeg = gyroState.steer * 75;
    }

    async function enableGyroControl() {
      if (typeof global.DeviceOrientationEvent === 'undefined') {
        throw new Error('이 기기에서는 자이로(기울기) 센서를 지원하지 않습니다. 터치 운전 모드를 선택해 주세요.');
      }
      if (typeof global.DeviceOrientationEvent.requestPermission === 'function') {
        const res = await global.DeviceOrientationEvent.requestPermission();
        if (res !== 'granted') {
          throw new Error('모션·기울기 센서 권한이 거부되었습니다. 설정에서 허용하거나 터치 운전 모드를 사용해 주세요.');
        }
      }
      gyroState.anchorDeg = null;
      gyroState.hasPrevRaw = false;
      gyroState.steer = 0;
      gyroState.steerDeg = 0;
      if (!gyroState.active) {
        gyroState.active = true;
        global.addEventListener('deviceorientation', handleDeviceOrientation);
      }
    }

    function disableGyroControl() {
      if (gyroState.active) {
        gyroState.active = false;
        global.removeEventListener('deviceorientation', handleDeviceOrientation);
      }
      gyroState.anchorDeg = null;
      gyroState.hasPrevRaw = false;
      gyroState.steer = 0;
      gyroState.steerDeg = 0;
    }

    if (dom.tbtnGyroCenter) {
      dom.tbtnGyroCenter.addEventListener('click', () => {
        gyroState.anchorDeg = gyroState.rawDeg;
        showToast('자이로 수평 기준점을 현재 각도로 맞췄습니다');
      });
    }

    global.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {
        if (e.code === 'Escape') {
          toggleMusicDrawer(false);
          e.target.blur();
        }
        return;
      }

      if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = true;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = true;
      if (e.code === 'ArrowUp' || e.code === 'KeyW') keys.up = true;
      if (e.code === 'ArrowDown' || e.code === 'KeyS') keys.down = true;
      if (e.code === 'KeyR') keys.reverse = true;

      if (e.code === 'KeyM') {
        toggleMusicDrawer();
        return;
      }

      if (e.code === 'KeyN') {
        handleNextMusicClick();
        return;
      }

      if (e.code === 'KeyH') {
        const isOpen = dom.manualOverlay && !dom.manualOverlay.classList.contains('hidden');
        toggleManualModal(!isOpen);
        return;
      }

      if (e.code === 'KeyC' && game && game.state === 'PLAYING') {
        if (dom.handModeSelect.value === 'one_hand') {
          motion.resetOneHandAnchor();
          showToast('한손 핸들 중앙 기준점을 재설정했습니다');
        }
      }

      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (e.code === 'Escape' && dom.showroomOverlay && !dom.showroomOverlay.classList.contains('hidden')) {
          closeShowroomModal();
          return;
        }
        if (e.code === 'Escape' && dom.manualOverlay && !dom.manualOverlay.classList.contains('hidden')) {
          toggleManualModal(false);
          return;
        }
        if (e.code === 'Escape' && musicDrawerOpen) {
          toggleMusicDrawer(false);
          return;
        }
        if (game && game.state === 'PLAYING') {
          pauseGame();
        } else if (game && game.state === 'PAUSED') {
          resumeGame();
        }
      }
    });

    global.addEventListener('keyup', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {
        return;
      }
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = false;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = false;
      if (e.code === 'ArrowUp' || e.code === 'KeyW') keys.up = false;
      if (e.code === 'ArrowDown' || e.code === 'KeyS') keys.down = false;
      if (e.code === 'KeyR') keys.reverse = false;
    });

    function syncHandModeUi() {
      const handMode = dom.handModeSelect.value;
      const isMotion = handMode === 'two_hand' || handMode === 'one_hand';
      dom.accelModeGroup.classList.toggle('hidden', !isMotion);

      if (handMode === 'one_hand') {
        dom.guideSteer.innerHTML = '<strong>한손 조향:</strong> 한 손을 들었을 때의 위치가 자동 0° 기준! 좌/우 이동 또는 손목 기울기로 조향 (<code>C</code>로 재보정)';
        dom.guidePedal.innerHTML = '<strong>가속/정차:</strong> 한 손 주먹 쥐기(출발·가속) · 손바닥 활짝 펴기(빠른 정차)';
      } else if (handMode === 'two_hand') {
        dom.guideSteer.innerHTML = '<strong>양손 조향:</strong> 양손으로 가상 핸들을 잡듯 좌우로 기울이기';
        dom.guidePedal.innerHTML = '<strong>가속/정차:</strong> 주먹 쥐기(출발·가속) · 양손 펴기(브레이크·0km/h 완전 정차)';
      } else if (handMode === 'touch') {
        dom.guideSteer.innerHTML = '<strong>터치 조향:</strong> 화면 좌측 ◀ / ▶ 버튼으로 부드럽게 좌·우회전';
        dom.guidePedal.innerHTML = '<strong>터치 페달:</strong> 화면 우측 GAS(가속) · BRK(정차) · R(후진) 멀티터치 조작';
      } else if (handMode === 'gyro') {
        dom.guideSteer.innerHTML = '<strong>자이로 조향:</strong> 스마트폰을 핸들처럼 좌/우로 기울여 조향 (🎯 중앙으로 수평 재설정)';
        dom.guidePedal.innerHTML = '<strong>터치 페달:</strong> 화면 우측 GAS(가속) · BRK(정차) · R(후진) 버튼 사용';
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

      const leftHeld = keys.left || (handMode === 'touch' && touchState.left);
      const rightHeld = keys.right || (handMode === 'touch' && touchState.right);
      const targetSteer = (rightHeld ? 1 : 0) - (leftHeld ? 1 : 0);
      const steerRate = 5.5 * dt;
      if (targetSteer !== 0) {
        keyboardSteer += (targetSteer - keyboardSteer) * Math.min(1, steerRate * 1.4);
      } else {
        keyboardSteer *= Math.max(0, 1 - steerRate * 1.8);
        if (Math.abs(keyboardSteer) < 0.01) keyboardSteer = 0;
      }

      if (handMode === 'touch') {
        return {
          steer: keyboardSteer,
          steerDeg: keyboardSteer * 75,
          throttle: (keys.up || touchState.gas) ? 1 : 0,
          brake: (keys.down || touchState.brake) ? 1 : 0,
          reverse: keys.reverse || touchState.reverse,
          autoAccel: false,
          isDigitalSteer: true
        };
      }

      if (handMode === 'gyro') {
        return {
          steer: kbActive ? keyboardSteer : gyroState.steer,
          steerDeg: kbActive ? keyboardSteer * 75 : gyroState.steerDeg,
          throttle: (keys.up || touchState.gas) ? 1 : 0,
          brake: (keys.down || touchState.brake) ? 1 : 0,
          reverse: keys.reverse || touchState.reverse,
          autoAccel: false,
          isDigitalSteer: kbActive
        };
      }

      if (handMode === 'keyboard' || kbActive) {
        return {
          steer: keyboardSteer,
          steerDeg: keyboardSteer * 75,
          throttle: keys.up ? 1 : 0,
          brake: keys.down ? 1 : 0,
          reverse: keys.reverse,
          autoAccel: false,
          isDigitalSteer: true
        };
      }

      const mState = motion.getState();
      return {
        steer: mState.steer,
        steerDeg: mState.steerDeg,
        throttle: mState.throttle,
        brake: mState.brake,
        reverse: false,
        autoAccel: accelMode === 'motion_auto',
        isDigitalSteer: false
      };
    }

    // UI 이벤트 연결
    dom.sensitivityRange.addEventListener('input', () => {
      const val = Number(dom.sensitivityRange.value);
      dom.sensitivityValue.textContent = `${val.toFixed(1)}x`;
      motion.setSensitivity(val);
    });

    dom.btnToggleMap.addEventListener('click', () => {
      mapVisible = !mapVisible;
      dom.minimapPanel.classList.toggle('hidden', !mapVisible);
      dom.btnToggleMap.classList.toggle('off', !mapVisible);
    });

    dom.btnToggleCam.addEventListener('click', () => {
      camVisible = !camVisible;
      dom.webcamPanel.classList.toggle('hidden', !camVisible);
      dom.btnToggleCam.classList.toggle('off', !camVisible);
      motion.setPreviewVisible(camVisible);
    });

    if (dom.btnLka) {
      dom.btnLka.addEventListener('click', () => {
        lkaEnabled = !lkaEnabled;
        dom.btnLka.classList.toggle('off', !lkaEnabled);
        if (game && typeof game.setLkaEnabled === 'function') {
          game.setLkaEnabled(lkaEnabled);
        }
        showToast(lkaEnabled ? '차선 이탈 방지 & 회전 보조 켜짐' : '차선 이탈 방지 꺼짐 (수동 조향)');
      });
    }

    dom.btnBgm.addEventListener('click', () => {
      sound.init();
      const enabled = sound.toggleBgm();
      dom.btnBgm.classList.toggle('off', !enabled);
      showToast(enabled ? '배경음악 켜짐' : '배경음악 꺼짐');
    });

    function renderMusicTrackList(forceRebuild) {
      if (!dom.musicTrackList) return;
      const ms = sound.getMusicState();
      const songs = sound.getMasilSongs();
      const query = (dom.inputMusicSearch ? dom.inputMusicSearch.value : '').trim().toLowerCase();
      const sig = `${ms.masilStatus}|${songs.length}|${query}`;

      if (forceRebuild || sig !== lastRenderedPlaylistSig) {
        lastRenderedPlaylistSig = sig;
        dom.musicTrackList.innerHTML = '';

        if (ms.masilStatus === 'loading' && songs.length === 0) {
          dom.musicTrackList.innerHTML = '<div class="music-empty">마실뮤직 곡 목록을 불러오는 중입니다...</div>';
          return;
        }
        if (ms.masilStatus === 'error' && songs.length === 0) {
          dom.musicTrackList.innerHTML = '<div class="music-empty">곡 목록을 불러오지 못했습니다. (기본 BGM 사용 가능)</div>';
          return;
        }

        const filtered = query
          ? songs.filter((s) => s.title.toLowerCase().includes(query))
          : songs;

        if (filtered.length === 0) {
          dom.musicTrackList.innerHTML = '<div class="music-empty">검색 결과에 맞는 곡이 없습니다.</div>';
          return;
        }

        const frag = document.createDocumentFragment();
        filtered.forEach((song) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'music-track-item';
          btn.dataset.idx = String(song.index);
          if (ms.bgmEnabled && ms.sourceMode === 'masil' && ms.masilIndex === song.index) {
            btn.classList.add('active');
          }

          const numSpan = document.createElement('span');
          numSpan.className = 'music-track-num';
          numSpan.textContent = String(song.index + 1).padStart(2, '0');

          const nameSpan = document.createElement('span');
          nameSpan.className = 'music-track-name';
          nameSpan.textContent = song.title;

          btn.appendChild(numSpan);
          btn.appendChild(nameSpan);
          frag.appendChild(btn);
        });
        dom.musicTrackList.appendChild(frag);
        return;
      }

      // 리스트 구조가 같을 때는 활성 곡 클래스만 가볍게 토글
      const items = dom.musicTrackList.querySelectorAll('.music-track-item');
      for (let i = 0; i < items.length; i += 1) {
        const idx = Number(items[i].dataset.idx);
        items[i].classList.toggle('active', ms.bgmEnabled && ms.sourceMode === 'masil' && ms.masilIndex === idx);
      }
    }

    function syncMusicUi() {
      const ms = sound.getMusicState();
      if (dom.btnBgm) {
        dom.btnBgm.classList.toggle('off', !ms.bgmEnabled);
      }
      if (dom.musicNowPlaying) {
        dom.musicNowPlaying.textContent = ms.bgmEnabled ? `현재 재생: ${ms.trackTitle}` : '현재 상태: 음악 중지됨';
        dom.musicNowPlaying.classList.toggle('stopped', !ms.bgmEnabled);
      }
      if (dom.btnMusicStop) {
        dom.btnMusicStop.textContent = ms.bgmEnabled ? '⏹ 중지' : '▶ 재생';
        dom.btnMusicStop.classList.toggle('stopped', !ms.bgmEnabled);
      }
      if (dom.hudMusicTitle) {
        dom.hudMusicTitle.textContent = !ms.bgmEnabled
          ? '중지됨'
          : (ms.sourceMode === 'masil' ? ms.shortTitle : '선곡');
      }
      if (dom.btnMusicPicker) {
        dom.btnMusicPicker.classList.toggle('masil-active', ms.bgmEnabled && ms.sourceMode === 'masil');
      }
      if (dom.btnMusicShuffle) {
        dom.btnMusicShuffle.classList.toggle('active', ms.masilShuffle);
        dom.btnMusicShuffle.textContent = ms.masilShuffle ? '🔀 랜덤' : '🔀 순차';
      }
      if (dom.btnMusicDefault) {
        dom.btnMusicDefault.classList.toggle('active', ms.bgmEnabled && ms.sourceMode === 'auto');
      }
      if (dom.musicCountBadge) {
        if (ms.masilStatus === 'ready') {
          dom.musicCountBadge.textContent = `${ms.playlistCount}곡`;
        } else if (ms.masilStatus === 'loading') {
          dom.musicCountBadge.textContent = '불러오는 중';
        } else if (ms.masilStatus === 'error') {
          dom.musicCountBadge.textContent = '연결 오류';
        } else {
          dom.musicCountBadge.textContent = '대기';
        }
      }
      if (dom.btnOpenMusicStart) {
        dom.btnOpenMusicStart.textContent = !ms.bgmEnabled
          ? '🎧 음악 중지됨'
          : (ms.sourceMode === 'masil'
            ? `🎧 ${ms.shortTitle}`
            : (ms.playlistCount > 0 ? `🎧 마실뮤직 (${ms.playlistCount}곡)` : '🎧 마실뮤직 선곡'));
      }
      renderMusicTrackList(false);
    }

    function toggleMusicDrawer(forceOpen) {
      if (!dom.musicDrawer) return;
      musicDrawerOpen = typeof forceOpen === 'boolean' ? forceOpen : !musicDrawerOpen;
      dom.musicDrawer.classList.toggle('hidden', !musicDrawerOpen);
      if (musicDrawerOpen && sound.masilStatus !== 'ready') {
        sound.loadMasilPlaylist(sound.masilStatus === 'error');
      }
      syncMusicUi();
    }

    function handleNextMusicClick() {
      sound.init();
      const songs = sound.getMasilSongs();
      if (!songs.length) {
        toggleMusicDrawer(true);
        showToast('마실뮤직 곡 목록을 불러오는 중입니다');
        return;
      }
      const next = sound.nextMasilTrack();
      if (next) showToast(`⏭ ${next.title}`);
    }

    if (dom.btnMusicPicker) {
      dom.btnMusicPicker.addEventListener('click', () => toggleMusicDrawer());
    }
    if (dom.btnOpenMusicStart) {
      dom.btnOpenMusicStart.addEventListener('click', () => toggleMusicDrawer());
    }
    if (dom.btnMusicClose) {
      dom.btnMusicClose.addEventListener('click', () => toggleMusicDrawer(false));
    }
    if (dom.btnMusicNext) {
      dom.btnMusicNext.addEventListener('click', handleNextMusicClick);
    }
    if (dom.btnMusicDrawerNext) {
      dom.btnMusicDrawerNext.addEventListener('click', handleNextMusicClick);
    }
    if (dom.btnMusicPrev) {
      dom.btnMusicPrev.addEventListener('click', () => {
        sound.init();
        const prev = sound.prevMasilTrack();
        if (prev) showToast(`⏮ ${prev.title}`);
      });
    }
    if (dom.btnMusicShuffle) {
      dom.btnMusicShuffle.addEventListener('click', () => {
        const sh = sound.toggleShuffle();
        showToast(sh ? '🔀 랜덤 연속 재생' : '🔀 순차 연속 재생');
      });
    }
    if (dom.btnMusicDefault) {
      dom.btnMusicDefault.addEventListener('click', () => {
        sound.selectDefaultCourseBgm();
        showToast('📻 기본 코스 배경음악으로 전환했습니다');
      });
    }
    if (dom.btnMusicStop) {
      dom.btnMusicStop.addEventListener('click', () => {
        sound.init();
        if (sound.bgmEnabled) {
          sound.stopMusic();
          showToast('⏹ 배경음악을 중지했습니다');
        } else {
          const fallbackCourse = activeCourse || (game && game.state === 'PLAYING' ? dom.courseModeSelect.value : 'menu');
          sound.resumeBgm(fallbackCourse);
          showToast('🎵 음악 재생을 다시 시작했습니다');
        }
      });
    }
    if (dom.inputMusicSearch) {
      dom.inputMusicSearch.addEventListener('input', () => renderMusicTrackList(true));
    }
    if (dom.musicTrackList) {
      dom.musicTrackList.addEventListener('click', (e) => {
        const btn = e.target.closest('.music-track-item');
        if (!btn) return;
        const idx = Number(btn.dataset.idx);
        const songs = sound.getMasilSongs();
        if (sound.selectMasilTrack(idx) && songs[idx]) {
          showToast(`🎧 ${songs[idx].title}`);
        }
      });
    }

    // 백그라운드에서 마실뮤직 목록 미리 불러오기 (초기 3D 로딩 비차단)
    setTimeout(() => {
      sound.loadMasilPlaylist(false);
    }, 600);

    dom.btnMute.addEventListener('click', () => {
      sound.init();
      const muted = sound.toggleMute();
      dom.btnMute.textContent = muted ? '🔇' : '🔊';
    });

    dom.btnRecenter.addEventListener('click', () => {
      motion.resetOneHandAnchor();
      showToast('한손 핸들 중앙 기준점을 재설정했습니다');
    });

    function pauseGame(silentOverlay) {
      if (!game || game.state !== 'PLAYING') return;
      game.setPaused(true);
      sound.updateEngine(0, false);
      sound.stopBgm();
      if (silentOverlay !== true) {
        dom.pauseOverlay.classList.remove('hidden');
      }
    }

    function resumeGame() {
      if (!game || game.state !== 'PAUSED') return;
      dom.pauseOverlay.classList.add('hidden');
      game.setPaused(false);
      sound.resumeBgm(activeCourse);
    }

    function toggleManualModal(forceOpen) {
      if (!dom.manualOverlay) return;
      const shouldOpen = typeof forceOpen === 'boolean'
        ? forceOpen
        : dom.manualOverlay.classList.contains('hidden');

      if (shouldOpen) {
        if (game && game.state === 'PLAYING') {
          manualAutoPaused = true;
          pauseGame(true);
        } else {
          manualAutoPaused = false;
        }
        dom.manualOverlay.classList.remove('hidden');
      } else {
        dom.manualOverlay.classList.add('hidden');
        if (manualAutoPaused) {
          manualAutoPaused = false;
          resumeGame();
        }
      }
    }

    [dom.btnOpenManualStart, dom.btnOpenManualPause, dom.btnHelp].forEach((btn) => {
      if (btn) {
        btn.addEventListener('click', () => toggleManualModal(true));
      }
    });
    [dom.btnManualClose, dom.btnManualConfirm].forEach((btn) => {
      if (btn) {
        btn.addEventListener('click', () => toggleManualModal(false));
      }
    });
    if (dom.manualOverlay) {
      dom.manualOverlay.addEventListener('click', (e) => {
        if (e.target === dom.manualOverlay) {
          toggleManualModal(false);
        }
      });
    }

    // 백그라운드 탭 전환 또는 앱 전환 시 자동 일시정지 (사고 및 오디오 지속 방지)
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && game && game.state === 'PLAYING') {
        pauseGame();
      }
    });

    function returnToMenu() {
      motion.stop();
      disableGyroControl();
      Object.keys(touchState).forEach((k) => { touchState[k] = false; });
      document.body.classList.remove('has-touch-controls');
      if (game) game.returnToMenu();
      toggleMusicDrawer(false);
      sound.updateEngine(0, false);
      sound.startBgm('menu');

      dom.hudTop.classList.add('hidden');
      dom.hudBottom.classList.add('hidden');
      dom.webcamPanel.classList.add('hidden');
      dom.touchControls.classList.add('hidden');
      dom.btnToggleCam.classList.add('hidden');
      dom.btnRecenter.classList.add('hidden');
      dom.cityNavHud.classList.add('hidden');
      dom.minimapPanel.classList.add('hidden');
      dom.pauseOverlay.classList.add('hidden');
      dom.gameoverOverlay.classList.add('hidden');
      if (dom.manualOverlay) dom.manualOverlay.classList.add('hidden');
      manualAutoPaused = false;
      dom.startOverlay.classList.remove('hidden');
    }

    dom.btnPause.addEventListener('click', () => pauseGame(false));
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
      const isMotion = handMode === 'two_hand' || handMode === 'one_hand';
      motion.setHandMode(handMode);
      motion.setControlMode(accelMode);
      motion.setSensitivity(Number(dom.sensitivityRange.value));

      disableGyroControl();

      if (isMotion) {
        dom.btnStart.disabled = true;
        dom.btnStart.textContent = '웹캠 준비 중...';
        try {
          await motion.start();
          camVisible = true;
          motion.setPreviewVisible(true);
          dom.webcamPanel.classList.remove('hidden');
          dom.webcamPanel.classList.remove('braking', 'accelerating');
          dom.btnToggleCam.classList.remove('hidden');
          dom.btnToggleCam.classList.remove('off');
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
        dom.btnToggleCam.classList.add('hidden');
      }

      if (handMode === 'gyro') {
        try {
          await enableGyroControl();
        } catch (err) {
          showCameraError(err.message);
          return;
        }
      }

      const showTouchPad = handMode === 'touch' || handMode === 'gyro';
      document.body.classList.toggle('has-touch-controls', showTouchPad);
      dom.touchControls.classList.toggle('hidden', !showTouchPad);
      dom.touchSteerPad.classList.toggle('hidden', handMode !== 'touch');
      dom.tbtnGyroCenter.classList.toggle('hidden', handMode !== 'gyro');

      dom.startOverlay.classList.add('hidden');
      dom.gameoverOverlay.classList.add('hidden');
      dom.pauseOverlay.classList.add('hidden');
      dom.hudTop.classList.remove('hidden');
      dom.hudBottom.classList.remove('hidden');

      const isCity = courseType === 'city';
      dom.cityNavHud.classList.remove('hidden');
      dom.trafficSignalBox.classList.toggle('hidden', !isCity);
      dom.minimapPanel.classList.toggle('hidden', !mapVisible);
      dom.btnRecenter.classList.toggle('hidden', handMode !== 'one_hand');

      game.startNewRun();
      sound.startBgm(courseType);
    });

    // 메인 60fps 렌더링 루프 & 실시간 FPS 계측
    let lastTime = performance.now();
    let fpsFrames = 0;
    let fpsLastReport = lastTime;
    function mainLoop(now) {
      requestAnimationFrame(mainLoop);
      const dt = (now - lastTime) / 1000;
      lastTime = now;

      fpsFrames += 1;
      if (now - fpsLastReport >= 500) {
        const fps = Math.round((fpsFrames * 1000) / (now - fpsLastReport));
        if (dom.hudFpsTag) {
          dom.hudFpsTag.textContent = `${fps} FPS`;
        }
        fpsFrames = 0;
        fpsLastReport = now;
      }

      if (game) {
        const input = getCombinedInput(Math.min(dt, 0.05));
        game.update(dt, input);
      }
    }

    requestAnimationFrame(mainLoop);
  });
})(window);
