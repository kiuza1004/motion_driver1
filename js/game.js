(function (global) {
  'use strict';

  const TRAFFIC_COLORS = [0xef4444, 0xf59e0b, 0x10b981, 0x8b5cf6, 0xec4899, 0xe2e8f0];

  const RIBBON_SLICES = 76;     // 전방 280m 곡선 도로 분할 수
  const SLICE_STEP = 4.0;       // 슬라이스 간격 (m)
  const BACK_SLICES = 6;        // 차량 뒤쪽 24m까지 곡선 유지
  const COURSE_LEN = 4800;      // 4.8km 대형 순환 고속도로 (기존 320m 대비 15배)

  // 휴게소 및 졸음쉼터 구간 정의 (우측 감속차로 -> 주차장 -> 가속합류로)
  const REST_ZONES = [
    {
      id: 'drowsy_1',
      type: 'DROWSY',
      name: '푸른숲 졸음쉼터',
      startS: 680,
      endS: 1000,
      rampLen: 55,
      bayWidth: 13.0,
      bonus: 500,
      healFull: false
    },
    {
      id: 'service_1',
      type: 'SERVICE',
      name: '행복 고속도로 휴게소',
      startS: 2180,
      endS: 2780,
      rampLen: 70,
      bayWidth: 18.0,
      bonus: 1000,
      healFull: true
    },
    {
      id: 'drowsy_2',
      type: 'DROWSY',
      name: '전망대 졸음쉼터',
      startS: 3600,
      endS: 3940,
      rampLen: 55,
      bayWidth: 13.0,
      bonus: 500,
      healFull: false
    }
  ];

  // 도로 구간(곡률, 경사, 구간명) 정의 — 부드러운 코사인 전환
  const COURSE_SECTIONS = [
    { start: 0,    end: 260,  curv: 0.0,     slope: 0.0,    zone: '도심 진입 고속도로', icon: '🛣️' },
    { start: 260,  end: 470,  curv: 0.0022,  slope: 0.012,  zone: '완만한 우커브 구간', icon: '↗️' },
    { start: 470,  end: 660,  curv: -0.0020, slope: -0.008, zone: 'S자 커브 구간', icon: '↖️' },
    { start: 660,  end: 1020, curv: 0.0,     slope: 0.0,    zone: '푸른숲 졸음쉼터 구간', icon: '🅿️' },
    { start: 1020, end: 1360, curv: 0.0030,  slope: 0.020,  zone: '산악 와인딩 우커브', icon: '⛰️' },
    { start: 1360, end: 1680, curv: -0.0028, slope: -0.018, zone: '산악 와인딩 좌커브', icon: '⛰️' },
    { start: 1680, end: 2140, curv: 0.0014,  slope: 0.0,    zone: '백두산 터널 구간', icon: '🚇', isTunnel: true },
    { start: 2140, end: 2820, curv: 0.0,     slope: 0.0,    zone: '행복 휴게소 구간', icon: '🏪' },
    { start: 2820, end: 3220, curv: -0.0024, slope: 0.010,  zone: '해안 대교 좌커브', icon: '🌉', isBridge: true },
    { start: 3220, end: 3580, curv: 0.0024,  slope: -0.010, zone: '해안 대교 우커브', icon: '🌉', isBridge: true },
    { start: 3580, end: 3960, curv: 0.0,     slope: 0.0,    zone: '전망대 졸음쉼터 구간', icon: '🅿️' },
    { start: 3960, end: 4380, curv: -0.0025, slope: 0.014,  zone: '고속 연속 커브 구간', icon: '↖️' },
    { start: 4380, end: 4800, curv: 0.0018,  slope: -0.012, zone: '피니시 고속 구간', icon: '🏁' }
  ];

  function wrapS(s) {
    return ((s % COURSE_LEN) + COURSE_LEN) % COURSE_LEN;
  }

  function smoothstep01(t) {
    const c = Math.max(0, Math.min(1, t));
    return c * c * (3 - 2 * c);
  }

  /**
   * 4.8km 곡선·언덕·터널·대교·졸음쉼터·대형 휴게소가 포함된 3D 고속도로 주행 엔진
   */
  class DrivingGame {
    constructor(containerEl, minimapCanvasEl, callbacks) {
      // 이전 2-인자 시그니처 하위 호환 처리
      if (typeof minimapCanvasEl === 'object' && minimapCanvasEl && !minimapCanvasEl.getContext) {
        callbacks = minimapCanvasEl;
        minimapCanvasEl = null;
      }

      this.container = containerEl;
      this.minimapCanvas = minimapCanvasEl || null;
      this.minimapCtx = this.minimapCanvas ? this.minimapCanvas.getContext('2d') : null;
      this.callbacks = callbacks || {};
      this.cfg = global.GAME_CONFIG;

      this.scene = null;
      this.camera = null;
      this.renderer = null;
      this.isMobile = Boolean(global.GAME_CONFIG && global.GAME_CONFIG.IS_MOBILE);
      this.qualityProfile =
        (global.AssetManager && global.AssetManager.loadedQuality) ||
        (this.isMobile ? 'fast' : 'balanced');
      this.isUltraLight = this.qualityProfile === 'fast';
      this.isLightweight = this.qualityProfile !== 'high';
      this.minimapCounter = 0;

      this.playerCar = null;
      this.frontWheelPivots = [];
      this.playerSpinWheels = [];
      this.brakeLightMat = null;
      this.leftBlinkerMat = null;
      this.rightBlinkerMat = null;
      this.vehicleId = (callbacks && callbacks.vehicleId) || 'luxury_gt';
      this.vehicleMeta = this._resolveVehicleMeta(this.vehicleId);

      // 동적 곡선 리본 메시들
      this.roadMesh = null;
      this.groundMesh = null;
      this.waterMesh = null;
      this.leftRailMesh = null;
      this.rightRailMesh = null;
      this.centerLineMesh = null;
      this.leftEdgeMesh = null;
      this.rightEdgeMesh = null;
      this.roadTexture = null;
      this.ownedTextures = [];
      this.skyColor = null;
      this.tunnelSkyColor = null;
      this.dayFogColor = null;
      this.tunnelFogColor = null;

      // 곡선 투영 룩업 테이블
      this.curveTable = [];
      for (let i = 0; i < RIBBON_SLICES; i += 1) {
        this.curveTable.push({ x: 0, y: 0, z: 0, heading: 0, s: 0, rightEdge: 11 });
      }

      // 풀링/고정 3D 오브젝트
      this.laneDashes = [];
      this.sceneryPool = [];
      this.courseFeatures = [];
      this.trafficCars = [];
      this.coins = [];
      this.shared = {};

      // 런타임 상태
      this.state = 'MENU';
      this.playerS = 0;
      this.lapCount = 1;
      this.speed = this.cfg.CRUISE_SPEED;
      this.currentAccel = 0;
      this.smoothThrottle = 0;
      this.smoothBrake = 0;
      this.playerX = 2.6;
      this.score = 0;
      this.distance = 0;
      this.lives = this.cfg.INITIAL_LIVES;
      this.maxLives = 5;
      this.invulnerableTimer = 0;
      this.shakeTimer = 0;
      this.trafficSpawnTimer = 1.0;
      this.coinSpawnTimer = 1.4;
      this.restedZonesThisLap = new Set();
      this.wasInRestBay = false;
      this.lkaEnabled = true;
      this.lkaMode = 'idle';

      this.bestScore = this._loadBestScore();

      this._initThree();
      this._buildCurvedRibbonMeshes();
      this._buildLaneDashPool();
      this._buildSceneryPool();
      this._buildCourseFeatures();
      this._buildPlayerCar();

      // 모든 텍스처·셰이더 프로그램 사전 예열 (주행 중 첫 등장 버벅임 제거)
      if (this.renderer && typeof this.renderer.initTexture === 'function') {
        this.scene.traverse((obj) => {
          if (obj.material) {
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            mats.forEach((m) => { if (m && m.map) this.renderer.initTexture(m.map); });
          }
        });
      }

      this._onResize = this._handleResize.bind(this);
      global.addEventListener('resize', this._onResize);
    }

    _initThree() {
      if (typeof global.THREE === 'undefined') {
        throw new Error('Three.js 라이브러리를 불러오지 못했습니다.');
      }
      const THREE = global.THREE;

      this.scene = new THREE.Scene();
      this.skyColor = new THREE.Color(0x60a5fa);
      this.tunnelSkyColor = new THREE.Color(0x0f172a);
      this.dayFogColor = new THREE.Color(0x93c5fd);
      this.tunnelFogColor = new THREE.Color(0x1e293b);
      this.scene.background = this.skyColor.clone();
      const fogNear = this.isUltraLight ? 65 : (this.isLightweight ? 95 : 115);
      const fogFar = this.isUltraLight ? 170 : (this.isLightweight ? 220 : 265);
      const camFar = this.isUltraLight ? 190 : (this.isLightweight ? 240 : 300);
      this.scene.fog = new THREE.Fog(0x93c5fd, fogNear, fogFar);

      const width = this.container.clientWidth || global.innerWidth;
      const height = this.container.clientHeight || global.innerHeight;
      this.camera = new THREE.PerspectiveCamera(64, width / height, 0.1, camFar);
      this.camera.position.set(2.6, 4.6, 9.2);
      this.camera.lookAt(2.6, 1.4, -22);

      this.renderer = new THREE.WebGLRenderer({
        antialias: this.qualityProfile === 'high',
        powerPreference: 'high-performance'
      });
      this.renderer.setSize(width, height);
      const maxDpr = this.isUltraLight ? 1.0 : (this.qualityProfile === 'balanced' ? 1.25 : 1.5);
      this.renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, maxDpr));
      this.renderer.outputEncoding = THREE.sRGBEncoding;
      if (this.qualityProfile === 'high') {
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.1;
      } else {
        this.renderer.toneMapping = THREE.NoToneMapping;
      }
      this.container.innerHTML = '';
      this.container.appendChild(this.renderer.domElement);

      const hemiLight = new THREE.HemisphereLight(0xf0f9ff, 0x334155, 1.08);
      this.scene.add(hemiLight);

      const sunLight = new THREE.DirectionalLight(0xfffbeb, 1.05);
      sunLight.position.set(40, 75, 35);
      this.scene.add(sunLight);

      if (!this.isLightweight) {
        const fillLight = new THREE.DirectionalLight(0xbfdbfe, 0.38);
        fillLight.position.set(-40, 40, -30);
        this.scene.add(fillLight);
      }

      this.shared.wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.34, 12);
      this.shared.wheelGeo.rotateZ(Math.PI / 2);
      this.shared.wheelMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
      this.shared.glassMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
      this.shared.headlightMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
      this.shared.taillightMat = new THREE.MeshBasicMaterial({ color: 0xdc2626 });

      this.shared.coinGeo = new THREE.CylinderGeometry(0.7, 0.7, 0.18, 16);
      this.shared.coinGeo.rotateX(Math.PI / 2);
      this.shared.coinMat = new THREE.MeshLambertMaterial({
        color: 0xfacc15,
        emissive: 0x854d0e
      });
    }

    _getSectionAt(s) {
      const ws = wrapS(s);
      for (let i = 0; i < COURSE_SECTIONS.length; i += 1) {
        const sec = COURSE_SECTIONS[i];
        if (ws >= sec.start && ws < sec.end) return sec;
      }
      return COURSE_SECTIONS[0];
    }

    _getCurvatureAndSlope(s) {
      const ws = wrapS(s);
      let curv = 0;
      let slope = 0;
      const blend = 48;

      for (let i = 0; i < COURSE_SECTIONS.length; i += 1) {
        const sec = COURSE_SECTIONS[i];
        if (ws >= sec.start && ws < sec.end) {
          // 구간 양 끝에서 부드럽게 감쇠해 곡률 급변(뚝 끊김) 방지
          const fadeIn = smoothstep01((ws - sec.start) / blend);
          const fadeOut = smoothstep01((sec.end - ws) / blend);
          const w = Math.min(fadeIn, fadeOut);
          curv = sec.curv * w;
          slope = sec.slope * w;
          break;
        }
      }
      return { curv, slope };
    }

    _getRestZoneAt(s) {
      const ws = wrapS(s);
      for (let i = 0; i < REST_ZONES.length; i += 1) {
        const rz = REST_ZONES[i];
        if (ws >= rz.startS && ws <= rz.endS) return rz;
      }
      return null;
    }

    _getRightRoadEdge(s) {
      const baseHalf = this.cfg.ROAD_WIDTH / 2; // 11m
      const rz = this._getRestZoneAt(s);
      if (!rz) return baseHalf;

      const ws = wrapS(s);
      if (ws < rz.startS + rz.rampLen) {
        const t = smoothstep01((ws - rz.startS) / rz.rampLen);
        return baseHalf + rz.bayWidth * t;
      }
      if (ws > rz.endS - rz.rampLen) {
        const t = smoothstep01((rz.endS - ws) / rz.rampLen);
        return baseHalf + rz.bayWidth * t;
      }
      return baseHalf + rz.bayWidth;
    }

    _getRestDriveEdge(s) {
      const baseLimit = this.cfg.MAX_PLAYER_X; // 9.4m
      const rz = this._getRestZoneAt(s);
      if (!rz) return baseLimit;

      // 주차 차량/주유소/정자 시설물 영역 직전(주행 차로 끝)까지만 주행 허용
      const safeBayDrive = rz.type === 'SERVICE' ? 9.8 : 7.2;
      const ws = wrapS(s);
      let t = 1;
      if (ws < rz.startS + rz.rampLen) {
        t = smoothstep01((ws - rz.startS) / rz.rampLen);
      } else if (ws > rz.endS - rz.rampLen) {
        t = smoothstep01((rz.endS - ws) / rz.rampLen);
      }
      return baseLimit + safeBayDrive * t;
    }

    _createRibbonGeometry(sliceCount) {
      const THREE = global.THREE;
      const geo = new THREE.BufferGeometry();
      const positions = new Float32Array(sliceCount * 2 * 3);
      const uvs = new Float32Array(sliceCount * 2 * 2);
      const indices = [];

      for (let i = 0; i < sliceCount; i += 1) {
        uvs[i * 4 + 0] = 0;
        uvs[i * 4 + 1] = i * 0.45;
        uvs[i * 4 + 2] = 1;
        uvs[i * 4 + 3] = i * 0.45;
        if (i < sliceCount - 1) {
          const a = i * 2;
          const b = a + 1;
          const c = a + 2;
          const d = a + 3;
          indices.push(a, b, c, b, d, c);
        }
      }

      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      return geo;
    }

    _buildCurvedRibbonMeshes() {
      const THREE = global.THREE;
      const assets = global.AssetManager;

      // 1. 지면 & 대교 하부 강물 리본 (각 슬라이스 위치별로 자연스럽게 강바닥/강물 분리)
      this.groundMat = new THREE.MeshLambertMaterial({ color: 0x3b7a48, side: THREE.DoubleSide });
      this.groundMesh = new THREE.Mesh(this._createRibbonGeometry(RIBBON_SLICES), this.groundMat);
      this.groundMesh.frustumCulled = false;
      this.scene.add(this.groundMesh);

      const waterMat = new THREE.MeshLambertMaterial({ color: 0x1d4ed8, side: THREE.DoubleSide });
      this.waterMesh = new THREE.Mesh(this._createRibbonGeometry(RIBBON_SLICES), waterMat);
      this.waterMesh.frustumCulled = false;
      this.scene.add(this.waterMesh);

      // 2. 아스팔트 4차선 + 휴게소/졸음쉼터 확장 리본 (경량 모드 Lambert)
      this.roadTexture = assets ? assets.getTiledTexture('asphalt', 3, 1) : null;
      const roadMat = this.roadTexture
        ? (this.isLightweight
            ? new THREE.MeshLambertMaterial({ map: this.roadTexture, side: THREE.DoubleSide })
            : new THREE.MeshStandardMaterial({
                map: this.roadTexture,
                roughness: 0.9,
                metalness: 0.05,
                side: THREE.DoubleSide
              }))
        : new THREE.MeshLambertMaterial({ color: 0x334155, side: THREE.DoubleSide });

      this.roadMesh = new THREE.Mesh(this._createRibbonGeometry(RIBBON_SLICES), roadMat);
      this.roadMesh.frustumCulled = false;
      this.scene.add(this.roadMesh);

      // 3. 중앙 황색 실선 및 좌/우 차도 경계선 리본
      const yellowMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide });
      const whiteMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide });

      this.centerLineMesh = new THREE.Mesh(this._createRibbonGeometry(RIBBON_SLICES), yellowMat);
      this.centerLineMesh.frustumCulled = false;
      this.scene.add(this.centerLineMesh);

      this.leftEdgeMesh = new THREE.Mesh(this._createRibbonGeometry(RIBBON_SLICES), whiteMat);
      this.leftEdgeMesh.frustumCulled = false;
      this.scene.add(this.leftEdgeMesh);

      this.rightEdgeMesh = new THREE.Mesh(this._createRibbonGeometry(RIBBON_SLICES), whiteMat);
      this.rightEdgeMesh.frustumCulled = false;
      this.scene.add(this.rightEdgeMesh);

      // 4. 좌/우 곡선 가드레일 리본 (휴게소/쉼터 구간에서 우측으로 자연스럽게 확장!)
      const railMat = new THREE.MeshLambertMaterial({ color: 0x94a3b8, side: THREE.DoubleSide });
      this.leftRailMesh = new THREE.Mesh(this._createRibbonGeometry(RIBBON_SLICES), railMat);
      this.leftRailMesh.frustumCulled = false;
      this.scene.add(this.leftRailMesh);

      this.rightRailMesh = new THREE.Mesh(this._createRibbonGeometry(RIBBON_SLICES), railMat);
      this.rightRailMesh.frustumCulled = false;
      this.scene.add(this.rightRailMesh);
    }

    _buildLaneDashPool() {
      const THREE = global.THREE;
      const dashGeo = new THREE.PlaneGeometry(0.22, 4.2);
      dashGeo.rotateX(-Math.PI / 2);
      const dashMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });

      // 좌측/우측 편도 2차선 점선 (-5.2, +5.2)
      for (let i = 0; i < 24; i += 1) {
        [-5.2, 5.2].forEach((laneX) => {
          const mesh = new THREE.Mesh(dashGeo, dashMat);
          this.scene.add(mesh);
          this.laneDashes.push({ mesh, laneX, offsetIdx: i });
        });
      }
    }

    _buildSceneryPool() {
      const THREE = global.THREE;
      const assets = global.AssetManager;
      const treeKeys = ['tree_01', 'tree_02'];

      const fallbackTrunkGeo = new THREE.CylinderGeometry(0.28, 0.36, 2.2, 6);
      const fallbackTrunkMat = new THREE.MeshLambertMaterial({ color: 0x5c2d0c });
      const fallbackLeafGeo = new THREE.ConeGeometry(1.7, 4.4, 7);
      const fallbackLeafMat = new THREE.MeshLambertMaterial({ color: 0x15803d });

      const poleGeo = new THREE.CylinderGeometry(0.1, 0.14, 6.0, 6);
      const poleMat = new THREE.MeshLambertMaterial({ color: 0x64748b });
      const lampGeo = new THREE.BoxGeometry(1.1, 0.2, 0.4);
      const lampMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });

      for (let i = 0; i < 14; i += 1) {
        [-1, 1].forEach((side) => {
          // 가로등
          const customLamp = assets ? assets.cloneModel('street_lamp') : null;
          let lampMesh = customLamp;
          if (!lampMesh) {
            lampMesh = new THREE.Group();
            const pole = new THREE.Mesh(poleGeo, poleMat);
            pole.position.y = 3.0;
            lampMesh.add(pole);
            const head = new THREE.Mesh(lampGeo, lampMat);
            head.position.set(-side * 0.5, 5.9, 0);
            lampMesh.add(head);
          }
          this.scene.add(lampMesh);
          this.sceneryPool.push({ mesh: lampMesh, kind: 'lamp', side, slot: i });

          // 가로수
          const customTree = assets ? assets.cloneModel(treeKeys[i % treeKeys.length]) : null;
          let treeMesh = customTree;
          if (!treeMesh) {
            treeMesh = new THREE.Group();
            const t = new THREE.Mesh(fallbackTrunkGeo, fallbackTrunkMat);
            t.position.y = 1.1;
            treeMesh.add(t);
            const f = new THREE.Mesh(fallbackLeafGeo, fallbackLeafMat);
            f.position.y = 4.0;
            treeMesh.add(f);
          }
          this.scene.add(treeMesh);
          this.sceneryPool.push({ mesh: treeMesh, kind: 'tree', side, slot: i, extraOut: 5.5 + (i % 3) * 2.5 });
        });
      }
    }

    _createSignboardTexture(title, subtitle, bgHex) {
      const THREE = global.THREE;
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 160;
      const ctx = canvas.getContext('2d');

      ctx.fillStyle = bgHex || '#047857';
      ctx.fillRect(0, 0, 512, 160);

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 8;
      ctx.strokeRect(10, 10, 492, 140);

      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = 'bold 42px "Malgun Gothic", sans-serif';
      ctx.fillText(title, 256, 74);

      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 28px "Malgun Gothic", sans-serif';
      ctx.fillText(subtitle, 256, 124);

      const tex = new THREE.CanvasTexture(canvas);
      tex.encoding = THREE.sRGBEncoding;
      this.ownedTextures.push(tex);
      return tex;
    }

    _createOverheadGantry(title, subtitle, bgHex) {
      const THREE = global.THREE;
      const group = new THREE.Group();
      const steelMat = new THREE.MeshLambertMaterial({ color: 0x94a3b8 });

      // 좌우 기둥 및 상단 트러스 빔 (22m 고속도로 횡단)
      [-12.2, 12.2].forEach((x) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 8.8, 8), steelMat);
        post.position.set(x, 4.4, 0);
        group.add(post);
      });
      const beam = new THREE.Mesh(new THREE.BoxGeometry(25.2, 0.45, 0.45), steelMat);
      beam.position.set(0, 8.4, 0);
      group.add(beam);

      const signMat = new THREE.MeshBasicMaterial({
        map: this._createSignboardTexture(title, subtitle, bgHex)
      });
      const board = new THREE.Mesh(new THREE.BoxGeometry(11.5, 3.4, 0.25), signMat);
      board.position.set(1.5, 7.6, 0.25);
      group.add(board);

      return group;
    }

    _createTunnelArch() {
      const THREE = global.THREE;
      const group = new THREE.Group();
      const wallMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
      const lightMat = new THREE.MeshBasicMaterial({ color: 0xfdba74 });

      // 좌우 터널 벽 + 상단 곡면 아치
      [-12.4, 12.4].forEach((x) => {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(1.4, 8.5, 22), wallMat);
        wall.position.set(x, 4.25, 0);
        group.add(wall);
      });
      const roof = new THREE.Mesh(new THREE.BoxGeometry(26.2, 1.4, 22), wallMat);
      roof.position.set(0, 8.8, 0);
      group.add(roof);

      // 터널 내부 천장 오렌지 나트륨 조명등
      [-5.5, 5.5].forEach((x) => {
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.22, 6.0), lightMat);
        lamp.position.set(x, 8.0, 0);
        group.add(lamp);
      });

      return group;
    }

    _createBridgePylon() {
      const THREE = global.THREE;
      const group = new THREE.Group();
      const pylonMat = new THREE.MeshLambertMaterial({ color: 0xe11d48 });
      const cableMat = new THREE.MeshLambertMaterial({ color: 0xe2e8f0 });

      [-12.6, 12.6].forEach((x) => {
        const tower = new THREE.Mesh(new THREE.BoxGeometry(1.5, 24, 1.8), pylonMat);
        tower.position.set(x, 12, 0);
        group.add(tower);
      });
      const crossTop = new THREE.Mesh(new THREE.BoxGeometry(26.8, 1.4, 1.4), pylonMat);
      crossTop.position.set(0, 21.5, 0);
      group.add(crossTop);

      const crossMid = new THREE.Mesh(new THREE.BoxGeometry(26.8, 0.9, 1.0), cableMat);
      crossMid.position.set(0, 14.5, 0);
      group.add(crossMid);

      return group;
    }

    _createDrowsyShelterFacility(title) {
      const THREE = global.THREE;
      const assets = global.AssetManager;
      const group = new THREE.Group();
      // 그룹 원점(lateralX = 11.0)이 본선 우측 경계선, bayWidth = 13.0m

      // 안내 입간판 (외곽 가드레일 바깥 진입부에 배치해 충돌 없음)
      const signMat = new THREE.MeshBasicMaterial({
        map: this._createSignboardTexture(title, '우측 진입 · 감속 휴식 (+♥)', '#0369a1')
      });
      const sign = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.0, 0.2), signMat);
      sign.position.set(14.5, 4.0, 48);
      group.add(sign);

      const poleMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
      [12.4, 16.6].forEach((x) => {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 3.8, 6), poleMat);
        p.position.set(x, 1.9, 48);
        group.add(p);
      });

      // 정자 / 파고라 휴식 쉼터 (가드레일 바깥 잔디 위 x = 16.5)
      const woodMat = new THREE.MeshLambertMaterial({ color: 0x92400e });
      const roofMat = new THREE.MeshLambertMaterial({ color: 0x0f766e });
      const shelterRoof = new THREE.Mesh(new THREE.ConeGeometry(4.2, 1.8, 4), roofMat);
      shelterRoof.rotation.y = Math.PI / 4;
      shelterRoof.position.set(16.5, 4.4, -6);
      group.add(shelterRoof);

      [
        [14.5, -8.0], [18.5, -8.0], [14.5, -4.0], [18.5, -4.0]
      ].forEach(([px, pz]) => {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 3.5, 6), woodMat);
        col.position.set(px, 1.75, pz);
        group.add(col);
      });

      // 간이 화장실 부스 (가드레일 바깥 잔디 위 x = 16.8)
      const booth = new THREE.Mesh(
        new THREE.BoxGeometry(4.4, 3.4, 6.0),
        new THREE.MeshLambertMaterial({ color: 0xe2e8f0 })
      );
      booth.position.set(16.8, 1.7, -24);
      group.add(booth);

      // 주차선 4칸 (우측 주차 구역 x = 7.2 ~ 12.2)
      const lineMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
      for (let k = -24; k <= 24; k += 12) {
        const pLine = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 0.22), lineMat);
        pLine.rotation.x = -Math.PI / 2;
        pLine.position.set(9.6, 0.05, k);
        group.add(pLine);
      }

      // 쉼터 주차구역에 주차된 차량 1대 (주행 차로 x < 7.2 와 분리)
      const parked = assets ? assets.cloneModel('ai_car_02') : null;
      if (parked) {
        parked.position.set(9.8, 0, -16);
        parked.rotation.y = 0;
        group.add(parked);
      }

      return group;
    }

    _createServiceAreaFacility() {
      const THREE = global.THREE;
      const assets = global.AssetManager;
      const group = new THREE.Group();
      // 그룹 원점(lateralX = 11.0)이 본선 우측 경계선, bayWidth = 18.0m

      // 대형 휴게소 입구 간판 (외곽 진입부 잔디 위 배치)
      const signMat = new THREE.MeshBasicMaterial({
        map: this._createSignboardTexture('행복 고속도로 휴게소', '식당 · 주유소 · 전체 생명 회복', '#047857')
      });
      const sign = new THREE.Mesh(new THREE.BoxGeometry(8.5, 2.8, 0.25), signMat);
      sign.position.set(16.5, 5.2, 86);
      group.add(sign);

      // 휴게소 본관 건물 (가드레일 바깥 광장 x = 24.5 ~ 25.0)
      const bld1 = assets ? assets.cloneModel('building_01') : null;
      if (bld1) {
        bld1.position.set(24.5, 0, 12);
        bld1.rotation.y = -Math.PI / 2;
        group.add(bld1);
      } else {
        const hall = new THREE.Mesh(
          new THREE.BoxGeometry(12, 8, 36),
          new THREE.MeshLambertMaterial({ color: 0xe2e8f0 })
        );
        hall.position.set(24.5, 4, 12);
        group.add(hall);
      }

      const bld2 = assets ? assets.cloneModel('building_03') : null;
      if (bld2) {
        bld2.position.set(25.0, 0, -28);
        bld2.rotation.y = -Math.PI / 2;
        group.add(bld2);
      }

      // 주유소 캐노피 (주차장 우측 x = 15.2, 주행 차로 x < 9.8 과 분리)
      const canopyRoof = new THREE.Mesh(
        new THREE.BoxGeometry(6.2, 0.9, 22),
        new THREE.MeshLambertMaterial({ color: 0x0284c7 })
      );
      canopyRoof.position.set(15.2, 5.6, -66);
      group.add(canopyRoof);

      const stripeRoof = new THREE.Mesh(
        new THREE.BoxGeometry(6.4, 0.3, 22.2),
        new THREE.MeshBasicMaterial({ color: 0xf43f5e })
      );
      stripeRoof.position.set(15.2, 5.2, -66);
      group.add(stripeRoof);

      const pillarMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
      const pumpMat = new THREE.MeshLambertMaterial({ color: 0xef4444 });
      [-59, -66, -73].forEach((pz) => {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.6, 5.2, 0.6), pillarMat);
        pillar.position.set(16.4, 2.6, pz);
        group.add(pillar);

        const pump = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.8, 0.9), pumpMat);
        pump.position.set(14.5, 0.9, pz);
        group.add(pump);
      });

      // 넓은 주차장 주차선 + 주차된 차량들 (x = 12.2 ~ 14.5 구역)
      const lineMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
      for (let z = -34; z <= 42; z += 9.5) {
        const line = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 0.24), lineMat);
        line.rotation.x = -Math.PI / 2;
        line.position.set(12.8, 0.05, z);
        group.add(line);
      }

      const parkedKeys = ['ai_car_01', 'ai_car_02', 'ai_car_03'];
      [32, 14, -18].forEach((pz, idx) => {
        const pCar = assets ? assets.cloneModel(parkedKeys[idx % parkedKeys.length]) : null;
        if (pCar) {
          pCar.position.set(12.6, 0, pz);
          pCar.rotation.y = Math.PI / 2;
          group.add(pCar);
        }
      });

      return group;
    }

    _buildCourseFeatures() {
      const addFeature = (s, lateralX, mesh, maxVisibleAhead) => {
        mesh.visible = false;
        this.scene.add(mesh);
        this.courseFeatures.push({
          s: wrapS(s),
          lateralX,
          mesh,
          maxVisibleAhead: maxVisibleAhead || 255
        });
      };

      // 1. 한국형 고속도로 오버헤드 안내 표지판 (주요 지점 240m 전방)
      addFeature(460,  0, this._createOverheadGantry('푸른숲 졸음쉼터 220m →', '우측 진입 · 안전 휴식', '#0369a1'));
      addFeature(1460, 0, this._createOverheadGantry('백두산 터널 220m', '전방 곡선 터널 · 감속 주의', '#047857'));
      addFeature(1940, 0, this._createOverheadGantry('행복 휴게소 240m ↗', '식당 · 주유소 · 차량 정비', '#047857'));
      addFeature(2680, 0, this._createOverheadGantry('해안 대교 150m', '강변 연속 커브 구간', '#047857'));
      addFeature(3380, 0, this._createOverheadGantry('전망대 졸음쉼터 220m →', '우측 진입 · 졸음운전 예방', '#0369a1'));

      // 2. 졸음쉼터 2곳 & 대형 휴게소 1곳 3D 시설물 (기준선: 본선 우측 경계 11.0m)
      addFeature(840,  11.0, this._createDrowsyShelterFacility('푸른숲 졸음쉼터'), 265);
      addFeature(2480, 11.0, this._createServiceAreaFacility(), 270);
      addFeature(3770, 11.0, this._createDrowsyShelterFacility('전망대 졸음쉼터'), 265);

      // 3. 백두산 터널 연속 아치 (s = 1710 ~ 2110, 22m 간격)
      for (let ts = 1710; ts <= 2110; ts += 22) {
        addFeature(ts, 0, this._createTunnelArch(), 260);
      }

      // 4. 해안 대교 주탑 (s = 2880 ~ 3520, 125m 간격)
      for (let bs = 2880; bs <= 3520; bs += 125) {
        addFeature(bs, 0, this._createBridgePylon(), 270);
      }
    }

    _resolveVehicleMeta(vehicleId) {
      if (global.VehicleBuilder && typeof global.VehicleBuilder.getVehicleMeta === 'function') {
        return global.VehicleBuilder.getVehicleMeta(vehicleId);
      }
      return {
        id: vehicleId || 'luxury_gt',
        isMoto: false,
        accelMult: 1.0,
        maxSpeedMult: 1.0,
        steerMult: 1.0,
        leanScale: 0.07,
        camHeightHw: 4.6,
        camDistHw: 9.2,
        hwHalfWidth: 1.0
      };
    }

    setVehicle(vehicleId) {
      this.vehicleId = vehicleId || 'luxury_gt';
      this.vehicleMeta = this._resolveVehicleMeta(this.vehicleId);
      this._buildPlayerCar();
      if (this.playerCar) {
        this.playerCar.position.set(this.playerX, 0, 0);
        this.playerCar.rotation.set(0, 0, 0);
      }
      if (this.scene && this.camera && this.renderer) {
        const vm = this.vehicleMeta;
        const aheadPt = this._projectPoint(32, this.playerX * 0.45, 1.3);
        this.camera.position.set(this.playerX * 0.72, vm.camHeightHw, vm.camDistHw);
        this.camera.lookAt(aheadPt.x, aheadPt.y, aheadPt.z);
        this.renderer.render(this.scene, this.camera);
      }
    }

    _buildPlayerCar() {
      const THREE = global.THREE;
      if (this.playerCar && this.scene) {
        this.scene.remove(this.playerCar);
      }

      if (global.VehicleBuilder && typeof global.VehicleBuilder.buildPlayerVehicle === 'function') {
        const built = global.VehicleBuilder.buildPlayerVehicle(this.vehicleId, {
          isLightweight: this.isLightweight
        });
        this.vehicleMeta = built.meta;
        this.brakeLightMat = built.brakeLightMat;
        this.leftBlinkerMat = built.leftBlinkerMat;
        this.rightBlinkerMat = built.rightBlinkerMat;
        this.frontWheelPivots = built.steerPivots;
        this.playerSpinWheels = built.spinWheels;
        this.playerCar = built.root;
        this.playerCar.position.set(this.playerX, 0, 0);
        this.scene.add(this.playerCar);
        return;
      }

      const assets = global.AssetManager;
      const car = new THREE.Group();
      this.brakeLightMat = new THREE.MeshBasicMaterial({ color: 0x991b1b });
      this.frontWheelPivots = [];
      this.playerSpinWheels = [];

      const customCar = assets ? assets.cloneModel('player_car') : null;
      if (customCar) {
        car.add(customCar);
        [-0.58, 0.58].forEach((x) => {
          const tl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.08), this.brakeLightMat);
          tl.position.set(x, 0.68, 2.12);
          car.add(tl);
        });
      } else {
        const bodyMat = new THREE.MeshLambertMaterial({ color: 0x0ea5e9 });
        const accentMat = new THREE.MeshLambertMaterial({ color: 0x0369a1 });

        const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.65, 4.3), bodyMat);
        chassis.position.y = 0.62;
        car.add(chassis);

        const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.58, 2.05), accentMat);
        cabin.position.set(0, 1.18, 0.2);
        car.add(cabin);

        const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.42, 2.12), this.shared.glassMat);
        windshield.position.set(0, 1.18, 0.2);
        car.add(windshield);

        [-0.68, 0.68].forEach((x) => {
          const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.1), this.shared.headlightMat);
          hl.position.set(x, 0.66, -2.16);
          car.add(hl);

          const tl = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.2, 0.1), this.brakeLightMat);
          tl.position.set(x, 0.68, 2.16);
          car.add(tl);
        });
      }

      car.position.set(this.playerX, 0, 0);
      this.scene.add(car);
      this.playerCar = car;
    }

    _createTrafficCar(laneIndex) {
      const THREE = global.THREE;
      const assets = global.AssetManager;
      const car = new THREE.Group();
      const aiKeys = ['ai_car_01', 'ai_car_02', 'ai_car_03'];
      const chosenKey = aiKeys[Math.floor(Math.random() * aiKeys.length)];
      const customAi = assets ? assets.cloneModel(chosenKey) : null;
      let carLength = 4.2;

      if (customAi) {
        car.add(customAi);
      } else {
        const color = TRAFFIC_COLORS[Math.floor(Math.random() * TRAFFIC_COLORS.length)];
        const body = new THREE.Mesh(
          new THREE.BoxGeometry(1.95, 0.72, carLength),
          new THREE.MeshLambertMaterial({ color })
        );
        body.position.y = 0.78;
        car.add(body);
      }

      const laneX = this.cfg.LANE_CENTERS[laneIndex];
      this.scene.add(car);

      return {
        mesh: car,
        laneIndex,
        laneX,
        ds: 215, // 플레이어 전방 215m 지점에서 스폰
        speed: 14 + Math.random() * 14,
        halfWidth: 1.0,
        halfLength: carLength / 2,
        nearMissAwarded: false
      };
    }

    _spawnTrafficWave() {
      const busyLanes = new Set();
      this.trafficCars.forEach((tc) => {
        if (tc.ds > 165) busyLanes.add(tc.laneIndex);
      });

      const availableLanes = [0, 1, 2, 3].filter((idx) => !busyLanes.has(idx));
      if (availableLanes.length <= 1) return;

      const laneIndex = availableLanes[Math.floor(Math.random() * availableLanes.length)];
      this.trafficCars.push(this._createTrafficCar(laneIndex));
    }

    _spawnCoin() {
      const THREE = global.THREE;
      const laneIndex = Math.floor(Math.random() * this.cfg.LANE_COUNT);
      const laneX = this.cfg.LANE_CENTERS[laneIndex];

      const blocked = this.trafficCars.some(
        (tc) => Math.abs(tc.laneX - laneX) < 1.6 && tc.ds > 190
      );
      if (blocked) return;

      const mesh = new THREE.Mesh(this.shared.coinGeo, this.shared.coinMat);
      this.scene.add(mesh);
      this.coins.push({ mesh, laneX, ds: 210 });
    }

    _rebuildCurveTable() {
      // 슬라이스 BACK_SLICES가 ds = 0 (플레이어 위치)
      const zeroIdx = BACK_SLICES;
      this.curveTable[zeroIdx].x = 0;
      this.curveTable[zeroIdx].y = 0;
      this.curveTable[zeroIdx].z = 0;
      this.curveTable[zeroIdx].heading = 0;
      this.curveTable[zeroIdx].s = this.playerS;
      this.curveTable[zeroIdx].rightEdge = this._getRightRoadEdge(this.playerS);

      // 전방 투영 적분
      let x = 0;
      let y = 0;
      let heading = 0;
      for (let i = zeroIdx + 1; i < RIBBON_SLICES; i += 1) {
        const ds = (i - zeroIdx) * SLICE_STEP;
        const sampleS = this.playerS + ds;
        const { curv, slope } = this._getCurvatureAndSlope(sampleS);
        heading += curv * SLICE_STEP;
        x += Math.sin(heading) * SLICE_STEP;
        y += slope * SLICE_STEP;

        const pt = this.curveTable[i];
        pt.x = x;
        pt.y = y;
        pt.z = -ds;
        pt.heading = heading;
        pt.s = sampleS;
        pt.rightEdge = this._getRightRoadEdge(sampleS);
      }

      // 후방 투영 적분
      x = 0;
      y = 0;
      heading = 0;
      for (let i = zeroIdx - 1; i >= 0; i -= 1) {
        const ds = (i - zeroIdx) * SLICE_STEP;
        const sampleS = this.playerS + ds;
        const { curv, slope } = this._getCurvatureAndSlope(sampleS);
        heading -= curv * SLICE_STEP;
        x -= Math.sin(heading) * SLICE_STEP;
        y -= slope * SLICE_STEP;

        const pt = this.curveTable[i];
        pt.x = x;
        pt.y = y;
        pt.z = -ds;
        pt.heading = heading;
        pt.s = sampleS;
        pt.rightEdge = this._getRightRoadEdge(sampleS);
      }
    }

    _projectPoint(ds, lateralX, localY) {
      const fIdx = BACK_SLICES + ds / SLICE_STEP;
      const clamped = Math.max(0, Math.min(RIBBON_SLICES - 1.001, fIdx));
      const i0 = Math.floor(clamped);
      const t = clamped - i0;
      const p0 = this.curveTable[i0];
      const p1 = this.curveTable[i0 + 1];

      const cx = p0.x + (p1.x - p0.x) * t;
      const cy = p0.y + (p1.y - p0.y) * t;
      const cz = p0.z + (p1.z - p0.z) * t;
      const heading = p0.heading + (p1.heading - p0.heading) * t;
      const rightEdge = p0.rightEdge + (p1.rightEdge - p0.rightEdge) * t;

      return {
        x: cx + lateralX * Math.cos(heading),
        y: cy + (localY || 0),
        z: cz,
        heading,
        rightEdge
      };
    }

    _updateRibbonMeshes() {
      const halfRoad = this.cfg.ROAD_WIDTH / 2; // 11m
      const curSec = this._getSectionAt(this.playerS);

      // 터널 진입 시 배경 및 안개 어둡게 전환해 실제 터널 주행감 구현
      const targetBg = curSec.isTunnel ? this.tunnelSkyColor : this.skyColor;
      const targetFog = curSec.isTunnel ? this.tunnelFogColor : this.dayFogColor;
      this.scene.background.lerp(targetBg, 0.08);
      this.scene.fog.color.lerp(targetFog, 0.08);

      const writeStrip = (mesh, leftFn, rightFn, yFn, uvShift) => {
        const pos = mesh.geometry.attributes.position.array;
        const uv = mesh.geometry.attributes.uv.array;
        for (let i = 0; i < RIBBON_SLICES; i += 1) {
          const pt = this.curveTable[i];
          const cosH = Math.cos(pt.heading);
          const lx = leftFn(pt);
          const rx = rightFn(pt);
          const ly = yFn ? yFn(pt, 0) : pt.y;
          const ry = yFn ? yFn(pt, 1) : pt.y;

          const base = i * 6;
          pos[base + 0] = pt.x + lx * cosH;
          pos[base + 1] = ly;
          pos[base + 2] = pt.z;

          pos[base + 3] = pt.x + rx * cosH;
          pos[base + 4] = ry;
          pos[base + 5] = pt.z;

          if (uvShift !== undefined) {
            const v = (pt.s * 0.12);
            uv[i * 4 + 1] = v;
            uv[i * 4 + 3] = v;
          }
        }
        mesh.geometry.attributes.position.needsUpdate = true;
        if (uvShift !== undefined) {
          mesh.geometry.attributes.uv.needsUpdate = true;
        }
      };

      // 1. 지면 리본 (대교 구간은 강바닥 -8.5m로 내리고, 평지는 -0.15m 유지 → 지면 점프 제거)
      writeStrip(
        this.groundMesh,
        () => -150,
        () => 160,
        (pt) => {
          const sec = this._getSectionAt(pt.s);
          return pt.y - (sec.isBridge ? 8.5 : 0.15);
        }
      );

      // 1-2. 강물 리본 (대교 인근 구간에서만 활성화해 평상시 오버드로우 제거)
      const ws = wrapS(this.playerS);
      const nearBridge = ws >= 2540 && ws <= 3640;
      this.waterMesh.visible = nearBridge;
      if (nearBridge) {
        writeStrip(
          this.waterMesh,
          () => -150,
          () => 160,
          (pt) => pt.y - 4.6
        );
      }

      // 2. 아스팔트 도로 + 우측 쉼터/휴게소 확장 베이 리본
      writeStrip(
        this.roadMesh,
        () => -halfRoad,
        (pt) => pt.rightEdge,
        (pt) => pt.y,
        true
      );

      // 3. 중앙선 및 좌/우 경계선
      writeStrip(this.centerLineMesh, () => -0.15, () => 0.15, (pt) => pt.y + 0.03);
      writeStrip(this.leftEdgeMesh, () => -halfRoad + 0.35, () => -halfRoad + 0.65, (pt) => pt.y + 0.03);
      writeStrip(this.rightEdgeMesh, () => halfRoad - 0.65, () => halfRoad - 0.35, (pt) => pt.y + 0.03);

      // 4. 좌/우 수직 가드레일 리본 (우측 가드레일은 휴게소/쉼터 외곽선을 따라 확장)
      writeStrip(
        this.leftRailMesh,
        () => -halfRoad - 0.6,
        () => -halfRoad - 0.6,
        (pt, side) => pt.y + (side === 0 ? 0.0 : 0.85)
      );
      writeStrip(
        this.rightRailMesh,
        (pt) => pt.rightEdge + 0.6,
        (pt) => pt.rightEdge + 0.6,
        (pt, side) => pt.y + (side === 0 ? 0.0 : 0.85)
      );
    }

    _updateWorldObjects() {
      const halfRoad = this.cfg.ROAD_WIDTH / 2;

      // 1. 차선 점선 배치
      const dashSpacing = 11;
      const baseDashS = Math.floor(this.playerS / dashSpacing) * dashSpacing;
      for (let i = 0; i < this.laneDashes.length; i += 1) {
        const d = this.laneDashes[i];
        const ds = baseDashS + d.offsetIdx * dashSpacing - this.playerS;
        if (ds < -16 || ds > 250) {
          d.mesh.visible = false;
          continue;
        }
        d.mesh.visible = true;
        const p = this._projectPoint(ds, d.laneX, 0.03);
        d.mesh.position.set(p.x, p.y, p.z);
        d.mesh.rotation.y = -p.heading;
      }

      // 2. 도로변 가로등·가로수 배치 (터널/대교/쉼터 구역 자동 회피)
      const propSpacing = this.isLightweight ? 28 : 20;
      const maxPropDist = this.isLightweight ? 175 : 255;
      const basePropS = Math.floor(this.playerS / propSpacing) * propSpacing;
      for (let i = 0; i < this.sceneryPool.length; i += 1) {
        const item = this.sceneryPool[i];
        const worldS = basePropS + item.slot * propSpacing;
        const ds = worldS - this.playerS;
        if (ds < -20 || ds > maxPropDist) {
          item.mesh.visible = false;
          continue;
        }

        const sec = this._getSectionAt(worldS);
        const restHere = item.side > 0 ? this._getRestZoneAt(worldS) : null;
        if (sec.isTunnel || (sec.isBridge && item.kind === 'tree') || (restHere && item.kind === 'tree')) {
          item.mesh.visible = false;
          continue;
        }

        const pInfo = this._projectPoint(ds, 0, 0);
        const edgeX = item.side > 0 ? pInfo.rightEdge : halfRoad;
        const lat =
          item.kind === 'lamp'
            ? item.side * (edgeX + 1.4)
            : item.side * (edgeX + item.extraOut);

        const p = this._projectPoint(ds, lat, 0);
        item.mesh.visible = true;
        item.mesh.position.set(p.x, p.y, p.z);
        item.mesh.rotation.y =
          item.kind === 'lamp'
            ? -p.heading + (item.side > 0 ? -Math.PI / 2 : Math.PI / 2)
            : -p.heading;
      }

      // 3. 코스 고정 시설물 (표지판, 졸음쉼터, 휴게소, 터널 아치, 대교 주탑)
      const curModS = wrapS(this.playerS);
      const mobileMaxFeat = this.isLightweight ? 185 : 275;
      for (let i = 0; i < this.courseFeatures.length; i += 1) {
        const feat = this.courseFeatures[i];
        let ds = feat.s - curModS;
        if (ds < -COURSE_LEN / 2) ds += COURSE_LEN;
        if (ds > COURSE_LEN / 2) ds -= COURSE_LEN;

        if (ds < -22 || ds > Math.min(feat.maxVisibleAhead, mobileMaxFeat)) {
          feat.mesh.visible = false;
          continue;
        }

        const p = this._projectPoint(ds, feat.lateralX, 0);
        feat.mesh.visible = true;
        feat.mesh.position.set(p.x, p.y, p.z);
        feat.mesh.rotation.y = -p.heading;
      }
    }

    startNewRun() {
      this._clearDynamicEntities();
      this.playerS = 0;
      this.lapCount = 1;
      this.speed = this.cfg.CRUISE_SPEED;
      this.currentAccel = 0;
      this.smoothThrottle = 0;
      this.smoothBrake = 0;
      this.playerX = 2.6;
      this.score = 0;
      this.distance = 0;
      this.lives = this.cfg.INITIAL_LIVES;
      this.invulnerableTimer = 0;
      this.shakeTimer = 0;
      this.trafficSpawnTimer = 1.0;
      this.coinSpawnTimer = 1.4;
      this.restedZonesThisLap.clear();
      this.wasInRestBay = false;

      this.playerCar.visible = true;
      this.playerCar.position.set(this.playerX, 0, 0);
      this.playerCar.rotation.set(0, 0, 0);

      this.state = 'PLAYING';
      this._rebuildCurveTable();
      this._updateRibbonMeshes();
      this._updateWorldObjects();
      this._emitHud(0, 0, 0);
    }

    setPaused(paused) {
      if (this.state !== 'PLAYING' && this.state !== 'PAUSED') return;
      this.state = paused ? 'PAUSED' : 'PLAYING';
    }

    setLkaEnabled(enabled) {
      this.lkaEnabled = Boolean(enabled);
      if (!this.lkaEnabled) {
        this.lkaMode = 'off';
      } else if (this.lkaMode === 'off') {
        this.lkaMode = 'idle';
      }
    }

    returnToMenu() {
      this._clearDynamicEntities();
      this.state = 'MENU';
      this.playerX = 2.6;
      this.speed = this.cfg.CRUISE_SPEED;
      this.playerCar.visible = true;
      this.playerCar.position.set(this.playerX, 0, 0);
      this.playerCar.rotation.set(0, 0, 0);
    }

    update(dt, input) {
      const clampedDt = Math.min(dt, 0.05);

      if (this.state === 'MENU') {
        this.playerS += 18 * clampedDt;
        this._rebuildCurveTable();
        this._updateRibbonMeshes();
        this._updateWorldObjects();
        this.renderer.render(this.scene, this.camera);
        return;
      }

      if (this.state !== 'PLAYING') {
        this.renderer.render(this.scene, this.camera);
        return;
      }

      const activeRestZone = this._getRestZoneAt(this.playerS);
      const isInRestBay = Boolean(activeRestZone && this.playerX > 11.2);
      if (isInRestBay !== this.wasInRestBay) {
        this.wasInRestBay = isInRestBay;
        if (typeof this.callbacks.onRestZoneChange === 'function') {
          this.callbacks.onRestZoneChange(isInRestBay);
        }
      }
      // 쉼터/휴게소 내부에서는 0 km/h 완전 정차 휴식 허용!
      const effectiveMinSpeed = isInRestBay ? 0 : this.cfg.MIN_SPEED;

      // 1. 비대칭 제어: 부드러운 가속 유지 + 브레이크 시 양(+)의 관성 즉시 차단 & 신속 제동
      const rawThrottle = Math.max(0, Math.min(1, input.throttle || 0));
      const rawBrake = Math.max(0, Math.min(1, input.brake || 0));
      const accelRampUp = this.cfg.PEDAL_RAMP_UP || 1.5;
      const brakeRampUp = this.cfg.BRAKE_RAMP_UP || 16.0;
      const rampDown = this.cfg.PEDAL_RAMP_DOWN || 2.8;

      const stepPedal = (cur, target, upRate) => {
        const rate = target > cur ? upRate : rampDown;
        const delta = target - cur;
        const maxStep = rate * clampedDt;
        if (Math.abs(delta) <= maxStep) return target;
        return cur + Math.sign(delta) * maxStep;
      };

      if (rawBrake > 0.08) {
        this.smoothThrottle = 0;
        if (this.currentAccel > 0) this.currentAccel = 0;
      } else {
        this.smoothThrottle = stepPedal(this.smoothThrottle, rawThrottle, accelRampUp);
      }
      this.smoothBrake = stepPedal(this.smoothBrake, rawBrake, brakeRampUp);

      const vm = this.vehicleMeta || { accelMult: 1, maxSpeedMult: 1, steerMult: 1, leanScale: 0.07, camHeightHw: 4.6, camDistHw: 9.2, hwHalfWidth: 1.0 };
      const vehicleMaxSpeed = this.cfg.MAX_SPEED * vm.maxSpeedMult;

      let targetAccel = 0;
      if (this.smoothBrake > 0.05) {
        const minEase = 0.82 + 0.18 * Math.min(1, Math.max(0, this.speed - effectiveMinSpeed) / 4);
        targetAccel = -this.cfg.BRAKE_RATE * this.smoothBrake * minEase;
      } else if (this.smoothThrottle > 0.05) {
        const speedKmh = Math.max(0, this.speed) * this.cfg.SPEED_TO_KMH;
        const launchLimitKmh = this.cfg.LAUNCH_SPEED_KMH || 30;
        const launchAccel = (this.cfg.LAUNCH_ACCEL_RATE || this.cfg.ACCEL_RATE) * vm.accelMult;
        const baseAccel = this.cfg.ACCEL_RATE * vm.accelMult;
        let effectiveAccelRate = baseAccel;
        if (speedKmh < launchLimitKmh) {
          const blendStartKmh = Math.max(0, launchLimitKmh - 6);
          const blend = speedKmh <= blendStartKmh
            ? 0
            : (speedKmh - blendStartKmh) / (launchLimitKmh - blendStartKmh);
          effectiveAccelRate = launchAccel * (1 - blend) + baseAccel * blend;
        }
        const topEase = Math.min(1, Math.max(0.15, (vehicleMaxSpeed - this.speed) / 10));
        targetAccel = effectiveAccelRate * this.smoothThrottle * topEase;
      } else if (isInRestBay) {
        // 쉼터 내부에서는 자연스럽게 서행/정차
        targetAccel = this.speed > 0.1 ? -this.cfg.COAST_DECEL * 1.1 : 0;
      } else if (this.speed > this.cfg.CRUISE_SPEED) {
        targetAccel = -Math.min(this.cfg.COAST_DECEL, (this.speed - this.cfg.CRUISE_SPEED) * 0.9);
      } else if (this.speed < this.cfg.CRUISE_SPEED) {
        targetAccel = Math.min(this.cfg.COAST_DECEL * 0.65, (this.cfg.CRUISE_SPEED - this.speed) * 0.9);
      }

      const smoothRate = this.smoothBrake > 0.05
        ? (this.cfg.BRAKE_SMOOTH_RATE || 8.0)
        : (this.cfg.ACCEL_SMOOTH_RATE || 3.6);
      const jerkAlpha = Math.min(1, smoothRate * clampedDt);
      this.currentAccel += (targetAccel - this.currentAccel) * jerkAlpha;
      this.speed += this.currentAccel * clampedDt;
      this.speed = Math.max(effectiveMinSpeed, Math.min(vehicleMaxSpeed, this.speed));

      this.brakeLightMat.color.setHex(this.smoothBrake > 0.1 || this.speed < 0.5 ? 0xff1e42 : 0x7f1d1d);

      // 2. 좌우 조향 + 곡선 고속도로 원심력 드리프트 + 차선 이탈 방지(LKA)
      const { curv } = this._getCurvatureAndSlope(this.playerS);
      const speedFactor = 0.55 + (this.speed / vehicleMaxSpeed) * 0.6;
      const centrifugalDrift = curv * this.speed * this.speed * 0.055;
      const rawSteer = Math.max(-1, Math.min(1, input.steer || 0));

      let lateralDeltaX = rawSteer * this.cfg.LATERAL_SPEED * speedFactor * vm.steerMult - centrifugalDrift;
      let visualSteer = rawSteer;

      if (!this.lkaEnabled) {
        this.lkaMode = 'off';
      } else if (Math.abs(rawSteer) < 0.15 && !isInRestBay && this.playerX <= 9.6) {
        const lanes = this.cfg.LANE_CENTERS || [-7.8, -2.6, 2.6, 7.8];
        let targetLaneX = lanes[0];
        let bestLaneDist = Infinity;
        for (let i = 0; i < lanes.length; i += 1) {
          const d = Math.abs(this.playerX - lanes[i]);
          if (d < bestLaneDist) {
            bestLaneDist = d;
            targetLaneX = lanes[i];
          }
        }
        const laneErr = targetLaneX - this.playerX;
        lateralDeltaX = Math.max(-6.5, Math.min(6.5, laneErr * 4.2));
        visualSteer = Math.max(-0.22, Math.min(0.22, laneErr * 0.08));
        this.lkaMode = 'lka';
      } else {
        this.lkaMode = 'idle';
      }

      this.playerX += lateralDeltaX * clampedDt;

      // 우측 주행 경계는 졸음쉼터/휴게소 주행 차로까지만 열어 시설물 관통 방지
      const leftLimit = -this.cfg.MAX_PLAYER_X;
      const rightLimit = this._getRestDriveEdge(this.playerS);
      this.playerX = Math.max(leftLimit, Math.min(rightLimit, this.playerX));

      this.playerCar.position.set(this.playerX, 0, 0);
      this.playerCar.rotation.y = -visualSteer * 0.14;
      this.playerCar.rotation.z = -visualSteer * (vm.isMoto ? vm.leanScale : 0.07);
      if (this.frontWheelPivots && this.frontWheelPivots.length) {
        for (let i = 0; i < this.frontWheelPivots.length; i += 1) {
          this.frontWheelPivots[i].rotation.y = -visualSteer * 0.28;
        }
      }
      if (this.playerSpinWheels && this.playerSpinWheels.length && this.speed > 0.2) {
        const spin = -(this.speed * clampedDt) / 0.36;
        for (let i = 0; i < this.playerSpinWheels.length; i += 1) {
          this.playerSpinWheels[i].rotation.x += spin;
        }
      }
      const blinkOn = Math.floor(this.simTime * 4) % 2 === 0;
      if (this.leftBlinkerMat) {
        this.leftBlinkerMat.color.setHex(visualSteer < -0.22 && blinkOn ? 0xfbbf24 : 0x78350f);
      }
      if (this.rightBlinkerMat) {
        this.rightBlinkerMat.color.setHex(visualSteer > 0.22 && blinkOn ? 0xfbbf24 : 0x78350f);
      }

      // 3. 졸음쉼터 / 대형 휴게소 휴식·정비 보너스 체크
      if (isInRestBay && this.speed < 9.5 && !this.restedZonesThisLap.has(activeRestZone.id)) {
        this.restedZonesThisLap.add(activeRestZone.id);
        this.score += activeRestZone.bonus;
        if (activeRestZone.healFull) {
          this.lives = this.maxLives;
        } else {
          this.lives = Math.min(this.maxLives, this.lives + 1);
        }
        if (typeof this.callbacks.onSafeStop === 'function') {
          const msg = activeRestZone.healFull
            ? `⛽ ${activeRestZone.name} 정비·휴식 완료! 생명 전체 회복 +${activeRestZone.bonus}`
            : `☕ ${activeRestZone.name} 휴식 완료! 생명 +1 · +${activeRestZone.bonus}`;
          this.callbacks.onSafeStop(activeRestZone.bonus, msg);
        }
      }

      if (this.invulnerableTimer > 0) {
        this.invulnerableTimer = Math.max(0, this.invulnerableTimer - clampedDt);
        this.playerCar.visible = Math.floor(this.invulnerableTimer * 14) % 2 === 0;
        if (this.invulnerableTimer === 0) this.playerCar.visible = true;
      }

      // 4. 주행 거리·랩 완주 보너스·점수 갱신
      const travelDs = this.speed * clampedDt;
      const prevLap = Math.floor(this.playerS / COURSE_LEN);
      this.playerS += travelDs;
      const newLap = Math.floor(this.playerS / COURSE_LEN);
      if (newLap > prevLap) {
        this.lapCount = newLap + 1;
        this.restedZonesThisLap.clear();
        this.score += 2000;
        if (typeof this.callbacks.onSafeStop === 'function') {
          this.callbacks.onSafeStop(2000, `🏁 4.8km 고속도로 ${prevLap + 1}바퀴 완주! +2,000`);
        }
      }

      this.distance += travelDs;
      this.score += travelDs * (1 + (this.speed / this.cfg.MAX_SPEED) * 1.4);

      // 5. 곡선 룩업 테이블, 리본 메시, 시설물, 트래픽, 코인 갱신
      this._rebuildCurveTable();
      this._updateRibbonMeshes();
      this._updateWorldObjects();
      this._updateSpawners(clampedDt);
      this._updateTraffic(clampedDt);
      this._updateCoins(clampedDt);

      // 6. 동적 카메라 (곡선 앞방향 선회 응시 + 속도 FOV + 충돌 진동)
      const speedRatio = Math.max(0, Math.min(1, this.speed / this.cfg.MAX_SPEED));
      const targetFov = 61 + speedRatio * 13;
      this.camera.fov += (targetFov - this.camera.fov) * 0.08;
      this.camera.updateProjectionMatrix();

      let shakeX = 0;
      let shakeY = 0;
      if (this.shakeTimer > 0) {
        this.shakeTimer = Math.max(0, this.shakeTimer - clampedDt);
        const mag = this.shakeTimer * 0.65;
        shakeX = (Math.random() - 0.5) * mag;
        shakeY = (Math.random() - 0.5) * mag;
      }

      const aheadPt = this._projectPoint(32, this.playerX * 0.45, 1.3);
      this.camera.position.x += (this.playerX * 0.72 - this.camera.position.x) * 0.14 + shakeX;
      this.camera.position.y = vm.camHeightHw + shakeY;
      this.camera.position.z = vm.camDistHw;
      this.camera.lookAt(aheadPt.x, aheadPt.y, aheadPt.z);

      this.renderer.render(this.scene, this.camera);
      this.minimapCounter += 1;
      const mmStep = this.isUltraLight ? 4 : (this.qualityProfile === 'balanced' ? 2 : 1);
      if (this.minimapCounter % mmStep === 0) {
        this._renderHighwayMinimap();
      }
      this._emitHud(input.steerDeg, this.smoothThrottle, this.smoothBrake);
    }

    _updateSpawners(dt) {
      const difficulty = Math.min(1, this.distance / 3500);
      this.trafficSpawnTimer -= dt;
      if (this.trafficSpawnTimer <= 0) {
        this._spawnTrafficWave();
        const span = this.cfg.TRAFFIC_MAX_SPAWN_SEC - this.cfg.TRAFFIC_MIN_SPAWN_SEC;
        this.trafficSpawnTimer =
          this.cfg.TRAFFIC_MIN_SPAWN_SEC + (1 - difficulty * 0.55) * Math.random() * span;
      }

      this.coinSpawnTimer -= dt;
      if (this.coinSpawnTimer <= 0) {
        this._spawnCoin();
        this.coinSpawnTimer = this.cfg.COIN_SPAWN_SEC * (0.85 + Math.random() * 0.5);
      }
    }

    _updateTraffic(dt) {
      for (let i = this.trafficCars.length - 1; i >= 0; i -= 1) {
        const tc = this.trafficCars[i];
        const relSpeed = this.speed - tc.speed;
        tc.ds -= relSpeed * dt;

        if (tc.ds < -24 || tc.ds > 250) {
          this.scene.remove(tc.mesh);
          this.trafficCars.splice(i, 1);
          continue;
        }

        const p = this._projectPoint(tc.ds, tc.laneX, 0);
        tc.mesh.position.set(p.x, p.y, p.z);
        tc.mesh.rotation.y = -p.heading;

        const dx = Math.abs(tc.laneX - this.playerX);
        const dz = Math.abs(tc.ds);
        const playerHalfW = this.vehicleMeta ? this.vehicleMeta.hwHalfWidth : 1.0;

        if (dx < playerHalfW + tc.halfWidth - 0.25 && dz < 2.1 + tc.halfLength - 0.35) {
          if (this.invulnerableTimer <= 0) {
            this._handleCollision(i);
            continue;
          }
        }

        if (
          !tc.nearMissAwarded &&
          tc.ds < -2.8 &&
          dx < this.cfg.NEAR_MISS_DIST_X &&
          this.speed > 30
        ) {
          tc.nearMissAwarded = true;
          this.score += this.cfg.NEAR_MISS_BONUS;
          if (typeof this.callbacks.onNearMiss === 'function') {
            this.callbacks.onNearMiss(this.cfg.NEAR_MISS_BONUS);
          }
        }
      }
    }

    _updateCoins(dt) {
      for (let i = this.coins.length - 1; i >= 0; i -= 1) {
        const coin = this.coins[i];
        coin.ds -= this.speed * dt;
        coin.mesh.rotation.y += 3.5 * dt;

        if (coin.ds < -20 || coin.ds > 250) {
          this.scene.remove(coin.mesh);
          this.coins.splice(i, 1);
          continue;
        }

        const p = this._projectPoint(coin.ds, coin.laneX, 1.05);
        coin.mesh.position.set(p.x, p.y, p.z);

        if (Math.abs(coin.laneX - this.playerX) < 1.6 && Math.abs(coin.ds) < 2.3) {
          this.score += this.cfg.COIN_BONUS;
          this.scene.remove(coin.mesh);
          this.coins.splice(i, 1);
          if (typeof this.callbacks.onCoin === 'function') {
            this.callbacks.onCoin(this.cfg.COIN_BONUS);
          }
        }
      }
    }

    _handleCollision(trafficIndex) {
      const tc = this.trafficCars[trafficIndex];
      this.scene.remove(tc.mesh);
      this.trafficCars.splice(trafficIndex, 1);

      this.lives -= 1;
      this.speed = Math.max(this.cfg.MIN_SPEED, this.speed * 0.6);
      this.currentAccel = 0;
      this.invulnerableTimer = this.cfg.INVULNERABLE_SEC;
      this.shakeTimer = 0.42;

      if (typeof this.callbacks.onCrash === 'function') {
        this.callbacks.onCrash(this.lives);
      }

      if (this.lives <= 0) {
        this.state = 'GAMEOVER';
        const finalScore = Math.floor(this.score);
        if (finalScore > this.bestScore) {
          this.bestScore = finalScore;
          this._saveBestScore(this.bestScore);
        }
        if (typeof this.callbacks.onGameOver === 'function') {
          this.callbacks.onGameOver({
            score: finalScore,
            distance: Math.floor(this.distance),
            bestScore: this.bestScore
          });
        }
      }
    }

    _clearDynamicEntities() {
      this.trafficCars.forEach((tc) => this.scene.remove(tc.mesh));
      this.trafficCars = [];
      this.coins.forEach((c) => this.scene.remove(c.mesh));
      this.coins = [];
    }

    _getHighwayNavInfo() {
      const ws = wrapS(this.playerS);
      const sec = this._getSectionAt(ws);
      const activeRest = this._getRestZoneAt(ws);

      if (activeRest) {
        const inside = this.playerX > 11.2;
        return {
          icon: activeRest.type === 'SERVICE' ? '🏪' : '🅿️',
          text: inside
            ? `${activeRest.name} 진입 중 · 감속/정차 시 휴식 회복`
            : `${activeRest.name} 통과 중 (우측 차로 진입 가능)`,
          badge: `${Math.round((ws / COURSE_LEN) * 100)}% (${this.lapCount}랩)`
        };
      }

      // 전방 420m 이내 다가오는 졸음쉼터/휴게소 안내 우선 표시
      for (let i = 0; i < REST_ZONES.length; i += 1) {
        const rz = REST_ZONES[i];
        let dist = rz.startS - ws;
        if (dist < 0) dist += COURSE_LEN;
        if (dist > 0 && dist <= 420) {
          return {
            icon: rz.type === 'SERVICE' ? '🏪' : '🅿️',
            text: `전방 ${Math.round(dist)}m ${rz.name} → 우측 진입`,
            badge: `${sec.zone}`
          };
        }
      }

      return {
        icon: sec.icon,
        text: `${sec.zone} (${(ws / 1000).toFixed(1)} / ${(COURSE_LEN / 1000).toFixed(1)} km)`,
        badge: `${this.lapCount}바퀴째`
      };
    }

    _renderHighwayMinimap() {
      if (!this.minimapCtx || !this.minimapCanvas) return;
      const ctx = this.minimapCtx;
      const w = this.minimapCanvas.width;
      const h = this.minimapCanvas.height;

      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, w, h);

      // 전방 240m 곡선 도로 레이더 표시
      const scaleX = 1.35;
      const scaleZ = (h - 28) / 240;
      const toMx = (wx) => w * 0.5 + wx * scaleX;
      const toMy = (ds) => h - 18 - ds * scaleZ;

      ctx.fillStyle = '#334155';
      ctx.beginPath();
      for (let i = BACK_SLICES; i < RIBBON_SLICES; i += 2) {
        const pt = this.curveTable[i];
        const ds = -pt.z;
        const lx = toMx(pt.x - 11);
        const ly = toMy(ds);
        if (i === BACK_SLICES) ctx.moveTo(lx, ly);
        else ctx.lineTo(lx, ly);
      }
      for (let i = RIBBON_SLICES - 1; i >= BACK_SLICES; i -= 2) {
        const pt = this.curveTable[i];
        const ds = -pt.z;
        ctx.lineTo(toMx(pt.x + pt.rightEdge), toMy(ds));
      }
      ctx.closePath();
      ctx.fill();

      // 쉼터/휴게소 확장 구역 강조 표시
      for (let i = BACK_SLICES; i < RIBBON_SLICES; i += 2) {
        const pt = this.curveTable[i];
        if (pt.rightEdge > 12.5) {
          ctx.fillStyle = 'rgba(34, 197, 94, 0.45)';
          ctx.fillRect(toMx(pt.x + 11), toMy(-pt.z) - 2, (pt.rightEdge - 11) * scaleX, 4);
        }
      }

      // 주변 트래픽 차량 점
      ctx.fillStyle = '#f87171';
      this.trafficCars.forEach((tc) => {
        if (tc.ds < 0 || tc.ds > 235) return;
        const p = this._projectPoint(tc.ds, tc.laneX, 0);
        ctx.beginPath();
        ctx.arc(toMx(p.x), toMy(tc.ds), 2.5, 0, Math.PI * 2);
        ctx.fill();
      });

      // 플레이어 차량 화살표
      const px = toMx(this.playerX);
      const py = toMy(0);
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(px, py - 7);
      ctx.lineTo(px + 4.5, py + 4);
      ctx.lineTo(px - 4.5, py + 4);
      ctx.closePath();
      ctx.fill();
    }

    _emitHud(steerDeg, throttle, brake) {
      if (typeof this.callbacks.onHudUpdate !== 'function') return;
      const speedRatio = Math.max(0, Math.min(1, this.speed / this.cfg.MAX_SPEED));

      this.callbacks.onHudUpdate({
        score: Math.floor(this.score),
        distance: Math.floor(this.distance),
        lives: this.lives,
        bestScore: Math.max(this.bestScore, Math.floor(this.score)),
        speedKmh: Math.round(this.speed * this.cfg.SPEED_TO_KMH),
        speedRatio,
        steerDeg,
        throttle,
        brake,
        lkaMode: this.lkaMode,
        highwayNav: this._getHighwayNavInfo()
      });
    }

    _handleResize() {
      if (!this.renderer || !this.camera) return;
      const w = this.container.clientWidth || global.innerWidth;
      const h = this.container.clientHeight || global.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    }

    _loadBestScore() {
      try {
        return Number(global.localStorage.getItem(this.cfg.STORAGE_BEST_KEY)) || 0;
      } catch (err) {
        return 0;
      }
    }

    _saveBestScore(score) {
      try {
        global.localStorage.setItem(this.cfg.STORAGE_BEST_KEY, String(score));
      } catch (err) {
        // 무시
      }
    }

    dispose() {
      global.removeEventListener('resize', this._onResize);
      (this.ownedTextures || []).forEach((tex) => tex.dispose());
      if (this.roadTexture) {
        this.roadTexture.dispose();
      }
      if (this.scene) {
        this.scene.clear();
      }
      if (this.renderer) {
        this.renderer.dispose();
      }
    }
  }

  global.DrivingGame = DrivingGame;
})(window);
