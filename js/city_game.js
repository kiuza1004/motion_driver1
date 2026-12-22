(function (global) {
  'use strict';

  const BUILDING_PALETTE = [
    0xdbeafe, 0xfef3c7, 0xe2e8f0, 0xfce7f3, 0xdcfce7, 0xe0e7ff, 0xfde68a, 0xcbd5e1
  ];
  const AI_CAR_COLORS = [0xef4444, 0xf59e0b, 0x10b981, 0x6366f1, 0xec4899, 0x475569];
  const DISTRICT_NAMES = [
    '강남대로', '테헤란로', '한강공원길', '시청광장',
    '종로사거리', '여의대로', '광화문길', '성수카페길',
    '잠실타워로', '명동중앙길', '판교테크노', '송도센트럴',
    '홍대어울길', '반포대로', '이태원로', '북촌한옥길'
  ];
  const SHOP_SIGN_COLORS = [0x0ea5e9, 0xf59e0b, 0xec4899, 0x10b981, 0x8b5cf6, 0xef4444];

  // 4방향 단위 벡터 및 yaw 정의 (Three.js: yaw=0은 -Z 북쪽, +yaw는 좌회전, -yaw는 우회전)
  const DIRECTIONS = [
    { name: 'N', dx: 0, dz: -1, yaw: 0, axis: 'NS' },
    { name: 'E', dx: 1, dz: 0, yaw: -Math.PI / 2, axis: 'EW' },
    { name: 'S', dx: 0, dz: 1, yaw: Math.PI, axis: 'NS' },
    { name: 'W', dx: -1, dz: 0, yaw: Math.PI / 2, axis: 'EW' }
  ];

  function normalizeAngle(rad) {
    let a = rad;
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function posMod(n, m) {
    return ((n % m) + m) % m;
  }

  function tileHash(kx, kz) {
    let h = (Math.imul(kx | 0, 374761393) ^ Math.imul(kz | 0, 668265263)) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
    return (h ^ (h >>> 16)) >>> 0;
  }

  /**
   * 3D 일반 도심 사거리 정밀 주행 엔진 (무한 순환 격자 + 넓은 30m 4차선 대로 + 구역별 경관/표지판 변주)
   * - 인도(연석/보도블록), 횡단보도, 4방향 신호등, 보행자, 신호 준수 AI 차량
   * - 0 km/h 완전 정차, 앞바퀴 조향(Bicycle) 물리, 좌회전/우회전 네비게이션 및 무한 미니맵
   */
  class CityDrivingGame {
    constructor(containerEl, minimapCanvasEl, callbacks) {
      this.container = containerEl;
      this.minimapCanvas = minimapCanvasEl;
      this.minimapCtx = minimapCanvasEl ? minimapCanvasEl.getContext('2d') : null;
      this.callbacks = callbacks || {};
      this.cfg = global.GAME_CONFIG.CITY;

      this.scene = null;
      this.camera = null;
      this.renderer = null;

      this.gridCoords = [];
      this.gridPeriod = this.cfg.GRID_COUNT * this.cfg.BLOCK_SIZE;
      this.gridOffsetIdx = Math.floor(this.cfg.GRID_COUNT / 2) - 1;
      this.originShiftKx = 0;
      this.originShiftKz = 0;
      this.intersections = [];
      this.interSlotGrid = [];
      this.blockGroups = [];
      this.blockSlots = [];
      this.nsRoadMeshes = [];
      this.ewRoadMeshes = [];
      this.baseGround = null;
      this.centerInst = null;
      this.dashInst = null;
      this.stripeInst = null;
      this.stopInst = null;
      this.lastWrapKey = null;
      this.pedestrians = [];
      this.aiCars = [];
      this.shared = {};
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
      this.navBeacon = null;

      // 카메라 스무딩용 상태
      this.camLookTarget = null;

      // 런타임 상태
      this.state = 'MENU';
      this.simTime = 0;
      this.carX = 0;
      this.carZ = 0;
      this.carYaw = 0;
      this.speed = 0;
      this.currentAccel = 0;
      this.smoothThrottle = 0;
      this.smoothBrake = 0;
      this.smoothReverse = 0;
      this.currentWheelAngle = 0;
      this.score = 0;
      this.distance = 0;
      this.lives = this.cfg.INITIAL_LIVES;
      this.bestScore = this._loadBestScore();

      this.invulnerableTimer = 0;
      this.curbCooldown = 0;
      this.signalCooldown = 0;
      this.shakeTimer = 0;

      // 사거리 미션/신호 판정 상태
      this.navMission = null;
      this.stoppedIntersections = new Set();
      this.violatedIntersections = new Set();
      this.enteredSignalMap = new Map();

      // ADAS 주행 보조 (차선 이탈 방지 & 동일 차선 회전 보조)
      this.lkaEnabled = true;
      this.lkaMode = 'idle'; // 'off' | 'idle' | 'lka' | 'turn'
      this.entryLaneContext = null;
      this.turnAssist = null;
      this.turnOverrideHoldTimer = 0;

      this._initGridCoords();
      this._initThree();
      this._buildCityWorld();
      this._buildPlayerCar();
      this._buildNavBeacon();
      this._spawnAiCars();
      this._resetPlayerPose();
      this._prewarmGpuAssets();

      this._onResize = this._handleResize.bind(this);
      global.addEventListener('resize', this._onResize);
    }

    _prewarmGpuAssets() {
      if (!this.renderer) return;
      if (typeof this.renderer.initTexture === 'function') {
        this.scene.traverse((obj) => {
          if (obj.material) {
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            mats.forEach((m) => { if (m && m.map) this.renderer.initTexture(m.map); });
          }
        });
      }
      if (typeof this.renderer.compile === 'function') {
        const saved = [];
        this.scene.traverse((obj) => {
          saved.push([obj, obj.visible]);
          obj.visible = true;
        });
        this.renderer.compile(this.scene, this.camera);
        for (let i = 0; i < saved.length; i += 1) {
          saved[i][0].visible = saved[i][1];
        }
      }
    }

    _initGridCoords() {
      const n = this.cfg.GRID_COUNT;
      const spacing = this.cfg.BLOCK_SIZE;
      this.gridPeriod = n * spacing;
      this.gridOffsetIdx = Math.floor(n / 2) - 1;
      this.originShiftKx = 0;
      this.originShiftKz = 0;
      this.gridCoords = [];
      for (let i = 0; i < n; i += 1) {
        this.gridCoords.push((i - this.gridOffsetIdx) * spacing);
      }
      this.minCoord = this.gridCoords[0];
      this.maxCoord = this.gridCoords[n - 1];
      this.worldBound = Infinity;
    }

    _initThree() {
      if (typeof global.THREE === 'undefined') {
        throw new Error('Three.js 라이브러리를 불러오지 못했습니다.');
      }
      const THREE = global.THREE;

      this.scene = new THREE.Scene();
      // 밝은 주간 도심 하늘색 (품질 프로파일별 안개·원거리 최적화)
      this.scene.background = new THREE.Color(0x93c5fd);
      const fogNear = this.isUltraLight ? 60 : (this.isLightweight ? 85 : 115);
      const fogFar = this.isUltraLight ? 155 : (this.isLightweight ? 205 : 265);
      const camFar = this.isUltraLight ? 170 : (this.isLightweight ? 225 : 285);
      this.scene.fog = new THREE.Fog(0xbfdbfe, fogNear, fogFar);

      const width = this.container.clientWidth || global.innerWidth;
      const height = this.container.clientHeight || global.innerHeight;
      this.camera = new THREE.PerspectiveCamera(66, width / height, 0.1, camFar);
      this.camLookTarget = new THREE.Vector3(0, 1.4, -10);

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
        this.renderer.toneMappingExposure = 1.12;
      } else {
        this.renderer.toneMapping = THREE.NoToneMapping;
      }
      this.container.innerHTML = '';
      this.container.appendChild(this.renderer.domElement);

      const hemiLight = new THREE.HemisphereLight(0xf8fafc, 0x64748b, 1.08);
      this.scene.add(hemiLight);

      const sunLight = new THREE.DirectionalLight(0xfffbeb, 1.02);
      sunLight.position.set(60, 110, 50);
      this.scene.add(sunLight);

      if (!this.isLightweight) {
        const fillLight = new THREE.DirectionalLight(0xbfdbfe, 0.42);
        fillLight.position.set(-55, 65, -45);
        this.scene.add(fillLight);
      }

      // 공유 지오메트리 및 재질
      this.shared.wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.3, 12);
      this.shared.wheelGeo.rotateZ(Math.PI / 2);
      this.shared.wheelMat = new THREE.MeshLambertMaterial({ color: 0x111827 });
      this.shared.glassMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
      this.shared.headlightMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
      this.shared.taillightMat = new THREE.MeshBasicMaterial({ color: 0xdc2626 });

      // 한국형 4구 신호등 공유 재질 (적 / 황 / 좌회전 화살표 ⬅ / 녹 직진)
      this.shared.lampOffMat = new THREE.MeshBasicMaterial({ color: 0x1f2937 });
      this.shared.lampRedMat = new THREE.MeshBasicMaterial({ color: 0xff2a3c });
      this.shared.lampYellowMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
      this.shared.lampGreenMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
      this.shared.lampLeftOnMat = new THREE.MeshBasicMaterial({
        map: this._createLeftArrowTexture(true)
      });
      this.shared.lampLeftOffMat = new THREE.MeshBasicMaterial({
        map: this._createLeftArrowTexture(false)
      });

      // 256개 신호등이 공유할 지오메트리/재질 (생성 비용 및 메모리 99% 절감)
      this.shared.tlPoleMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
      this.shared.tlHousingMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
      this.shared.tlPoleGeo = new THREE.CylinderGeometry(0.14, 0.18, 5.8, 8);
      this.shared.tlArmGeo = new THREE.BoxGeometry(8.2, 0.22, 0.22);
      this.shared.tlHousingGeo = new THREE.BoxGeometry(4.2, 1.12, 0.48);
      this.shared.tlLampGeo = new THREE.CircleGeometry(0.35, 16);
      this.shared.buildingWindowTex = this._createBuildingWindowTexture();

      // 도로 안내 표지판 및 상가 컬러 간판 공유 풀 (구역별 경관 변주용)
      this.shared.signPostGeo = new THREE.CylinderGeometry(0.08, 0.1, 7.6, 6);
      this.shared.signBoardGeo = new THREE.PlaneGeometry(5.2, 1.85);
      this.shared.roadSignMats = DISTRICT_NAMES.map((name) =>
        new THREE.MeshBasicMaterial({
          map: this._createRoadSignTexture(name),
          side: THREE.DoubleSide
        })
      );
      this.shared.shopSignGeo = new THREE.BoxGeometry(6.8, 1.35, 0.45);
      this.shared.shopSignMats = SHOP_SIGN_COLORS.map((col) =>
        new THREE.MeshBasicMaterial({ color: col })
      );

      // 보행자 128명 공용 지오메트리·재질 풀 (개별 힙/VRAM 사용량 약 85% 절감)
      this.shared.pedGeos = {
        thigh: new THREE.CylinderGeometry(0.088, 0.072, 0.42, 8),
        calf: new THREE.CylinderGeometry(0.068, 0.054, 0.38, 8),
        shoe: new THREE.BoxGeometry(0.125, 0.085, 0.24),
        pelvis: new THREE.CylinderGeometry(0.175, 0.165, 0.14, 10),
        torso: new THREE.CylinderGeometry(0.21, 0.165, 0.50, 10),
        backpack: new THREE.BoxGeometry(0.28, 0.36, 0.15),
        upperArm: new THREE.CylinderGeometry(0.058, 0.05, 0.28, 8),
        foreArm: new THREE.CylinderGeometry(0.048, 0.04, 0.24, 8),
        hand: new THREE.SphereGeometry(0.048, 8, 6),
        neck: new THREE.CylinderGeometry(0.058, 0.064, 0.10, 8),
        head: new THREE.SphereGeometry(0.135, 12, 10),
        hairCap: new THREE.SphereGeometry(0.142, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62)
      };
      const pedMatType = this.isLightweight ? THREE.MeshLambertMaterial : THREE.MeshStandardMaterial;
      const makePedMat = (col, rough) => (
        this.isLightweight
          ? new pedMatType({ color: col })
          : new pedMatType({ color: col, roughness: rough, metalness: 0.04 })
      );
      this.shared.pedMats = {
        jackets: [0x1e3a8a, 0x9f1239, 0xb45309, 0x065f46, 0x334155, 0x4338ca, 0xd6d3d1].map((c) => makePedMat(c, 0.82)),
        pants: [0x1e293b, 0x334155, 0x1d4ed8, 0x44403c, 0x0f172a].map((c) => makePedMat(c, 0.88)),
        skins: [0xf6d0b1, 0xf1c27d, 0xe8b896].map((c) => makePedMat(c, 0.72)),
        hairs: [0x18181b, 0x292524, 0x451a03].map((c) => makePedMat(c, 0.9)),
        shoe: makePedMat(0x111827, 0.75),
        bag: makePedMat(0x3f3f46, 0.8)
      };
      this.sidewalkMatCache = {};
    }

    _createRoadSignTexture(label) {
      const THREE = global.THREE;
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 96;
      const ctx = canvas.getContext('2d');

      ctx.fillStyle = '#047857';
      ctx.fillRect(0, 0, 256, 96);
      ctx.strokeStyle = '#ecfdf5';
      ctx.lineWidth = 4;
      ctx.strokeRect(5, 5, 246, 86);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 34px "Malgun Gothic", "Noto Sans KR", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 128, 48);

      const tex = new THREE.CanvasTexture(canvas);
      tex.encoding = THREE.sRGBEncoding;
      return tex;
    }

    _createBuildingWindowTexture() {
      const THREE = global.THREE;
      const canvas = document.createElement('canvas');
      canvas.width = 128;
      canvas.height = 256;
      const ctx = canvas.getContext('2d');

      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(0, 0, 128, 256);

      // 도심 건물 유리창 그리드 패턴
      for (let y = 12; y < 248; y += 22) {
        for (let x = 10; x < 118; x += 22) {
          ctx.fillStyle = (x + y) % 44 === 0 ? '#38bdf8' : '#1e3a5f';
          ctx.fillRect(x, y, 14, 14);
        }
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.encoding = THREE.sRGBEncoding;
      return tex;
    }

    _createLeftArrowTexture(isOn) {
      const THREE = global.THREE;
      const canvas = document.createElement('canvas');
      canvas.width = 128;
      canvas.height = 128;
      const ctx = canvas.getContext('2d');

      ctx.fillStyle = isOn ? '#052e16' : '#111827';
      ctx.fillRect(0, 0, 128, 128);

      // 원형 램프 배경
      ctx.beginPath();
      ctx.arc(64, 64, 58, 0, Math.PI * 2);
      ctx.fillStyle = isOn ? '#064e3b' : '#1f2937';
      ctx.fill();

      // 선명한 좌회전 화살표(←)
      ctx.fillStyle = isOn ? '#22ff66' : '#334155';
      ctx.beginPath();
      ctx.moveTo(22, 64);  // 화살촉 끝 (왼쪽)
      ctx.lineTo(62, 28);
      ctx.lineTo(62, 48);
      ctx.lineTo(106, 48);
      ctx.lineTo(106, 80);
      ctx.lineTo(62, 80);
      ctx.lineTo(62, 100);
      ctx.closePath();
      ctx.fill();

      const tex = new THREE.CanvasTexture(canvas);
      tex.encoding = THREE.sRGBEncoding;
      return tex;
    }

    _buildCityWorld() {
      const THREE = global.THREE;
      const roadW = this.cfg.ROAD_WIDTH;
      const halfRoad = roadW / 2;
      const nGrid = this.cfg.GRID_COUNT;
      const spacing = this.cfg.BLOCK_SIZE;
      // 아스팔트 텍스처가 정확히 8m 주기로 반복되도록 도로 스트립 길이를 8의 배수로 설정
      this.roadStripLen = Math.ceil((this.gridPeriod + spacing * 2) / 8) * 8;
      const texReps = Math.round(this.roadStripLen / 8);

      // 1. 플레이어를 따라 이동하는 무한 기본 지면
      this.baseGround = new THREE.Mesh(
        new THREE.PlaneGeometry(this.gridPeriod + 420, this.gridPeriod + 420),
        new THREE.MeshLambertMaterial({ color: 0x86efac })
      );
      this.baseGround.rotation.x = -Math.PI / 2;
      this.baseGround.position.y = -0.06;
      this.scene.add(this.baseGround);

      // 2. 아스팔트 도로 스트립 풀 (남북 8줄 + 동서 8줄만 순환 재배치)
      const assets = global.AssetManager;
      const nsAsphaltTex = assets ? assets.getTiledTexture('asphalt', 4, texReps) : null;
      const ewAsphaltTex = assets ? assets.getTiledTexture('asphalt', texReps, 4) : null;
      const makeRoadMat = (tex) => {
        if (!tex) return new THREE.MeshLambertMaterial({ color: 0x334155 });
        return this.isLightweight
          ? new THREE.MeshLambertMaterial({ map: tex })
          : new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, metalness: 0.05 });
      };
      const nsAsphaltMat = makeRoadMat(nsAsphaltTex);
      const ewAsphaltMat = makeRoadMat(ewAsphaltTex);
      const nsRoadGeo = new THREE.PlaneGeometry(roadW, this.roadStripLen);
      const ewRoadGeo = new THREE.PlaneGeometry(this.roadStripLen, roadW);
      const yellowLineMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
      const whiteLineMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });

      this.nsRoadMeshes = [];
      this.ewRoadMeshes = [];
      for (let i = 0; i < nGrid; i += 1) {
        const kx = i - this.gridOffsetIdx;
        const nsRoad = new THREE.Mesh(nsRoadGeo, nsAsphaltMat);
        nsRoad.rotation.x = -Math.PI / 2;
        nsRoad.position.set(kx * spacing, 0.0, 0);
        this.scene.add(nsRoad);
        this.nsRoadMeshes.push(nsRoad);

        const ewRoad = new THREE.Mesh(ewRoadGeo, ewAsphaltMat);
        ewRoad.rotation.x = -Math.PI / 2;
        ewRoad.position.set(0, 0.005, kx * spacing);
        this.scene.add(ewRoad);
        this.ewRoadMeshes.push(ewRoad);
      }

      // 3. 차선·횡단보도·정지선 공용 정적 메쉬 2개만 생성 (블록 이동 시 재빌드·GPU 재업로드 0ms!)
      this.shared.yellowLineMat = yellowLineMat;
      this.shared.whiteLineMat = whiteLineMat;
      const segLen = spacing - roadW - 14;
      const midOff = spacing * 0.5;

      const yellowQuads = [];
      [-0.17, 0.17].forEach((off) => {
        yellowQuads.push({ x: off, z: midOff, y: 0.02, sx: 0.24, sz: segLen });
        yellowQuads.push({ x: midOff, z: off, y: 0.02, sx: segLen, sz: 0.24 });
      });
      this.shared.tileYellowGeo = this._buildMergedQuadsGeo(yellowQuads);

      const whiteQuads = [];
      for (let d = -segLen / 2 + 3; d <= segLen / 2 - 3; d += 7) {
        [-this.cfg.LANE_WIDTH, this.cfg.LANE_WIDTH].forEach((laneOff) => {
          whiteQuads.push({ x: laneOff, z: midOff + d, y: 0.02, sx: 0.2, sz: 3.8 });
          whiteQuads.push({ x: midOff + d, z: laneOff, y: 0.02, sx: 3.8, sz: 0.2 });
        });
      }
      for (let s = -halfRoad + 1.4; s <= halfRoad - 1.4; s += 1.8) {
        [-halfRoad - 2.2, halfRoad + 2.2].forEach((zPos) => {
          whiteQuads.push({ x: s, z: zPos, y: 0.025, sx: 0.85, sz: 3.4 });
        });
        [-halfRoad - 2.2, halfRoad + 2.2].forEach((xPos) => {
          whiteQuads.push({ x: xPos, z: s, y: 0.025, sx: 3.4, sz: 0.85 });
        });
      }
      const stopOffset = halfRoad + 4.8;
      whiteQuads.push({ x: halfRoad / 2, z: stopOffset, y: 0.028, sx: halfRoad - 1.2, sz: 0.55 });
      whiteQuads.push({ x: -halfRoad / 2, z: -stopOffset, y: 0.028, sx: halfRoad - 1.2, sz: 0.55 });
      whiteQuads.push({ x: -stopOffset, z: halfRoad / 2, y: 0.028, sx: 0.55, sz: halfRoad - 1.2 });
      whiteQuads.push({ x: stopOffset, z: -halfRoad / 2, y: 0.028, sx: 0.55, sz: halfRoad - 1.2 });
      this.shared.tileWhiteGeo = this._buildMergedQuadsGeo(whiteQuads);

      // 4. 사거리 슬롯(64개), 한국형 도로명 표지판, 보행자 풀 생성
      this._buildIntersections(halfRoad);

      // 5. 도심 블록 슬롯(64개), 공원/광장/빌딩/상가 간판 변형 풀 생성
      this._buildBlocksAndSidewalks(halfRoad);

      // 초기 타일 스트리밍 배치
      this._syncWorldStreaming(true);
    }

    _buildMergedQuadsGeo(quads) {
      const THREE = global.THREE;
      const positions = new Float32Array(quads.length * 12);
      const normals = new Float32Array(quads.length * 12);
      const indices = [];

      for (let i = 0; i < quads.length; i += 1) {
        const q = quads[i];
        const hw = q.sx * 0.5;
        const hd = q.sz * 0.5;
        const pOff = i * 12;
        const vOff = i * 4;

        positions[pOff] = q.x - hw; positions[pOff + 1] = q.y; positions[pOff + 2] = q.z - hd;
        positions[pOff + 3] = q.x - hw; positions[pOff + 4] = q.y; positions[pOff + 5] = q.z + hd;
        positions[pOff + 6] = q.x + hw; positions[pOff + 7] = q.y; positions[pOff + 8] = q.z + hd;
        positions[pOff + 9] = q.x + hw; positions[pOff + 10] = q.y; positions[pOff + 11] = q.z - hd;

        for (let k = 0; k < 4; k += 1) {
          normals[pOff + k * 3] = 0;
          normals[pOff + k * 3 + 1] = 1;
          normals[pOff + k * 3 + 2] = 0;
        }
        indices.push(vOff, vOff + 1, vOff + 2, vOff, vOff + 2, vOff + 3);
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      geo.setIndex(indices);
      return geo;
    }

    _buildIntersections(halfRoad) {
      const THREE = global.THREE;
      const nGrid = this.cfg.GRID_COUNT;
      const spacing = this.cfg.BLOCK_SIZE;
      this.intersections = [];
      this.interSlotGrid = Array.from({ length: nGrid }, () => new Array(nGrid));

      const splitHalf =
        this.cfg.STRAIGHT_SEC + this.cfg.YELLOW_SEC + this.cfg.LEFT_SEC + this.cfg.YELLOW_SEC + this.cfg.ALL_RED_SEC;
      const simulHalf = this.cfg.SIMUL_SEC + this.cfg.YELLOW_SEC + this.cfg.ALL_RED_SEC;

      for (let sx = 0; sx < nGrid; sx += 1) {
        for (let sz = 0; sz < nGrid; sz += 1) {
          const kx = sx - this.gridOffsetIdx;
          const kz = sz - this.gridOffsetIdx;
          const cx = kx * spacing;
          const cz = kz * spacing;

          // 4방향 한국형 4구 신호등 + 도로명 안내 표지판 + 정적 차선/횡단보도 그룹
          const lightContainer = new THREE.Group();
          lightContainer.position.set(cx, 0, cz);
          this.scene.add(lightContainer);

          const markingsGroup = new THREE.Group();
          markingsGroup.position.set(cx, 0, cz);
          markingsGroup.add(
            new THREE.Mesh(this.shared.tileYellowGeo, this.shared.yellowLineMat),
            new THREE.Mesh(this.shared.tileWhiteGeo, this.shared.whiteLineMat)
          );
          this.scene.add(markingsGroup);

          const lights = { NS: [], EW: [] };

          lights.NS.push(this._createTrafficLight(halfRoad + 1.4, -halfRoad - 1.5, 0, lightContainer));
          lights.NS.push(this._createTrafficLight(-halfRoad - 1.4, halfRoad + 1.5, Math.PI, lightContainer));
          lights.EW.push(this._createTrafficLight(halfRoad + 1.5, halfRoad + 1.4, -Math.PI / 2, lightContainer));
          lights.EW.push(this._createTrafficLight(-halfRoad - 1.5, -halfRoad - 1.4, Math.PI / 2, lightContainer));

          // 한국형 녹색 도로명 현수식 안내 표지판 (남북 / 동서 진입 차량 모두 시야 방해 없이 확인)
          const signPost = new THREE.Mesh(this.shared.signPostGeo, this.shared.tlPoleMat);
          signPost.position.set(halfRoad + 1.8, 3.8, -halfRoad - 3.6);
          lightContainer.add(signPost);

          const signNsBoard = new THREE.Mesh(this.shared.signBoardGeo, this.shared.roadSignMats[0]);
          signNsBoard.position.set(halfRoad - 2.4, 7.35, -halfRoad - 3.6);
          lightContainer.add(signNsBoard);

          const signEwBoard = new THREE.Mesh(this.shared.signBoardGeo, this.shared.roadSignMats[0]);
          signEwBoard.position.set(-halfRoad - 3.6, 7.35, halfRoad - 2.4);
          signEwBoard.rotation.y = Math.PI / 2;
          lightContainer.add(signEwBoard);

          // 보행자 2명 (남북 횡단보도 1명, 동서 횡단보도 1명)
          const pedA = this._createPedestrian(cx, cz - halfRoad - 2.2, 'EW_WALK', sx * nGrid + sz);
          const pedB = this._createPedestrian(cx + halfRoad + 2.2, cz, 'NS_WALK', sx * nGrid + sz + 17);
          this.pedestrians.push(pedA, pedB);

          const h = tileHash(kx, kz);
          const signalPattern = h % 3 !== 0 ? 'SIMUL' : 'SPLIT';
          const cycleLen = (signalPattern === 'SPLIT' ? splitHalf : simulHalf) * 2;
          const signIdx = h % this.shared.roadSignMats.length;
          signNsBoard.material = this.shared.roadSignMats[signIdx];
          signEwBoard.material = this.shared.roadSignMats[signIdx];

          const intersection = {
            id: `${sx}_${sz}`,
            sx,
            sz,
            kx,
            kz,
            ix: kx,
            iz: kz,
            x: cx,
            z: cz,
            signalPattern,
            phaseOffset: ((Math.abs(kx * 7 + kz * 11)) % cycleLen),
            nsSignal: 'RED',
            ewSignal: 'RED',
            appliedNsSignal: null,
            appliedEwSignal: null,
            streetName: DISTRICT_NAMES[signIdx],
            lightContainer,
            markingsGroup,
            signNsBoard,
            signEwBoard,
            lights,
            pedA,
            pedB
          };
          this.intersections.push(intersection);
          this.interSlotGrid[sx][sz] = intersection;
        }
      }
    }

    _createTrafficLight(x, z, rotY, parentGroup) {
      const THREE = global.THREE;
      const group = new THREE.Group();
      const assets = global.AssetManager;

      const customPost = !this.isMobile && assets ? assets.cloneModel('traffic_light') : null;
      if (customPost) {
        group.add(customPost);
      } else {
        const pole = new THREE.Mesh(this.shared.tlPoleGeo, this.shared.tlPoleMat);
        pole.position.y = 2.9;
        group.add(pole);
      }

      // 한국형 4구 신호등 헤드 ([적] [황] [⬅ 좌회전] [녹 직진])
      const arm = new THREE.Mesh(this.shared.tlArmGeo, this.shared.tlPoleMat);
      arm.position.set(-4.0, 5.85, 0);
      group.add(arm);

      const housing = new THREE.Mesh(this.shared.tlHousingGeo, this.shared.tlHousingMat);
      housing.position.set(-5.7, 5.85, 0);
      group.add(housing);

      const redLamp = new THREE.Mesh(this.shared.tlLampGeo, this.shared.lampOffMat);
      redLamp.position.set(-7.14, 5.85, 0.26);
      group.add(redLamp);

      const yellowLamp = new THREE.Mesh(this.shared.tlLampGeo, this.shared.lampOffMat);
      yellowLamp.position.set(-6.18, 5.85, 0.26);
      group.add(yellowLamp);

      const leftLamp = new THREE.Mesh(this.shared.tlLampGeo, this.shared.lampLeftOffMat);
      leftLamp.position.set(-5.22, 5.85, 0.26);
      group.add(leftLamp);

      const greenLamp = new THREE.Mesh(this.shared.tlLampGeo, this.shared.lampOffMat);
      greenLamp.position.set(-4.26, 5.85, 0.26);
      group.add(greenLamp);

      group.position.set(x, 0, z);
      group.rotation.y = rotY;
      (parentGroup || this.scene).add(group);

      return { redLamp, yellowLamp, leftLamp, greenLamp };
    }

    _createPedestrian(baseX, baseZ, walkType, seedIdx) {
      const THREE = global.THREE;
      const root = new THREE.Group();
      const bodyPivot = new THREE.Group();
      root.add(bodyPivot);

      const g = this.shared.pedGeos;
      const m = this.shared.pedMats;
      const seed = seedIdx || 0;
      const jacketMat = m.jackets[seed % m.jackets.length];
      const pantsMat = m.pants[(seed * 3) % m.pants.length];
      const skinMat = m.skins[(seed * 5) % m.skins.length];
      const hairMat = m.hairs[(seed * 7) % m.hairs.length];

      // 1. 좌/우 다리 (고관절 피벗 기준 보행 스윙)
      const createLeg = (sideX) => {
        const hip = new THREE.Group();
        hip.position.set(sideX, 0.84, 0);

        const thigh = new THREE.Mesh(g.thigh, pantsMat);
        thigh.position.y = -0.21;
        hip.add(thigh);

        const calf = new THREE.Mesh(g.calf, pantsMat);
        calf.position.y = -0.60;
        hip.add(calf);

        const shoe = new THREE.Mesh(g.shoe, m.shoe);
        shoe.position.set(0, -0.80, 0.045);
        hip.add(shoe);

        return hip;
      };

      const leftLeg = createLeg(-0.11);
      const rightLeg = createLeg(0.11);
      bodyPivot.add(leftLeg, rightLeg);

      // 2. 골반 + 상체 재킷
      const pelvis = new THREE.Mesh(g.pelvis, pantsMat);
      pelvis.scale.set(1.15, 1, 0.75);
      pelvis.position.y = 0.88;
      bodyPivot.add(pelvis);

      const torso = new THREE.Mesh(g.torso, jacketMat);
      torso.scale.set(1.12, 1, 0.68);
      torso.position.y = 1.18;
      bodyPivot.add(torso);

      if (seed % 2 === 0) {
        const backpack = new THREE.Mesh(g.backpack, m.bag);
        backpack.position.set(0, 1.19, -0.17);
        bodyPivot.add(backpack);
      }

      // 3. 좌/우 팔
      const createArm = (sideX) => {
        const shoulder = new THREE.Group();
        shoulder.position.set(sideX, 1.38, 0);

        const upperArm = new THREE.Mesh(g.upperArm, jacketMat);
        upperArm.position.y = -0.14;
        shoulder.add(upperArm);

        const foreArm = new THREE.Mesh(g.foreArm, jacketMat);
        foreArm.position.y = -0.39;
        shoulder.add(foreArm);

        const hand = new THREE.Mesh(g.hand, skinMat);
        hand.position.y = -0.53;
        shoulder.add(hand);

        return shoulder;
      };

      const leftArm = createArm(-0.27);
      const rightArm = createArm(0.27);
      bodyPivot.add(leftArm, rightArm);

      // 4. 목 + 구형 머리 + 헤어캡
      const neck = new THREE.Mesh(g.neck, skinMat);
      neck.position.y = 1.47;
      bodyPivot.add(neck);

      const head = new THREE.Mesh(g.head, skinMat);
      head.scale.set(0.92, 1.06, 0.98);
      head.position.y = 1.62;
      bodyPivot.add(head);

      const hairCap = new THREE.Mesh(g.hairCap, hairMat);
      hairCap.scale.set(0.94, 1.05, 1.0);
      hairCap.position.set(0, 1.63, -0.015);
      bodyPivot.add(hairCap);

      const heightScale = 0.94 + ((seed % 7) / 6) * 0.12;
      root.scale.setScalar(heightScale);
      root.position.set(baseX, this.cfg.CURB_HEIGHT, baseZ);
      this.scene.add(root);

      return {
        mesh: root,
        bodyPivot,
        leftLeg,
        rightLeg,
        leftArm,
        rightArm,
        baseX,
        baseZ,
        walkType,
        progress: -1,
        dir: 1,
        walkCycle: Math.random() * Math.PI * 2,
        speed: 0.38 + ((seed % 5) * 0.025)
      };
    }

    _buildBlocksAndSidewalks(halfRoad) {
      const THREE = global.THREE;
      const assets = global.AssetManager;
      const nGrid = this.cfg.GRID_COUNT;
      const spacing = this.cfg.BLOCK_SIZE;
      const roadW = halfRoad * 2;
      const blockW = spacing - roadW; // 78m
      const halfBlock = blockW / 2;
      const curbH = this.cfg.CURB_HEIGHT;
      const swW = this.cfg.SIDEWALK_WIDTH;
      const innerW = blockW - swW * 2; // 66m

      const curbEdgeMat = new THREE.MeshLambertMaterial({ color: 0x94a3b8 });
      const trunkMat = new THREE.MeshLambertMaterial({ color: 0x78350f });
      const foliageMat = new THREE.MeshLambertMaterial({ color: 0x15803d });
      const lawnMat = new THREE.MeshLambertMaterial({ color: 0x4ade80 });
      const plazaMat = new THREE.MeshLambertMaterial({ color: 0xe2e8f0 });
      const boulevardMat = new THREE.MeshLambertMaterial({ color: 0xdbeafe });

      // 64개 블록이 공유하는 지오메트리 (중복 메쉬 버퍼 제거)
      const sidewalkGeo = new THREE.BoxGeometry(blockW, curbH, blockW);
      const curbGeo = new THREE.BoxGeometry(blockW + 0.08, curbH * 0.45, blockW + 0.08);
      const lawnGeo = new THREE.BoxGeometry(innerW - 2, 0.08, innerW - 2);
      const plazaGeo = new THREE.CylinderGeometry(8.5, 8.8, 0.14, 16);
      const boulevardGeo = new THREE.BoxGeometry(innerW - 1, 0.07, innerW - 1);
      const trunkGeo = new THREE.CylinderGeometry(0.22, 0.28, 2.2, 6);
      const foliageGeo = new THREE.DodecahedronGeometry(1.55, 0);
      const lampPoleGeo = new THREE.CylinderGeometry(0.11, 0.15, 5.6, 6);
      const lampHeadGeo = new THREE.BoxGeometry(1.15, 0.22, 0.42);
      const lampHeadMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
      const defaultBldGeo = new THREE.BoxGeometry(1, 1, 1);
      const fallbackBldMats = BUILDING_PALETTE.map((col) =>
        new THREE.MeshLambertMaterial({ color: col, map: this.shared.buildingWindowTex })
      );

      const rep = Math.max(4, Math.round(blockW / 5));
      const swTex = assets ? assets.getTiledTexture('sidewalk', rep, rep) : null;
      const sidewalkMat = swTex
        ? (this.isLightweight
            ? new THREE.MeshLambertMaterial({ map: swTex })
            : new THREE.MeshStandardMaterial({ map: swTex, roughness: 0.9, metalness: 0.04 }))
        : new THREE.MeshLambertMaterial({ color: 0xcbd5e1 });
      this.sidewalkMatCache.shared = sidewalkMat;

      this.shared.blockGeos = [sidewalkGeo, curbGeo, lawnGeo, plazaGeo, boulevardGeo, trunkGeo, foliageGeo, lampPoleGeo, lampHeadGeo, defaultBldGeo];
      this.shared.blockMats = [curbEdgeMat, trunkMat, foliageMat, lawnMat, plazaMat, boulevardMat, lampHeadMat, ...fallbackBldMats];

      const buildingKeys = ['building_01', 'building_02', 'building_03', 'building_04', 'building_05'];
      const treeKeys = ['tree_01', 'tree_02'];
      const hasCustomBuildings = assets && assets.hasModel('building_01');
      const hasCustomTrees = assets && assets.hasModel('tree_01');
      const hasCustomLamp = assets && assets.hasModel('street_lamp');

      this.blockGroups = [];
      this.blockSlots = [];

      const inset = 3.5;
      const bldSlotsPerBlock = this.qualityProfile === 'high' ? 2 : 1;

      for (let bx = 0; bx < nGrid; bx += 1) {
        for (let bz = 0; bz < nGrid; bz += 1) {
          const kx = bx - this.gridOffsetIdx;
          const kz = bz - this.gridOffsetIdx;
          const worldCx = (kx + 0.5) * spacing;
          const worldCz = (kz + 0.5) * spacing;

          // 로컬 좌표 (0, 0, 0) 기준으로 블록 조립 후 blockGroup.position만 이동
          const blockGroup = new THREE.Group();
          blockGroup.position.set(worldCx, 0, worldCz);
          this.scene.add(blockGroup);

          const sidewalk = new THREE.Mesh(sidewalkGeo, sidewalkMat);
          sidewalk.position.set(0, curbH / 2, 0);
          blockGroup.add(sidewalk);

          const curbTrim = new THREE.Mesh(curbGeo, curbEdgeMat);
          curbTrim.position.set(0, curbH * 0.23, 0);
          blockGroup.add(curbTrim);

          // 가로수 (high 모드만 4그루, fast/balanced는 2그루 경량/커스텀 배치로 프레임 극대화)
          const cornerTrees = [];
          const treeOffsets = this.isLightweight
            ? [
                [-halfBlock + inset, -16],
                [halfBlock - inset, 16]
              ]
            : [
                [-halfBlock + inset, -16],
                [halfBlock - inset, 16],
                [-16, -halfBlock + inset],
                [16, halfBlock - inset]
              ];

          treeOffsets.forEach(([tx, tz], tIdx) => {
            const tKey = treeKeys[(bx + bz + tIdx) % treeKeys.length];
            const customTree = hasCustomTrees ? assets.cloneModel(tKey) : null;
            let treeObj;
            if (customTree) {
              treeObj = customTree;
            } else {
              treeObj = new THREE.Group();
              const trunk = new THREE.Mesh(trunkGeo, trunkMat);
              trunk.position.y = 1.1;
              treeObj.add(trunk);
              const foliage = new THREE.Mesh(foliageGeo, foliageMat);
              foliage.position.y = 3.0;
              treeObj.add(foliage);
            }
            treeObj.position.set(tx, curbH, tz);
            blockGroup.add(treeObj);
            cornerTrees.push(treeObj);
          });

          // 가로등 (경량·밸런스 모드는 초경량 기둥+등기구 공유 메쉬로 수백만 폴리곤 절감)
          const lampSpecs = this.isLightweight
            ? [
                { x: -halfBlock + 1.8, z: 16, rotY: -Math.PI / 2 },
                { x: halfBlock - 1.8, z: -16, rotY: Math.PI / 2 }
              ]
            : [
                { x: -halfBlock + 1.8, z: 16, rotY: -Math.PI / 2 },
                { x: halfBlock - 1.8, z: -16, rotY: Math.PI / 2 },
                { x: 16, z: -halfBlock + 1.8, rotY: Math.PI },
                { x: -16, z: halfBlock - 1.8, rotY: 0 }
              ];
          lampSpecs.forEach((ls) => {
            const customLamp = hasCustomLamp ? assets.cloneModel('street_lamp') : null;
            if (customLamp) {
              customLamp.position.set(ls.x, curbH, ls.z);
              customLamp.rotation.y = ls.rotY;
              blockGroup.add(customLamp);
            } else {
              const lampGrp = new THREE.Group();
              const pole = new THREE.Mesh(lampPoleGeo, this.shared.tlPoleMat);
              pole.position.y = 2.8;
              lampGrp.add(pole);
              const head = new THREE.Mesh(lampHeadGeo, lampHeadMat);
              head.position.set(0, 5.6, 0.45);
              lampGrp.add(head);
              lampGrp.position.set(ls.x, curbH, ls.z);
              lampGrp.rotation.y = ls.rotY;
              blockGroup.add(lampGrp);
            }
          });

          // 변주 레이어 1: 도심 공원 + 중앙 분수광장
          const parkGroup = new THREE.Group();
          const lawn = new THREE.Mesh(lawnGeo, lawnMat);
          lawn.position.set(0, curbH + 0.04, 0);
          parkGroup.add(lawn);
          const plaza = new THREE.Mesh(plazaGeo, plazaMat);
          plaza.position.set(0, curbH + 0.09, 0);
          parkGroup.add(plaza);
          const parkPts = this.isUltraLight
            ? [[-18, -18], [18, 18]]
            : [[-18, -18], [18, -18], [-18, 18], [18, 18]];
          parkPts.forEach(([ptx, ptz], pIdx) => {
            let pt = hasCustomTrees ? assets.cloneModel(treeKeys[(bx + pIdx) % treeKeys.length]) : null;
            if (!pt) {
              pt = new THREE.Group();
              const trunk = new THREE.Mesh(trunkGeo, trunkMat);
              trunk.position.y = 1.1;
              pt.add(trunk);
              const foliage = new THREE.Mesh(foliageGeo, foliageMat);
              foliage.position.y = 3.0;
              pt.add(foliage);
            }
            pt.position.set(ptx, curbH + 0.08, ptz);
            parkGroup.add(pt);
          });
          blockGroup.add(parkGroup);

          // 변주 레이어 2: 넓은 대리석/스톤 보행 광장 데크 (건물이 뒤로 물러난 개방형 구역용)
          const plazaDeck = new THREE.Mesh(boulevardGeo, boulevardMat);
          plazaDeck.position.set(0, curbH + 0.035, 0);
          blockGroup.add(plazaDeck);

          // 변주 레이어 3: 근거리(GLB)/원거리(경량 박스) LOD 빌딩 & 상가 네온 간판 슬롯
          const buildings = [];
          for (let slotIdx = 0; slotIdx < bldSlotsPerBlock; slotIdx += 1) {
            const bWrap = new THREE.Group();
            const keyIdx = (bx * 3 + bz * 5 + slotIdx * 2) % buildingKeys.length;
            const customBld = hasCustomBuildings ? assets.cloneModel(buildingKeys[keyIdx]) : null;
            const seed = (bx * 17 + bz * 31 + slotIdx * 7) % 13;
            const bH = 14 + (seed % 5) * 4.5;
            const fallbackBld = new THREE.Mesh(
              defaultBldGeo,
              fallbackBldMats[(bx + bz + slotIdx) % fallbackBldMats.length]
            );
            fallbackBld.scale.set(22, bH, 22);
            fallbackBld.position.y = bH / 2;

            let lodNear = null;
            let lodFar = null;
            if (customBld) {
              lodNear = customBld;
              lodFar = fallbackBld;
              lodFar.visible = false;
              bWrap.add(lodNear, lodFar);
            } else {
              bWrap.add(fallbackBld);
            }

            // 인도 전면 상가/오피스 컬러 간판 배너
            const signMesh = new THREE.Mesh(
              this.shared.shopSignGeo,
              this.shared.shopSignMats[(bx + bz + slotIdx) % this.shared.shopSignMats.length]
            );
            signMesh.position.set(0, 3.6, 11.2);
            bWrap.add(signMesh);

            blockGroup.add(bWrap);
            buildings.push({ wrap: bWrap, signMesh, lodNear, lodFar });
          }

          const blk = {
            bx,
            bz,
            kx,
            kz,
            cx: worldCx,
            cz: worldCz,
            group: blockGroup,
            cornerTrees,
            parkGroup,
            plazaDeck,
            buildings
          };
          this._applyBlockTheme(blk, kx + this.originShiftKx, kz + this.originShiftKz);
          this.blockSlots.push(blk);
          this.blockGroups.push(blk);
        }
      }
    }

    _applyBlockTheme(blk, trueKx, trueKz) {
      const h = tileHash(trueKx, trueKz);
      const swW = this.cfg.SIDEWALK_WIDTH;
      const spacing = this.cfg.BLOCK_SIZE;
      const halfInner = (spacing - this.cfg.ROAD_WIDTH - swW * 2) * 0.5;

      // 가로수 크기/방향 미세 변주 (부호 없는 시프트 >>> 로 음수 인덱스 방지)
      for (let i = 0; i < blk.cornerTrees.length; i += 1) {
        const tree = blk.cornerTrees[i];
        const ts = 0.88 + (((h >>> (i * 2)) & 7) / 7) * 0.34;
        tree.scale.setScalar(ts);
        tree.rotation.y = (((h >>> i) + i) % 4) * (Math.PI / 2);
      }

      const modeRoll = h % 10;
      const [b0, b1] = blk.buildings;

      if (modeRoll === 1 || modeRoll === 6) {
        // 테마 1 (20%): 탁 트인 도심 공원 + 중앙 분수광장
        blk.parkGroup.visible = true;
        blk.plazaDeck.visible = false;
        if (b0) b0.wrap.visible = false;
        if (b1) b1.wrap.visible = false;
        return;
      }

      blk.parkGroup.visible = false;

      if (modeRoll === 2 || modeRoll === 7) {
        // 테마 2 (20%): 오픈 스톤 광장 + 뒤편 랜드마크 타워 (도로변 시야 크게 개방)
        blk.plazaDeck.visible = true;
        if (b0) {
          b0.wrap.visible = true;
          const offX = ((h & 1) ? 1 : -1) * halfInner * 0.34;
          const offZ = ((h & 2) ? 1 : -1) * halfInner * 0.34;
          b0.wrap.position.set(offX, this.cfg.CURB_HEIGHT, offZ);
          b0.wrap.rotation.y = (h % 4) * (Math.PI / 2);
          const xzScale = 1.05 + ((h % 3) * 0.08);
          const yScale = 1.25 + ((h % 4) * 0.08);
          b0.wrap.scale.set(xzScale, yScale, xzScale);
          b0.signMesh.visible = true;
          b0.signMesh.material = this.shared.shopSignMats[posMod(h, this.shared.shopSignMats.length)];
        }
        if (b1) b1.wrap.visible = false;
        return;
      }

      if (b1 && (modeRoll === 0 || modeRoll === 4 || modeRoll === 8)) {
        // 테마 3 (30%, PC): 비대칭 상업지구 트윈 빌딩 + 서로 다른 네온 상가 간판
        blk.plazaDeck.visible = false;
        const axisHorizontal = (h & 4) !== 0;
        const shift = halfInner * 0.44;
        [b0, b1].forEach((bEntry, idx) => {
          const sign = idx === 0 ? -1 : 1;
          bEntry.wrap.visible = true;
          bEntry.wrap.position.set(
            axisHorizontal ? sign * shift : ((h % 5) - 2) * 1.8,
            this.cfg.CURB_HEIGHT,
            axisHorizontal ? ((h % 3) - 1) * 2.0 : sign * shift
          );
          bEntry.wrap.rotation.y = ((h + idx * 3) % 4) * (Math.PI / 2);
          const sXZ = 0.84 + (((h >>> (idx * 3)) & 3) * 0.06);
          const sY = 0.82 + (((h >>> (idx * 2 + 1)) & 7) * 0.08);
          bEntry.wrap.scale.set(sXZ, sY, sXZ);
          bEntry.signMesh.visible = true;
          bEntry.signMesh.material = this.shared.shopSignMats[posMod(h + idx * 2, this.shared.shopSignMats.length)];
        });
        return;
      }

      // 테마 4 (30%): 중저층/오피스 단독 빌딩 + 여유로운 보행자 광장 데크
      blk.plazaDeck.visible = (h % 2 === 0);
      if (b0) {
        b0.wrap.visible = true;
        b0.wrap.position.set(((h % 5) - 2) * 3.2, this.cfg.CURB_HEIGHT, (((h >>> 2) % 5) - 2) * 3.2);
        b0.wrap.rotation.y = (h % 4) * (Math.PI / 2);
        const xzS = 0.92 + ((h % 4) * 0.08);
        const yS = 0.86 + (((h >>> 3) % 5) * 0.11);
        b0.wrap.scale.set(xzS, yS, xzS);
        b0.signMesh.visible = true;
        b0.signMesh.material = this.shared.shopSignMats[posMod(h >>> 1, this.shared.shopSignMats.length)];
      }
      if (b1) b1.wrap.visible = false;
    }

    _syncWorldStreaming(forceRebuildMarkings) {
      const nGrid = this.cfg.GRID_COUNT;
      const spacing = this.cfg.BLOCK_SIZE;
      const period = this.gridPeriod;
      const halfRoad = this.cfg.ROAD_WIDTH / 2;

      // 1. 장거리 주행 시 Float32 좌표 정밀도 유지를 위해 주기(864m)마다 무결절 원점 재정렬
      if (Math.abs(this.carX) >= period || Math.abs(this.carZ) >= period) {
        const recenterKx = Math.trunc(this.carX / period) * nGrid;
        const recenterKz = Math.trunc(this.carZ / period) * nGrid;
        const dx = -(recenterKx * spacing);
        const dz = -(recenterKz * spacing);

        this.carX += dx;
        this.carZ += dz;
        this.originShiftKx += recenterKx;
        this.originShiftKz += recenterKz;

        if (this.camera) {
          this.camera.position.x += dx;
          this.camera.position.z += dz;
        }
        if (this.camLookTarget) {
          this.camLookTarget.x += dx;
          this.camLookTarget.z += dz;
        }
        if (this.playerCar) {
          this.playerCar.position.x += dx;
          this.playerCar.position.z += dz;
        }
        if (this.navBeacon) {
          this.navBeacon.position.x += dx;
          this.navBeacon.position.z += dz;
        }
        if (this.navMission) {
          this.navMission.nextIx -= recenterKx;
          this.navMission.nextIz -= recenterKz;
        }
        for (let i = 0; i < this.aiCars.length; i += 1) {
          this.aiCars[i].x += dx;
          this.aiCars[i].z += dz;
          this.aiCars[i].mesh.position.x += dx;
          this.aiCars[i].mesh.position.z += dz;
        }
        for (let i = 0; i < this.intersections.length; i += 1) {
          const inter = this.intersections[i];
          inter.kx -= recenterKx;
          inter.kz -= recenterKz;
          inter.ix = inter.kx;
          inter.iz = inter.kz;
          inter.x += dx;
          inter.z += dz;
          if (inter.lightContainer) {
            inter.lightContainer.position.set(inter.x, 0, inter.z);
          }
          if (inter.markingsGroup) {
            inter.markingsGroup.position.set(inter.x, 0, inter.z);
          }
          inter.pedA.baseX += dx;
          inter.pedA.baseZ += dz;
          inter.pedA.mesh.position.x += dx;
          inter.pedA.mesh.position.z += dz;
          inter.pedB.baseX += dx;
          inter.pedB.baseZ += dz;
          inter.pedB.mesh.position.x += dx;
          inter.pedB.mesh.position.z += dz;
        }
        for (let i = 0; i < this.blockSlots.length; i += 1) {
          const blk = this.blockSlots[i];
          blk.kx -= recenterKx;
          blk.kz -= recenterKz;
          blk.cx += dx;
          blk.cz += dz;
          blk.group.position.set(blk.cx, 0, blk.cz);
        }
        if (this.turnAssist) {
          this.turnAssist.startX += dx;
          this.turnAssist.startZ += dz;
          this.turnAssist.endX += dx;
          this.turnAssist.endZ += dz;
          this.turnAssist.centerX += dx;
          this.turnAssist.centerZ += dz;
        }
        forceRebuildMarkings = true;
      }

      // 2. 지면 & 도로 스트립 위치 추적 (아스팔트 텍스처가 미끄러지지 않도록 64m 배수로 스냅)
      if (this.baseGround) {
        this.baseGround.position.set(this.carX, -0.06, this.carZ);
      }
      const carKxFloat = this.carX / spacing;
      const carKzFloat = this.carZ / spacing;
      const snapX = Math.round(this.carX / 64) * 64;
      const snapZ = Math.round(this.carZ / 64) * 64;

      for (let i = 0; i < nGrid; i += 1) {
        const kx = i + Math.round((carKxFloat - i) / nGrid) * nGrid;
        if (this.nsRoadMeshes[i]) {
          this.nsRoadMeshes[i].position.set(kx * spacing, 0.0, snapZ);
        }
        const kz = i + Math.round((carKzFloat - i) / nGrid) * nGrid;
        if (this.ewRoadMeshes[i]) {
          this.ewRoadMeshes[i].position.set(snapX, 0.005, kz * spacing);
        }
      }

      // 3. 안개/시야 너머 사거리 & 블록을 플레이어 전방으로 순환 이동 (격자 경계 넘을 때만 실행)
      const wrapKey = `${Math.round(carKxFloat)}_${Math.round(carKzFloat)}_${this.originShiftKx}_${this.originShiftKz}`;
      if (!forceRebuildMarkings && wrapKey === this.lastWrapKey) {
        return;
      }
      this.lastWrapKey = wrapKey;

      const splitHalf =
        this.cfg.STRAIGHT_SEC + this.cfg.YELLOW_SEC + this.cfg.LEFT_SEC + this.cfg.YELLOW_SEC + this.cfg.ALL_RED_SEC;
      const simulHalf = this.cfg.SIMUL_SEC + this.cfg.YELLOW_SEC + this.cfg.ALL_RED_SEC;
      for (let i = 0; i < this.intersections.length; i += 1) {
        const inter = this.intersections[i];
        const targetKx = inter.sx + Math.round((carKxFloat - inter.sx) / nGrid) * nGrid;
        const targetKz = inter.sz + Math.round((carKzFloat - inter.sz) / nGrid) * nGrid;
        if (inter.kx === targetKx && inter.kz === targetKz) continue;

        inter.kx = targetKx;
        inter.kz = targetKz;
        inter.ix = targetKx;
        inter.iz = targetKz;
        inter.x = targetKx * spacing;
        inter.z = targetKz * spacing;
        if (inter.lightContainer) {
          inter.lightContainer.position.set(inter.x, 0, inter.z);
        }
        if (inter.markingsGroup) {
          inter.markingsGroup.position.set(inter.x, 0, inter.z);
        }

        // 순환해 새로 나타난 교차로는 신호 정차/위반 이력을 초기화하고 구역명·신호 패턴 갱신
        this.stoppedIntersections.delete(inter.id);
        this.violatedIntersections.delete(inter.id);
        this.enteredSignalMap.delete(inter.id);

        const trueKx = targetKx + this.originShiftKx;
        const trueKz = targetKz + this.originShiftKz;
        const h = tileHash(trueKx, trueKz);
        inter.signalPattern = h % 3 !== 0 ? 'SIMUL' : 'SPLIT';
        const cycleLen = (inter.signalPattern === 'SPLIT' ? splitHalf : simulHalf) * 2;
        inter.phaseOffset = Math.abs(trueKx * 7 + trueKz * 11) % cycleLen;
        inter.appliedNsSignal = null;
        inter.appliedEwSignal = null;

        const signIdx = h % this.shared.roadSignMats.length;
        inter.streetName = DISTRICT_NAMES[signIdx];
        if (inter.signNsBoard) inter.signNsBoard.material = this.shared.roadSignMats[signIdx];
        if (inter.signEwBoard) inter.signEwBoard.material = this.shared.roadSignMats[signIdx];

        inter.pedA.baseX = inter.x;
        inter.pedA.baseZ = inter.z - halfRoad - 2.2;
        inter.pedA.progress = -1;
        inter.pedA.dir = 1;
        inter.pedB.baseX = inter.x + halfRoad + 2.2;
        inter.pedB.baseZ = inter.z;
        inter.pedB.progress = -1;
        inter.pedB.dir = 1;
      }

      for (let i = 0; i < this.blockSlots.length; i += 1) {
        const blk = this.blockSlots[i];
        const targetKx = blk.bx + Math.round((carKxFloat - 0.5 - blk.bx) / nGrid) * nGrid;
        const targetKz = blk.bz + Math.round((carKzFloat - 0.5 - blk.bz) / nGrid) * nGrid;
        if (blk.kx === targetKx && blk.kz === targetKz) continue;

        blk.kx = targetKx;
        blk.kz = targetKz;
        blk.cx = (targetKx + 0.5) * spacing;
        blk.cz = (targetKz + 0.5) * spacing;
        blk.group.position.set(blk.cx, 0, blk.cz);
        this._applyBlockTheme(blk, targetKx + this.originShiftKx, targetKz + this.originShiftKz);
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
        leanScale: 0.08,
        camDistCity: 9.8,
        camHeightCity: 4.9,
        halfWidthCity: 1.15,
        aiHitDist: 2.65
      };
    }

    setVehicle(vehicleId) {
      this.vehicleId = vehicleId || 'luxury_gt';
      this.vehicleMeta = this._resolveVehicleMeta(this.vehicleId);
      this._buildPlayerCar();
      if (this.playerCar) {
        this.playerCar.position.set(this.carX, 0, this.carZ);
        this.playerCar.rotation.set(0, this.carYaw, 0);
      }
      if (this.scene && this.camera && this.renderer) {
        this._updateCamera(0.05);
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
        this.scene.add(this.playerCar);
        return;
      }

      const assets = global.AssetManager;
      const car = new THREE.Group();

      this.brakeLightMat = new THREE.MeshBasicMaterial({ color: 0x7f1d1d });
      this.leftBlinkerMat = new THREE.MeshBasicMaterial({ color: 0x78350f });
      this.rightBlinkerMat = new THREE.MeshBasicMaterial({ color: 0x78350f });
      this.frontWheelPivots = [];
      this.playerSpinWheels = [];

      const customCar = assets ? assets.cloneModel('player_car') : null;
      if (customCar) {
        car.add(customCar);

        // 후면 브레이크등 및 좌/우 방향지시등 시각 인디케이터 유지
        [-0.58, 0.58].forEach((x) => {
          const tl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.08), this.brakeLightMat);
          tl.position.set(x, 0.68, 2.12);
          car.add(tl);
        });
        const leftBlink = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.09), this.leftBlinkerMat);
        leftBlink.position.set(-0.84, 0.68, 2.12);
        car.add(leftBlink);

        const rightBlink = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.09), this.rightBlinkerMat);
        rightBlink.position.set(0.84, 0.68, 2.12);
        car.add(rightBlink);
      } else {
        const bodyMat = new THREE.MeshLambertMaterial({ color: 0x0284c7 });
        const roofMat = new THREE.MeshLambertMaterial({ color: 0x0369a1 });

        const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.62, 4.1), bodyMat);
        chassis.position.y = 0.58;
        car.add(chassis);

        const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.56, 2.0), roofMat);
        cabin.position.set(0, 1.12, 0.15);
        car.add(cabin);

        const glass = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.42, 2.08), this.shared.glassMat);
        glass.position.set(0, 1.12, 0.15);
        car.add(glass);

        [-0.64, 0.64].forEach((x) => {
          const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.08), this.shared.headlightMat);
          hl.position.set(x, 0.62, -2.06);
          car.add(hl);

          const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.08), this.brakeLightMat);
          tl.position.set(x, 0.65, 2.06);
          car.add(tl);
        });

        const leftBlink = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.16, 0.1), this.leftBlinkerMat);
        leftBlink.position.set(-0.88, 0.65, 2.06);
        car.add(leftBlink);

        const rightBlink = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.16, 0.1), this.rightBlinkerMat);
        rightBlink.position.set(0.88, 0.65, 2.06);
        car.add(rightBlink);

        [-0.98, 0.98].forEach((x) => {
          const pivot = new THREE.Group();
          pivot.position.set(x, 0.38, -1.28);
          const w = new THREE.Mesh(this.shared.wheelGeo, this.shared.wheelMat);
          pivot.add(w);
          car.add(pivot);
          this.frontWheelPivots.push(pivot);
        });

        [-0.98, 0.98].forEach((x) => {
          const w = new THREE.Mesh(this.shared.wheelGeo, this.shared.wheelMat);
          w.position.set(x, 0.38, 1.28);
          car.add(w);
        });
      }

      this.scene.add(car);
      this.playerCar = car;
    }

    _buildNavBeacon() {
      const THREE = global.THREE;
      const group = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({ color: 0x06b6d4, transparent: true, opacity: 0.85 });

      const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.25, 2.6), mat);
      shaft.position.z = 0.4;
      group.add(shaft);

      const tip = new THREE.Mesh(new THREE.ConeGeometry(1.2, 2.2, 4), mat);
      tip.rotation.x = -Math.PI / 2;
      tip.rotation.y = Math.PI / 4;
      tip.position.z = -1.6;
      group.add(tip);

      group.position.set(0, 6.2, 0);
      this.scene.add(group);
      this.navBeacon = group;
    }

    _spawnAiCars() {
      const THREE = global.THREE;
      this.aiCars.forEach((ai) => this.scene.remove(ai.mesh));
      this.aiCars = [];

      const laneOffset = this.cfg.LANE_WIDTH * 1.46; // 넓은 우측 2차선 중앙
      const spacing = this.cfg.BLOCK_SIZE;
      const aiCount = this.isUltraLight ? 8 : (this.qualityProfile === 'balanced' ? 10 : 14);
      const spawnConfigs = [];
      for (let idx = 0; idx < aiCount; idx += 1) {
        const kx = ((idx * 3) % 6) - 2;
        const kz = ((idx * 2) % 6) - 2;
        spawnConfigs.push({
          kx,
          kz,
          dirIdx: idx % 4
        });
      }

      const assets = global.AssetManager;
      const aiKeys = ['ai_car_01', 'ai_car_02', 'ai_car_03'];

      spawnConfigs.forEach((sc, idx) => {
        const dir = DIRECTIONS[sc.dirIdx];
        const car = new THREE.Group();
        const customAi = assets ? assets.cloneModel(aiKeys[idx % aiKeys.length]) : null;

        const color = AI_CAR_COLORS[idx % AI_CAR_COLORS.length];
        const lowPoly = new THREE.Group();
        const body = new THREE.Mesh(
          new THREE.BoxGeometry(1.85, 0.65, 3.9),
          new THREE.MeshLambertMaterial({ color })
        );
        body.position.y = 0.6;
        lowPoly.add(body);
        const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 1.9), this.shared.glassMat);
        cabin.position.y = 1.15;
        lowPoly.add(cabin);
        [
          [-0.94, 0.38, -1.2],
          [0.94, 0.38, -1.2],
          [-0.94, 0.38, 1.2],
          [0.94, 0.38, 1.2]
        ].forEach((p) => {
          const w = new THREE.Mesh(this.shared.wheelGeo, this.shared.wheelMat);
          w.position.set(p[0], p[1], p[2]);
          lowPoly.add(w);
        });

        let lodNear = null;
        let lodFar = null;
        if (customAi) {
          lodNear = customAi;
          lodFar = lowPoly;
          lodFar.visible = false;
          car.add(lodNear, lodFar);
        } else {
          car.add(lowPoly);
        }

        // 우측 통행 차선 오프셋 계산: rightVec = (-dz, dx)
        const rx = -dir.dz;
        const rz = dir.dx;
        let startX = sc.kx * spacing + rx * laneOffset + dir.dx * 26;
        let startZ = sc.kz * spacing + rz * laneOffset + dir.dz * 26;
        if (Math.hypot(startX - this.carX, startZ - this.carZ) < 42) {
          startX += spacing * 2;
        }

        car.position.set(startX, 0, startZ);
        car.rotation.y = dir.yaw;
        this.scene.add(car);

        this.aiCars.push({
          mesh: car,
          lodNear,
          lodFar,
          dirIdx: sc.dirIdx,
          speed: 7.5 + (idx % 3) * 1.4,
          targetSpeed: 7.5 + (idx % 3) * 1.4,
          x: startX,
          z: startZ,
          lastCrossKey: null
        });
      });
    }

    _resetPlayerPose() {
      this.originShiftKx = 0;
      this.originShiftKz = 0;
      this.lastWrapKey = null;
      this.carX = this.cfg.LANE_WIDTH * 0.52;
      this.carZ = this.cfg.BLOCK_SIZE - 32;
      this.carYaw = 0; // 북쪽(-Z)
      this.speed = 0;
      this.currentAccel = 0;
      this.smoothThrottle = 0;
      this.smoothBrake = 0;
      this.smoothReverse = 0;
      this.currentWheelAngle = 0;
      this.lkaMode = this.lkaEnabled ? 'idle' : 'off';
      this.entryLaneContext = null;
      this.turnAssist = null;
      this.turnOverrideHoldTimer = 0;

      this.playerCar.visible = true;
      this.playerCar.position.set(this.carX, 0, this.carZ);
      this.playerCar.rotation.set(0, this.carYaw, 0);

      this.camera.position.set(this.carX, 4.9, this.carZ + 9.8);
      this.camLookTarget.set(this.carX, 1.5, this.carZ - 18);
      this.camera.lookAt(this.camLookTarget);

      this._syncWorldStreaming(true);
      for (let i = 0; i < this.pedestrians.length; i += 1) {
        this.pedestrians[i].progress = -1;
        this.pedestrians[i].dir = 1;
      }
      this._assignNextMission(0, 0, 0);
    }

    _findIntersectionByGrid(kx, kz) {
      const n = this.cfg.GRID_COUNT;
      const sx = posMod(kx, n);
      const sz = posMod(kz, n);
      const inter = this.interSlotGrid && this.interSlotGrid[sx] ? this.interSlotGrid[sx][sz] : null;
      if (inter && inter.kx === kx && inter.kz === kz) return inter;
      return this.intersections.find((it) => it.kx === kx && it.kz === kz) || inter;
    }

    _assignNextMission(targetKx, targetKz, approachDirIdx) {
      const targetInter = this._findIntersectionByGrid(targetKx, targetKz);
      if (!targetInter) return;

      // 무한 순환 도심에서는 모든 사거리에서 좌회전/우회전/직진이 모두 가능
      const candidates = [
        { type: 'LEFT', label: '좌회전', icon: '⬅️', exitDirIdx: (approachDirIdx + 3) % 4 },
        { type: 'RIGHT', label: '우회전', icon: '➡️', exitDirIdx: (approachDirIdx + 1) % 4 },
        { type: 'STRAIGHT', label: '직진', icon: '⬆️', exitDirIdx: approachDirIdx }
      ];

      // 주행 흐름과 회전 연습의 균형을 맞춘 미션 배정
      const turnCandidates = candidates.filter((c) => c.type !== 'STRAIGHT');
      const pool = Math.random() < 0.62 ? turnCandidates : candidates;
      const chosen = pool[Math.floor(Math.random() * pool.length)] || candidates[0];

      if (!chosen) return;
      const exitDir = DIRECTIONS[chosen.exitDirIdx];

      this.navMission = {
        intersection: targetInter,
        approachDirIdx,
        exitDirIdx: chosen.exitDirIdx,
        type: chosen.type,
        label: chosen.label,
        icon: chosen.icon,
        nextIx: targetInter.kx + exitDir.dx,
        nextIz: targetInter.kz + exitDir.dz,
        enteredBox: false
      };

      // 3D 안내 화살표 배치 (사거리 상공에서 회전 방향 지시)
      if (this.navBeacon) {
        this.navBeacon.position.set(targetInter.x, 6.4, targetInter.z);
        this.navBeacon.rotation.y = exitDir.yaw;
      }
    }

    startNewRun() {
      this.score = 0;
      this.distance = 0;
      this.lives = this.cfg.INITIAL_LIVES;
      this.invulnerableTimer = 0;
      this.curbCooldown = 0;
      this.signalCooldown = 0;
      this.shakeTimer = 0;
      this.stoppedIntersections.clear();
      this.violatedIntersections.clear();
      this.enteredSignalMap.clear();

      this._resetPlayerPose();
      this._spawnAiCars();
      this.state = 'PLAYING';
      this._emitHud(0, 0, 0);
    }

    setPaused(paused) {
      if (this.state !== 'PLAYING' && this.state !== 'PAUSED') return;
      this.state = paused ? 'PAUSED' : 'PLAYING';
    }

    setLkaEnabled(enabled) {
      this.lkaEnabled = Boolean(enabled);
      if (!this.lkaEnabled) {
        this.turnAssist = null;
        this.entryLaneContext = null;
        this.turnOverrideHoldTimer = 0;
        this.lkaMode = 'off';
      } else if (this.lkaMode === 'off') {
        this.lkaMode = 'idle';
      }
    }

    returnToMenu() {
      this.state = 'MENU';
      this._resetPlayerPose();
    }

    /**
     * 매 프레임 업데이트 (60fps)
     * @param {number} dt 경과 시간(초)
     * @param {{steer: number, steerDeg: number, throttle: number, brake: number, reverse?: boolean, autoAccel?: boolean}} input
     */
    update(dt, input) {
      const clampedDt = Math.min(dt, 0.05);
      this.simTime += clampedDt;

      this._syncWorldStreaming(false);
      this._updateDistanceCulling();
      this._updateTrafficLights();
      this._updatePedestrians(clampedDt);
      this._updateAiCars(clampedDt);

      if (this.navBeacon) {
        this.navBeacon.position.y = 6.4 + Math.sin(this.simTime * 3.5) * 0.45;
      }

      if (this.state !== 'PLAYING') {
        this.renderer.render(this.scene, this.camera);
        this._renderMinimap();
        return;
      }

      // 1. 비대칭 제어: 부드러운 출발/가속 유지 + 브레이크 시 양(+)의 관성 즉시 차단 & 신속 정차
      const rawThrottle = Math.max(0, Math.min(1, input.throttle || 0));
      const rawBrake = Math.max(0, Math.min(1, input.brake || 0));
      const rawReverse = input.reverse ? 1 : 0;

      const accelRampUp = this.cfg.PEDAL_RAMP_UP || 1.35;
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
        this.smoothReverse = 0;
        if (this.currentAccel > 0) this.currentAccel = 0;
      } else {
        this.smoothThrottle = stepPedal(this.smoothThrottle, rawThrottle, accelRampUp);
        this.smoothReverse = stepPedal(this.smoothReverse, rawReverse, accelRampUp);
      }
      this.smoothBrake = stepPedal(this.smoothBrake, rawBrake, brakeRampUp);

      const isBraking = this.smoothBrake > 0.05;
      const isReversing = this.smoothReverse > 0.05 && !isBraking;
      const isThrottling = this.smoothThrottle > 0.05 && !isBraking;

      const vm = this.vehicleMeta || { accelMult: 1, maxSpeedMult: 1, steerMult: 1, leanScale: 0.08 };
      const vehicleMaxSpeed = this.cfg.MAX_SPEED * vm.maxSpeedMult;
      const vehicleAutoSpeed = this.cfg.AUTO_CRUISE_SPEED * Math.min(1.06, vm.maxSpeedMult);

      let targetAccel = 0;
      if (isBraking) {
        const absSpd = Math.abs(this.speed);
        const stopEase = 0.84 + 0.16 * Math.min(1, absSpd / 1.0);
        if (absSpd > 0.04) {
          targetAccel = -Math.sign(this.speed) * this.cfg.BRAKE_RATE * this.smoothBrake * stopEase;
        } else {
          this.speed = 0;
          this.currentAccel = 0;
        }
      } else if (isReversing) {
        if (this.speed > this.cfg.REVERSE_MAX_SPEED) {
          const revEase = 0.5 + 0.5 * Math.min(1, Math.abs(this.speed) / 2.0);
          targetAccel = -this.cfg.ACCEL_RATE * 0.72 * this.smoothReverse * revEase;
        }
      } else if (isThrottling) {
        const targetMax = input.autoAccel ? vehicleAutoSpeed : vehicleMaxSpeed;
        if (this.speed < targetMax) {
          // 계기판 30 km/h 까지는 경쾌하게 출발하고, 30 km/h 이후에는 기존 부드러운 가속 곡선 유지
          const speedKmh = Math.max(0, this.speed) * 3.6;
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
          const launchEase = 0.78 + 0.22 * Math.min(1, Math.max(0, this.speed) / 1.5);
          const topEase = Math.min(1, Math.max(0.12, (targetMax - this.speed) / 3.5));
          targetAccel = effectiveAccelRate * this.smoothThrottle * launchEase * topEase;
        } else if (this.speed > targetMax) {
          targetAccel = -this.cfg.COAST_DRAG;
        }
      } else {
        // 페달 해제 시 완만한 탄력 감속 -> 0 km/h 부드러운 정지
        const absSpd = Math.abs(this.speed);
        if (absSpd > 0.03) {
          const coastEase = 0.4 + 0.6 * Math.min(1, absSpd / 2.5);
          targetAccel = -Math.sign(this.speed) * this.cfg.COAST_DRAG * coastEase;
        } else {
          this.speed = 0;
          this.currentAccel = 0;
        }
      }

      // 제동 시 더 빠른 응답 계수 적용, 가속 시 부드러운 Jerk 제한 유지
      const smoothRate = isBraking
        ? (this.cfg.BRAKE_SMOOTH_RATE || 8.0)
        : (this.cfg.ACCEL_SMOOTH_RATE || 3.2);
      const jerkAlpha = Math.min(1, smoothRate * clampedDt);
      this.currentAccel += (targetAccel - this.currentAccel) * jerkAlpha;

      const prevSpeed = this.speed;
      this.speed += this.currentAccel * clampedDt;

      // 제동/탄력 감속 시 0을 넘어 역주행하지 않도록 깔끔하게 정차 고정
      if ((isBraking || (!isThrottling && !isReversing)) && prevSpeed * this.speed < 0) {
        this.speed = 0;
        this.currentAccel = 0;
      }

      this.speed = Math.max(this.cfg.REVERSE_MAX_SPEED, Math.min(vehicleMaxSpeed, this.speed));

      // 2. 미세 조향 비선형 곡선 + 차선 이탈 방지(LKA) / 동일 차선 회전 보조 + Bicycle 모델 회전
      const rawSteer = Math.max(-1, Math.min(1, input.steer || 0));
      const shapedSteer = Math.sign(rawSteer) * Math.pow(Math.abs(rawSteer), this.cfg.STEER_CURVE_POWER);

      // 고속일수록 최대 조향각을 살짝 줄여 직진 안정성 확보, 저속에서는 풀락 90도 회전
      const speedNorm = Math.min(1, Math.abs(this.speed) / vehicleMaxSpeed);
      const maxAngle = this.cfg.MAX_WHEEL_ANGLE_RAD * (1 - speedNorm * 0.32);
      const manualWheelAngle = Math.max(-maxAngle, Math.min(maxAngle, shapedSteer * maxAngle * vm.steerMult));
      const targetWheelAngle = this._computeAdasWheelAngle(
        rawSteer,
        manualWheelAngle,
        maxAngle,
        isReversing,
        Boolean(input.isDigitalSteer),
        clampedDt
      );

      this.currentWheelAngle +=
        (targetWheelAngle - this.currentWheelAngle) * Math.min(1, this.cfg.STEER_RESPONSE_SPEED * clampedDt);

      // 앞바퀴 / 오토바이 포크 시각 회전 및 바퀴 구름 회전
      for (let i = 0; i < this.frontWheelPivots.length; i += 1) {
        this.frontWheelPivots[i].rotation.y = -this.currentWheelAngle;
      }
      if (this.playerSpinWheels && this.playerSpinWheels.length && Math.abs(this.speed) > 0.05) {
        const rollDelta = -(this.speed * clampedDt) / 0.36;
        for (let i = 0; i < this.playerSpinWheels.length; i += 1) {
          this.playerSpinWheels[i].rotation.x += rollDelta;
        }
      }

      // 정차 시 제자리 회전 없음! 이동 속도에 비례해 실제 차량 궤적으로 회전
      if (Math.abs(this.speed) > 0.05) {
        const angularVel = -(this.speed / this.cfg.WHEELBASE) * Math.tan(this.currentWheelAngle);
        this.carYaw = normalizeAngle(this.carYaw + angularVel * clampedDt);

        const fwdX = -Math.sin(this.carYaw);
        const fwdZ = -Math.cos(this.carYaw);
        this.carX += fwdX * this.speed * clampedDt;
        this.carZ += fwdZ * this.speed * clampedDt;

        const stepDist = Math.abs(this.speed * clampedDt);
        this.distance += stepDist;
        this.score += stepDist * 0.6;
      }

      // 3. 인도(경계석) 및 외곽 경계 충돌 처리
      this._enforceRoadBounds(clampedDt);

      // 4. 차량 시각 갱신 (브레이크등 + 회전 방향지시등 + 오토바이 코너 린각/자동차 롤링)
      this.playerCar.position.set(this.carX, 0, this.carZ);
      this.playerCar.rotation.y = this.carYaw;
      this.playerCar.rotation.z =
        -this.currentWheelAngle * Math.min(1, Math.abs(this.speed) / (vm.isMoto ? 9.5 : 14)) * vm.leanScale;

      this.brakeLightMat.color.setHex(isBraking || Math.abs(this.speed) < 0.2 ? 0xff1e42 : 0x7f1d1d);
      const blinkOn = Math.floor(this.simTime * 3.5) % 2 === 0;
      const turnLeftBlink = this.currentWheelAngle < -0.18 || (this.navMission && this.navMission.type === 'LEFT' && this._distToMission() < 28);
      const turnRightBlink = this.currentWheelAngle > 0.18 || (this.navMission && this.navMission.type === 'RIGHT' && this._distToMission() < 28);
      this.leftBlinkerMat.color.setHex(turnLeftBlink && blinkOn ? 0xfbbf24 : 0x78350f);
      this.rightBlinkerMat.color.setHex(turnRightBlink && blinkOn ? 0xfbbf24 : 0x78350f);

      // 무적 깜빡임
      if (this.invulnerableTimer > 0) {
        this.invulnerableTimer = Math.max(0, this.invulnerableTimer - clampedDt);
        this.playerCar.visible = Math.floor(this.invulnerableTimer * 14) % 2 === 0;
        if (this.invulnerableTimer === 0) this.playerCar.visible = true;
      }
      if (this.curbCooldown > 0) this.curbCooldown = Math.max(0, this.curbCooldown - clampedDt);
      if (this.signalCooldown > 0) this.signalCooldown = Math.max(0, this.signalCooldown - clampedDt);

      // 5. 신호등 정차/위반, 보행자·AI 차량 충돌, 사거리 좌/우회전 미션 판정
      this._checkTrafficRulesAndMission();
      this._checkDynamicCollisions();

      // 6. 부드러운 3인칭 추적 카메라 (좌/우회전 시 시야 선회)
      this._updateCamera(clampedDt);

      this.renderer.render(this.scene, this.camera);
      this.minimapCounter += 1;
      const mmStep = this.isUltraLight ? 4 : (this.qualityProfile === 'balanced' ? 2 : 1);
      if (this.minimapCounter % mmStep === 0) {
        this._renderMinimap();
      }
      this._emitHud(input.steerDeg, isThrottling ? 1 : 0, isBraking ? 1 : 0);
    }

    _computePurePursuitWheelAngle(tx, tz, maxClampRad) {
      const vx = tx - this.carX;
      const vz = tz - this.carZ;
      const dist = Math.hypot(vx, vz);
      if (dist < 0.25) return 0;

      const targetYaw = Math.atan2(-vx, -vz);
      const yawDelta = normalizeAngle(targetYaw - this.carYaw);
      const wheelAngle = -Math.atan2(2 * this.cfg.WHEELBASE * Math.sin(yawDelta), dist);
      return Math.max(-maxClampRad, Math.min(maxClampRad, wheelAngle));
    }

    _detectStraightRoadState() {
      const halfRoad = this.cfg.ROAD_WIDTH / 2;
      const nearX = this._nearestGridCoord(this.carX);
      const nearZ = this._nearestGridCoord(this.carZ);

      const insideInterBox =
        Math.abs(this.carX - nearX) <= halfRoad + 1.0 &&
        Math.abs(this.carZ - nearZ) <= halfRoad + 1.0;
      if (insideInterBox) return null;

      const fwdX = -Math.sin(this.carYaw);
      const fwdZ = -Math.cos(this.carYaw);
      const dirIdx = this._getDominantDirectionIndex(fwdX, fwdZ);
      const dir = DIRECTIONS[dirIdx];
      if (Math.abs(normalizeAngle(this.carYaw - dir.yaw)) > 0.42) return null;

      const lateralOffsetCenter = dir.axis === 'NS' ? this.carX - nearX : this.carZ - nearZ;
      if (Math.abs(lateralOffsetCenter) > halfRoad) return null;

      const rx = -dir.dz;
      const rz = dir.dx;
      const signedLat = dir.axis === 'NS'
        ? (this.carX - nearX) * rx
        : (this.carZ - nearZ) * rz;

      const roadBaseX = dir.axis === 'NS' ? nearX : this.carX;
      const roadBaseZ = dir.axis === 'EW' ? nearZ : this.carZ;
      return { dirIdx, dir, rx, rz, signedLat, roadBaseX, roadBaseZ };
    }

    _findNextIntersectionAhead(dir) {
      const halfRoad = this.cfg.ROAD_WIDTH / 2;
      let best = null;
      let bestForward = Infinity;

      for (let i = 0; i < this.intersections.length; i += 1) {
        const inter = this.intersections[i];
        const toX = inter.x - this.carX;
        const toZ = inter.z - this.carZ;
        const fwd = toX * dir.dx + toZ * dir.dz;
        const lat = Math.abs(toX * (-dir.dz) + toZ * dir.dx);
        if (lat <= halfRoad && fwd >= -4 && fwd <= 42 && fwd < bestForward) {
          bestForward = fwd;
          best = inter;
        }
      }
      return best;
    }

    _buildTurnAssistSpec(inter, approachDirIdx, type, laneOffset) {
      const exitDirIdx = type === 'LEFT'
        ? (approachDirIdx + 3) % 4
        : (approachDirIdx + 1) % 4;
      const exitDir = DIRECTIONS[exitDirIdx];

      const appDir = DIRECTIONS[approachDirIdx];
      const halfRoad = this.cfg.ROAD_WIDTH / 2;
      const rxIn = -appDir.dz;
      const rzIn = appDir.dx;
      const rxOut = -exitDir.dz;
      const rzOut = exitDir.dx;

      // 좌회전은 교차로 중심을 지나는 완만한 아크, 우회전은 모서리 경계석을 피해 바깥 반경 확보
      const tangentDist = type === 'LEFT'
        ? Math.max(8.5, halfRoad - 1.2)
        : Math.max(halfRoad + 2.5, laneOffset + 5.5);

      const startX = inter.x - appDir.dx * tangentDist + rxIn * laneOffset;
      const startZ = inter.z - appDir.dz * tangentDist + rzIn * laneOffset;
      const endX = inter.x + exitDir.dx * tangentDist + rxOut * laneOffset;
      const endZ = inter.z + exitDir.dz * tangentDist + rzOut * laneOffset;
      const centerX = inter.x - appDir.dx * tangentDist + exitDir.dx * tangentDist;
      const centerZ = inter.z - appDir.dz * tangentDist + exitDir.dz * tangentDist;
      const radius = Math.hypot(startX - centerX, startZ - centerZ);
      if (radius < 1.0) return null;

      return {
        inter,
        type,
        approachDirIdx,
        exitDirIdx,
        appDir,
        exitDir,
        laneOffset,
        startX,
        startZ,
        endX,
        endZ,
        centerX,
        centerZ,
        radius,
        u0x: (startX - centerX) / radius,
        u0z: (startZ - centerZ) / radius,
        u1x: (endX - centerX) / radius,
        u1z: (endZ - centerZ) / radius,
        active: true,
        overridden: false
      };
    }

    _evalTurnAssistPursuit(spec, maxClampRad) {
      const appDir = spec.appDir;
      const exitDir = spec.exitDir;
      const toCarFromStart =
        (this.carX - spec.startX) * appDir.dx + (this.carZ - spec.startZ) * appDir.dz;
      const toCarFromEnd =
        (this.carX - spec.endX) * exitDir.dx + (this.carZ - spec.endZ) * exitDir.dz;

      const lookahead = Math.max(5.2, Math.min(9.2, 5.0 + Math.abs(this.speed) * 0.28));
      const arcTotalLen = (Math.PI * 0.5) * spec.radius;
      let tx;
      let tz;

      if (toCarFromStart < 0) {
        const distToArcStart = -toCarFromStart;
        if (lookahead <= distToArcStart) {
          const step = toCarFromStart + lookahead;
          tx = spec.startX + appDir.dx * step;
          tz = spec.startZ + appDir.dz * step;
        } else {
          const arcAdvance = lookahead - distToArcStart;
          if (arcAdvance <= arcTotalLen) {
            const th = arcAdvance / spec.radius;
            tx = spec.centerX + (spec.u0x * Math.cos(th) + spec.u1x * Math.sin(th)) * spec.radius;
            tz = spec.centerZ + (spec.u0z * Math.cos(th) + spec.u1z * Math.sin(th)) * spec.radius;
          } else {
            const exitAdvance = arcAdvance - arcTotalLen;
            tx = spec.endX + exitDir.dx * exitAdvance;
            tz = spec.endZ + exitDir.dz * exitAdvance;
          }
        }
      } else if (toCarFromEnd < 0) {
        const vx = this.carX - spec.centerX;
        const vz = this.carZ - spec.centerZ;
        const a0 = vx * spec.u0x + vz * spec.u0z;
        const a1 = vx * spec.u1x + vz * spec.u1z;
        const thetaCar = Math.max(0, Math.min(Math.PI * 0.5, Math.atan2(a1, a0)));
        const targetArcLen = thetaCar * spec.radius + lookahead;

        if (targetArcLen <= arcTotalLen) {
          const th = targetArcLen / spec.radius;
          tx = spec.centerX + (spec.u0x * Math.cos(th) + spec.u1x * Math.sin(th)) * spec.radius;
          tz = spec.centerZ + (spec.u0z * Math.cos(th) + spec.u1z * Math.sin(th)) * spec.radius;
        } else {
          const exitAdvance = targetArcLen - arcTotalLen;
          tx = spec.endX + exitDir.dx * exitAdvance;
          tz = spec.endZ + exitDir.dz * exitAdvance;
        }
      } else {
        const step = toCarFromEnd + lookahead;
        tx = spec.endX + exitDir.dx * step;
        tz = spec.endZ + exitDir.dz * step;
      }

      const pursuitWheel = this._computePurePursuitWheelAngle(tx, tz, maxClampRad);
      const rxOut = -exitDir.dz;
      const rzOut = exitDir.dx;
      const exitLatErr =
        (this.carX - spec.endX) * rxOut + (this.carZ - spec.endZ) * rzOut;
      const yawErr = Math.abs(normalizeAngle(this.carYaw - exitDir.yaw));
      const done = toCarFromEnd > 2.6 && yawErr < 0.14 && Math.abs(exitLatErr) < 1.1;

      return { pursuitWheel, done };
    }

    _computeAdasWheelAngle(rawSteer, manualWheelAngle, maxAngle, isReversing, isDigitalSteer, dt) {
      if (!this.lkaEnabled || isReversing) {
        this.turnAssist = null;
        this.turnOverrideHoldTimer = 0;
        this.lkaMode = this.lkaEnabled ? 'idle' : 'off';
        return manualWheelAngle;
      }

      const halfRoad = this.cfg.ROAD_WIDTH / 2;
      const lane1 = this.cfg.LANE_WIDTH * 0.5;
      const lane2 = this.cfg.LANE_WIDTH * 1.46;

      // 1. 직선 구간 상태 감지 및 전방 사거리 진입 차선(1차선/2차선) 기록
      const roadState = this._detectStraightRoadState();
      if (roadState && roadState.signedLat >= -1.2 && (!this.turnAssist || !this.turnAssist.active)) {
        const targetOffset = roadState.signedLat < this.cfg.LANE_WIDTH ? lane1 : lane2;
        const aheadInter = this._findNextIntersectionAhead(roadState.dir);
        if (aheadInter) {
          this.entryLaneContext = {
            inter: aheadInter,
            approachDirIdx: roadState.dirIdx,
            laneOffset: targetOffset
          };
        }
      }

      // 멀리 벗어난 진입 컨텍스트 및 회전 보조 정리
      if (this.entryLaneContext) {
        const interDist = Math.hypot(
          this.entryLaneContext.inter.x - this.carX,
          this.entryLaneContext.inter.z - this.carZ
        );
        if (interDist > halfRoad + 28) {
          this.entryLaneContext = null;
        }
      }
      if (this.turnAssist) {
        const assistDist = Math.hypot(
          this.turnAssist.inter.x - this.carX,
          this.turnAssist.inter.z - this.carZ
        );
        if (assistDist > halfRoad + 24) {
          this.turnAssist = null;
          this.turnOverrideHoldTimer = 0;
        }
      }

      // 2. 사거리 좌/우회전 의도 감지 및 동일 차선 진입 보조
      const intentThresh = this.cfg.TURN_INTENT_THRESHOLD || 0.22;
      const analogOverrideThresh = this.cfg.TURN_OVERRIDE_THRESHOLD || 0.86;
      const isExcessiveManualSteer = isDigitalSteer
        ? Math.abs(rawSteer) >= 0.94
        : Math.abs(rawSteer) >= analogOverrideThresh;

      if (isExcessiveManualSteer) {
        this.turnOverrideHoldTimer += dt;
      } else {
        this.turnOverrideHoldTimer = 0;
      }
      const overrideTriggered = isDigitalSteer
        ? this.turnOverrideHoldTimer >= 0.28
        : isExcessiveManualSteer;

      if (!this.turnAssist && this.entryLaneContext && this.speed > 0.45 && Math.abs(rawSteer) >= intentThresh) {
        const ctx = this.entryLaneContext;
        const appDir = DIRECTIONS[ctx.approachDirIdx];
        const fwdToInter = (ctx.inter.x - this.carX) * appDir.dx + (ctx.inter.z - this.carZ) * appDir.dz;
        const interDist = Math.hypot(ctx.inter.x - this.carX, ctx.inter.z - this.carZ);

        if (fwdToInter >= -halfRoad && fwdToInter <= halfRoad + 6.0 && interDist <= halfRoad + 12) {
          const turnType = rawSteer < 0 ? 'LEFT' : 'RIGHT';
          const spec = this._buildTurnAssistSpec(ctx.inter, ctx.approachDirIdx, turnType, ctx.laneOffset);
          if (spec) {
            if (overrideTriggered) {
              spec.active = false;
              spec.overridden = true;
            }
            this.turnAssist = spec;
          }
        }
      }

      if (this.turnAssist) {
        if (this.turnAssist.overridden) {
          this.lkaMode = 'idle';
          return manualWheelAngle;
        }

        const turnSign = this.turnAssist.type === 'RIGHT' ? 1 : -1;
        const oppositeSteer = rawSteer * turnSign < -0.32;
        if (overrideTriggered || oppositeSteer) {
          // 운전자가 핸들을 과도하게 꺾거나 반대 방향으로 돌리면 즉시 운전자 수동 조작에 위임
          this.turnAssist.active = false;
          this.turnAssist.overridden = true;
          this.lkaMode = 'idle';
          return manualWheelAngle;
        }

        if (this.turnAssist.active && this.speed > 0.4) {
          const { pursuitWheel, done } = this._evalTurnAssistPursuit(this.turnAssist, maxAngle);
          this.lkaMode = 'turn';
          const manualBlend = rawSteer * turnSign >= 0.12 ? 0.22 : 0.08;
          const blendedWheel = manualWheelAngle * manualBlend + pursuitWheel * (1 - manualBlend);
          if (done) {
            this.turnAssist = null;
            this.entryLaneContext = null;
            this.turnOverrideHoldTimer = 0;
          }
          return blendedWheel;
        }
      }

      // 3. 직선 주행 차선 이탈 방지 (LKA): 운전자가 핸들을 의도적으로 돌리지 않으면 현재 차선 유지
      const lkaSteerThresh = this.cfg.LKA_STEER_THRESHOLD || 0.16;
      if (
        roadState &&
        roadState.signedLat >= -2.2 &&
        this.speed > 1.2 &&
        Math.abs(rawSteer) < lkaSteerThresh
      ) {
        const targetLat = roadState.signedLat < this.cfg.LANE_WIDTH ? lane1 : lane2;
        const lookahead = Math.max(7.5, Math.min(16.0, 7.0 + Math.abs(this.speed) * 0.55));
        const tx = roadState.roadBaseX + roadState.rx * targetLat + roadState.dir.dx * lookahead;
        const tz = roadState.roadBaseZ + roadState.rz * targetLat + roadState.dir.dz * lookahead;
        const lkaWheel = this._computePurePursuitWheelAngle(tx, tz, Math.min(0.36, maxAngle));
        this.lkaMode = 'lka';
        return manualWheelAngle * 0.08 + lkaWheel * 0.92;
      }

      this.lkaMode = 'idle';
      return manualWheelAngle;
    }

    _evalAxisPhase(localTime, pattern) {
      const y = this.cfg.YELLOW_SEC;
      if (pattern === 'SPLIT') {
        // 직진 단독 -> 황색 -> 좌회전 전용 -> 황색 -> 전적색
        const s = this.cfg.STRAIGHT_SEC;
        const l = this.cfg.LEFT_SEC;
        if (localTime < s) return 'STRAIGHT';
        if (localTime < s + y) return 'YELLOW';
        if (localTime < s + y + l) return 'LEFT';
        if (localTime < s + y + l + y) return 'YELLOW';
        return 'RED';
      }
      // 직좌 동시신호 -> 황색 -> 전적색
      const sim = this.cfg.SIMUL_SEC;
      if (localTime < sim) return 'STRAIGHT_LEFT';
      if (localTime < sim + y) return 'YELLOW';
      return 'RED';
    }

    _updateTrafficLights() {
      const y = this.cfg.YELLOW_SEC;
      const r = this.cfg.ALL_RED_SEC;
      const splitHalf = this.cfg.STRAIGHT_SEC + y + this.cfg.LEFT_SEC + y + r;
      const simulHalf = this.cfg.SIMUL_SEC + y + r;

      for (let i = 0; i < this.intersections.length; i += 1) {
        const inter = this.intersections[i];
        const halfCycle = inter.signalPattern === 'SPLIT' ? splitHalf : simulHalf;
        const fullCycle = halfCycle * 2;
        const t = (this.simTime + inter.phaseOffset) % fullCycle;

        let ns = 'RED';
        let ew = 'RED';
        if (t < halfCycle) {
          ns = this._evalAxisPhase(t, inter.signalPattern);
        } else {
          ew = this._evalAxisPhase(t - halfCycle, inter.signalPattern);
        }

        if (inter.nsSignal !== ns) {
          inter.nsSignal = ns;
        }
        if (inter.ewSignal !== ew) {
          inter.ewSignal = ew;
        }

        // 화면 반경 안(보이는) 신호등만 실제 재질 스왑해 불필요한 GPU 상태 변경 방지
        if (inter.lightContainer && inter.lightContainer.visible) {
          if (inter.appliedNsSignal !== inter.nsSignal) {
            inter.appliedNsSignal = inter.nsSignal;
            this._applyLightVisual(inter.lights.NS, inter.nsSignal);
          }
          if (inter.appliedEwSignal !== inter.ewSignal) {
            inter.appliedEwSignal = inter.ewSignal;
            this._applyLightVisual(inter.lights.EW, inter.ewSignal);
          }
        }
      }
    }

    _applyLightVisual(lightGroupList, signal) {
      const isRed = signal === 'RED';
      const isYellow = signal === 'YELLOW';
      const isLeft = signal === 'LEFT' || signal === 'STRAIGHT_LEFT';
      const isGreen = signal === 'STRAIGHT' || signal === 'STRAIGHT_LEFT';

      for (let i = 0; i < lightGroupList.length; i += 1) {
        const l = lightGroupList[i];
        l.redLamp.material = isRed ? this.shared.lampRedMat : this.shared.lampOffMat;
        l.yellowLamp.material = isYellow ? this.shared.lampYellowMat : this.shared.lampOffMat;
        l.leftLamp.material = isLeft ? this.shared.lampLeftOnMat : this.shared.lampLeftOffMat;
        l.greenLamp.material = isGreen ? this.shared.lampGreenMat : this.shared.lampOffMat;
      }
    }

    _updateDistanceCulling() {
      const fwdX = -Math.sin(this.carYaw);
      const fwdZ = -Math.cos(this.carYaw);
      const halfStep = this.cfg.BLOCK_SIZE * 0.5;
      const blockRadiusSq = this.isUltraLight ? 135 * 135 : (this.isLightweight ? 190 * 190 : 250 * 250);
      const lightRadiusSq = this.isUltraLight ? 120 * 120 : (this.isLightweight ? 175 * 175 : 225 * 225);
      const lodNearBldSq = 128 * 128;
      const lodNearAiSq = 95 * 95;
      const useLodSwap = this.qualityProfile !== 'high';

      for (let i = 0; i < this.blockGroups.length; i += 1) {
        const b = this.blockGroups[i];
        const dx = b.cx - this.carX;
        const dz = b.cz - this.carZ;
        const distSq = dx * dx + dz * dz;
        const projFwd = dx * fwdX + dz * fwdZ;
        const vis = distSq < 76 * 76 || (distSq < blockRadiusSq && projFwd > -55);
        b.group.visible = vis;
        if (vis && useLodSwap) {
          const showNear = distSq < lodNearBldSq;
          for (let j = 0; j < b.buildings.length; j += 1) {
            const bld = b.buildings[j];
            if (bld.lodNear && bld.lodFar) {
              bld.lodNear.visible = showNear;
              bld.lodFar.visible = !showNear;
            }
          }
        }
      }

      for (let i = 0; i < this.intersections.length; i += 1) {
        const inter = this.intersections[i];
        const dx = inter.x - this.carX;
        const dz = inter.z - this.carZ;
        const distSq = dx * dx + dz * dz;
        const projFwd = dx * fwdX + dz * fwdZ;
        if (inter.lightContainer) {
          inter.lightContainer.visible = distSq < 56 * 56 || (distSq < lightRadiusSq && projFwd > -42);
        }
        if (inter.markingsGroup) {
          const mdx = (inter.x + halfStep) - this.carX;
          const mdz = (inter.z + halfStep) - this.carZ;
          const mDistSq = mdx * mdx + mdz * mdz;
          const mProjFwd = mdx * fwdX + mdz * fwdZ;
          inter.markingsGroup.visible = mDistSq < 115 * 115 || (mDistSq < blockRadiusSq && mProjFwd > -85);
        }
      }

      for (let i = 0; i < this.aiCars.length; i += 1) {
        const ai = this.aiCars[i];
        const dx = ai.x - this.carX;
        const dz = ai.z - this.carZ;
        const distSq = dx * dx + dz * dz;
        const projFwd = dx * fwdX + dz * fwdZ;
        const vis = distSq < 48 * 48 || (distSq < lightRadiusSq && projFwd > -32);
        ai.mesh.visible = vis;
        if (vis && useLodSwap && ai.lodNear && ai.lodFar) {
          const nearAi = distSq < lodNearAiSq;
          ai.lodNear.visible = nearAi;
          ai.lodFar.visible = !nearAi;
        }
      }
    }

    _updatePedestrians(dt) {
      const span = this.cfg.ROAD_WIDTH / 2 + 1.4;
      const fwdX = -Math.sin(this.carYaw);
      const fwdZ = -Math.cos(this.carYaw);
      const headingIdx = this._getDominantDirectionIndex(fwdX, fwdZ);
      const pedRadiusSq = this.isUltraLight ? 95 * 95 : (this.isLightweight ? 135 * 135 : 175 * 175);
      for (let i = 0; i < this.intersections.length; i += 1) {
        const inter = this.intersections[i];
        const dx = inter.x - this.carX;
        const dz = inter.z - this.carZ;
        const distSq = dx * dx + dz * dz;
        const projFwd = dx * fwdX + dz * fwdZ;
        const visible = distSq < 42 * 42 || (distSq < pedRadiusSq && projFwd > -32);
        inter.pedA.mesh.visible = visible;
        inter.pedB.mesh.visible = visible;
        if (!visible) continue;

        // 좌회전(LEFT) / 직좌 동시(STRAIGHT_LEFT) / 황색 전환 중에는 교차 방향 횡단보도 보행자 정지 (차량 진행과 절대 비충돌)
        const hasAnyLeftPhase =
          inter.nsSignal === 'LEFT' ||
          inter.nsSignal === 'STRAIGHT_LEFT' ||
          inter.ewSignal === 'LEFT' ||
          inter.ewSignal === 'STRAIGHT_LEFT';

        // 주행 중심 우회전 보호: 플레이어가 해당 횡단보도로 우회전 진입 중일 때 인도에서 양보 대기
        const nearTurnTarget =
          distSq < 54 * 54 &&
          this.navMission &&
          this.navMission.intersection.id === inter.id;
        const playerTurningNorthOntoA = nearTurnTarget && headingIdx === 3 && this.navMission.type === 'RIGHT';
        const playerTurningEastOntoB = nearTurnTarget && headingIdx === 0 && this.navMission.type === 'RIGHT';

        const pedACanWalk = !hasAnyLeftPhase && inter.nsSignal === 'RED' && inter.ewSignal === 'STRAIGHT' && !playerTurningNorthOntoA;
        const pedBCanWalk = !hasAnyLeftPhase && inter.ewSignal === 'RED' && inter.nsSignal === 'STRAIGHT' && !playerTurningEastOntoB;

        this._stepPedestrian(inter.pedA, pedACanWalk, span, dt);
        this._stepPedestrian(inter.pedB, pedBCanWalk, span, dt);
      }
    }

    _stepPedestrian(ped, canWalk, span, dt) {
      const isInRoad = Math.abs(ped.progress) < 0.88;
      const isWalking = canWalk || isInRoad;

      if (isWalking) {
        if (!canWalk && isInRoad) {
          // 신호 전환 직후 차도 내 보행자는 가장 가까운 인도로 신속히 대피해 차량 진행을 막지 않음
          if (ped.progress !== 0 && ped.progress * ped.dir < 0) {
            ped.dir = -ped.dir;
          }
        }
        const effSpeed = !canWalk && isInRoad ? Math.max(ped.speed * 2.6, 0.98) : ped.speed;
        ped.progress += ped.dir * effSpeed * dt;
        if (ped.progress >= 1) {
          ped.progress = 1;
          ped.dir = -1;
        } else if (ped.progress <= -1) {
          ped.progress = -1;
          ped.dir = 1;
        }

        // 자연스러운 좌/우 다리·팔 교차 보행 사이클
        ped.walkCycle += dt * (effSpeed > 0.7 ? 12.0 : 8.2);
        const stride = Math.sin(ped.walkCycle);
        ped.leftLeg.rotation.x = stride * 0.52;
        ped.rightLeg.rotation.x = -stride * 0.52;
        ped.leftArm.rotation.x = -stride * 0.44;
        ped.rightArm.rotation.x = stride * 0.44;
        ped.bodyPivot.rotation.y = stride * 0.06;
        ped.bodyPivot.position.y = Math.abs(Math.cos(ped.walkCycle)) * 0.04;
      } else {
        // 신호 대기 중 자연스러운 차렷 자세 복귀
        const damp = Math.max(0, 1 - 8 * dt);
        ped.leftLeg.rotation.x *= damp;
        ped.rightLeg.rotation.x *= damp;
        ped.leftArm.rotation.x *= damp;
        ped.rightArm.rotation.x *= damp;
        ped.bodyPivot.rotation.y *= damp;
        ped.bodyPivot.position.y *= damp;
      }

      // 보행 방향 정면 회전 (+Z가 보행자 정면)
      const facingYaw =
        ped.walkType === 'EW_WALK'
          ? (ped.dir > 0 ? Math.PI / 2 : -Math.PI / 2)
          : (ped.dir > 0 ? 0 : Math.PI);
      ped.mesh.rotation.y = facingYaw;

      // 인도(0.22m)와 횡단보도 차도(0.02m) 높이 자연 전환
      const groundY = Math.abs(ped.progress) >= 0.88 ? this.cfg.CURB_HEIGHT : 0.02;
      if (ped.walkType === 'EW_WALK') {
        ped.mesh.position.set(ped.baseX + ped.progress * span, groundY, ped.baseZ);
      } else {
        ped.mesh.position.set(ped.baseX, groundY, ped.baseZ + ped.progress * span);
      }
    }

    _relocateAiCarAroundPlayer(ai, idx) {
      const spacing = this.cfg.BLOCK_SIZE;
      const laneOffset = this.cfg.LANE_WIDTH * 1.46;
      const baseKx = this._nearestGridIndex(this.carX);
      const baseKz = this._nearestGridIndex(this.carZ);
      const offsets = [
        [2, 0], [-2, 0], [0, 2], [0, -2],
        [2, 1], [-2, -1], [1, -2], [-1, 2],
        [3, 0], [-3, 0], [0, 3], [0, -3]
      ];
      const pick = offsets[(idx + Math.floor(this.simTime * 3)) % offsets.length];
      ai.dirIdx = (idx + Math.floor(this.simTime)) % 4;
      const dir = DIRECTIONS[ai.dirIdx];
      ai.x = (baseKx + pick[0]) * spacing + (-dir.dz) * laneOffset + dir.dx * 24;
      ai.z = (baseKz + pick[1]) * spacing + dir.dx * laneOffset + dir.dz * 24;
      ai.lastCrossKey = null;
      ai.speed = ai.targetSpeed;
    }

    _updateAiCars(dt) {
      const halfRoad = this.cfg.ROAD_WIDTH / 2;
      const spacing = this.cfg.BLOCK_SIZE;
      const laneOffset = this.cfg.LANE_WIDTH * 1.46;
      const activeLimit = this.gridPeriod * 0.52;

      for (let i = 0; i < this.aiCars.length; i += 1) {
        const ai = this.aiCars[i];
        if (Math.abs(ai.x - this.carX) > activeLimit || Math.abs(ai.z - this.carZ) > activeLimit) {
          this._relocateAiCarAroundPlayer(ai, i);
        }

        const dir = DIRECTIONS[ai.dirIdx];
        let mustStop = false;

        // 1. 전방 사거리 적색/황색 신호 확인
        for (let k = 0; k < this.intersections.length; k += 1) {
          const inter = this.intersections[k];
          const toX = inter.x - ai.x;
          const toZ = inter.z - ai.z;
          const forwardDist = toX * dir.dx + toZ * dir.dz;
          const lateralDist = Math.abs(toX * (-dir.dz) + toZ * dir.dx);

          if (lateralDist < halfRoad - 0.5 && forwardDist > halfRoad + 3.5 && forwardDist < halfRoad + 12.0) {
            const sig = dir.axis === 'NS' ? inter.nsSignal : inter.ewSignal;
            const canGoStraight = sig === 'STRAIGHT' || sig === 'STRAIGHT_LEFT';
            if (!canGoStraight) {
              mustStop = true;
              break;
            }
          }
        }

        // 2. 전방 플레이어 차량 또는 다른 AI 차량 추돌 방지
        if (!mustStop) {
          const pToX = this.carX - ai.x;
          const pToZ = this.carZ - ai.z;
          const pFwd = pToX * dir.dx + pToZ * dir.dz;
          const pLat = Math.abs(pToX * (-dir.dz) + pToZ * dir.dx);
          if (pFwd > 2 && pFwd < 12.5 && pLat < 2.3) {
            mustStop = true;
          }
        }

        if (!mustStop) {
          for (let j = 0; j < this.aiCars.length; j += 1) {
            if (i === j) continue;
            const other = this.aiCars[j];
            const oToX = other.x - ai.x;
            const oToZ = other.z - ai.z;
            const oFwd = oToX * dir.dx + oToZ * dir.dz;
            const oLat = Math.abs(oToX * (-dir.dz) + oToZ * dir.dx);
            if (oFwd > 2 && oFwd < 11.5 && oLat < 2.1) {
              mustStop = true;
              break;
            }
          }
        }

        if (mustStop) {
          ai.speed = Math.max(0, ai.speed - 14 * dt);
        } else {
          ai.speed = Math.min(ai.targetSpeed, ai.speed + 5.5 * dt);
        }

        ai.x += dir.dx * ai.speed * dt;
        ai.z += dir.dz * ai.speed * dt;

        // 무한 순환 도심 사거리에서 자연스럽게 직진 또는 좌·우회전 분기
        const nearKx = this._nearestGridIndex(ai.x);
        const nearKz = this._nearestGridIndex(ai.z);
        const nearX = nearKx * spacing;
        const nearZ = nearKz * spacing;
        const atInterCenter =
          Math.abs((ai.x - nearX) * dir.dx + (ai.z - nearZ) * dir.dz) < Math.max(0.8, ai.speed * dt + 0.5) &&
          Math.abs(ai.x - nearX) < halfRoad &&
          Math.abs(ai.z - nearZ) < halfRoad;

        if (atInterCenter) {
          const crossKey = `${nearKx}_${nearKz}`;
          if (ai.lastCrossKey !== crossKey) {
            ai.lastCrossKey = crossKey;
            if (!mustStop && Math.random() < 0.28) {
              const turnDelta = Math.random() < 0.5 ? 1 : 3;
              ai.dirIdx = (ai.dirIdx + turnDelta) % 4;
              const nd = DIRECTIONS[ai.dirIdx];
              ai.x = nearX + (-nd.dz) * laneOffset;
              ai.z = nearZ + nd.dx * laneOffset;
            }
          }
        }

        ai.mesh.position.set(ai.x, 0, ai.z);
        ai.mesh.rotation.y = DIRECTIONS[ai.dirIdx].yaw;
      }
    }

    _enforceRoadBounds(dt) {
      const margin = this.vehicleMeta ? this.vehicleMeta.halfWidthCity : 1.15;
      const halfDrivable = this.cfg.ROAD_WIDTH / 2 - margin; // 차종 폭 반영

      // 무한 순환 격자 기준 가장 가까운 세로 도로(x) 및 가로 도로(z)와의 거리 계산 (외곽 벽 없음)
      const nearX = this._nearestGridCoord(this.carX);
      const nearZ = this._nearestGridCoord(this.carZ);
      const dx = this.carX - nearX;
      const dz = this.carZ - nearZ;

      const offNsRoad = Math.abs(dx) > halfDrivable;
      const offEwRoad = Math.abs(dz) > halfDrivable;

      // 두 도로 모두 벗어난 경우 -> 인도(연석) 침범!
      if (offNsRoad && offEwRoad) {
        const penX = Math.abs(dx) - halfDrivable;
        const penZ = Math.abs(dz) - halfDrivable;

        if (penX < penZ) {
          this.carX = nearX + Math.sign(dx) * halfDrivable;
        } else {
          this.carZ = nearZ + Math.sign(dz) * halfDrivable;
        }

        this.speed *= 0.82;
        this.currentAccel = 0;
        this.shakeTimer = Math.max(this.shakeTimer, 0.16);

        if (this.curbCooldown <= 0 && Math.abs(this.speed) > 0.6) {
          this.curbCooldown = 1.6;
          this.score = Math.max(0, this.score - this.cfg.CURB_PENALTY);
          if (typeof this.callbacks.onWarning === 'function') {
            this.callbacks.onWarning(`인도(경계석) 침범 주의! -${this.cfg.CURB_PENALTY}`);
          }
        }
      }
    }

    _checkTrafficRulesAndMission() {
      const halfRoad = this.cfg.ROAD_WIDTH / 2;
      const fwdX = -Math.sin(this.carYaw);
      const fwdZ = -Math.cos(this.carYaw);
      const headingDir = this._getDominantDirection(fwdX, fwdZ);

      for (let i = 0; i < this.intersections.length; i += 1) {
        const inter = this.intersections[i];
        const toX = inter.x - this.carX;
        const toZ = inter.z - this.carZ;
        const dist = Math.hypot(toX, toZ);
        const forwardDist = toX * headingDir.dx + toZ * headingDir.dz;
        const lateralDist = Math.abs(toX * (-headingDir.dz) + toZ * headingDir.dx);
        const mySignal = headingDir.axis === 'NS' ? inter.nsSignal : inter.ewSignal;

        // 사거리에서 멀어지면 기록 초기화
        if (dist > halfRoad + 26) {
          this.stoppedIntersections.delete(inter.id);
          this.violatedIntersections.delete(inter.id);
          this.enteredSignalMap.delete(inter.id);
          continue;
        }

        // 현재 미션 방향 기준으로 대기해야 하는 신호인지 판별
        const isMissionInter = this.navMission && this.navMission.intersection.id === inter.id;
        const missionType = isMissionInter ? this.navMission.type : null;
        const mustWaitForSignal =
          mySignal === 'RED' ||
          (missionType === 'LEFT' && mySignal === 'STRAIGHT') ||
          (missionType === 'STRAIGHT' && mySignal === 'LEFT');

        // 1. 적색 또는 대기 신호 정지선 안전 정차 보너스
        if (
          mustWaitForSignal &&
          lateralDist < halfRoad + 0.5 &&
          forwardDist >= halfRoad + 2.0 &&
          forwardDist <= halfRoad + 13.0 &&
          Math.abs(this.speed) < 0.5 &&
          !this.stoppedIntersections.has(inter.id)
        ) {
          this.stoppedIntersections.add(inter.id);
          this.score += this.cfg.STOP_BONUS;
          if (typeof this.callbacks.onSafeStop === 'function') {
            this.callbacks.onSafeStop(this.cfg.STOP_BONUS);
          }
        }

        // 2. 사거리 진입 시점의 신호 상태 기록
        if (dist < halfRoad + 1.5 && !this.enteredSignalMap.has(inter.id)) {
          this.enteredSignalMap.set(inter.id, mySignal);
        }

        const enteredSig = this.enteredSignalMap.get(inter.id) || mySignal;

        // 3. 적색 신호 진입 위반 판정
        if (
          dist < halfRoad - 1.5 &&
          enteredSig === 'RED' &&
          this.speed > 1.2 &&
          !this.violatedIntersections.has(inter.id) &&
          this.signalCooldown <= 0
        ) {
          this.violatedIntersections.add(inter.id);
          this.signalCooldown = 2.5;
          this.score = Math.max(0, this.score - this.cfg.SIGNAL_PENALTY);
          this._applyPenaltyLife('적색 신호 위반! 정지선 앞에 정차하세요');
        }
      }

      // 4. 네비게이션 좌회전/우회전/직진 미션 완료 및 좌회전/직진 전용 신호 준수 체크
      if (this.navMission) {
        const mInter = this.navMission.intersection;
        const mDist = Math.hypot(mInter.x - this.carX, mInter.z - this.carZ);

        if (mDist < halfRoad + 2.0) {
          this.navMission.enteredBox = true;
        }

        if (this.navMission.enteredBox && mDist >= halfRoad + 5.5) {
          const exitDir = DIRECTIONS[this.navMission.exitDirIdx];
          const fromInterX = this.carX - mInter.x;
          const fromInterZ = this.carZ - mInter.z;
          const alongExit = fromInterX * exitDir.dx + fromInterZ * exitDir.dz;
          const yawDiff = Math.abs(normalizeAngle(this.carYaw - exitDir.yaw));

          if (alongExit > halfRoad + 3.5 && yawDiff < 0.72) {
            const entrySig = this.enteredSignalMap.get(mInter.id);
            const illegalLeft =
              this.navMission.type === 'LEFT' && entrySig === 'STRAIGHT';
            const illegalStraight =
              this.navMission.type === 'STRAIGHT' && entrySig === 'LEFT';

            if (illegalLeft && !this.violatedIntersections.has(mInter.id)) {
              this.violatedIntersections.add(mInter.id);
              this.score = Math.max(0, this.score - this.cfg.SIGNAL_PENALTY);
              this._applyPenaltyLife('좌회전 신호 위반! ⬅ 좌회전 불을 확인하세요');
            } else if (illegalStraight && !this.violatedIntersections.has(mInter.id)) {
              this.violatedIntersections.add(mInter.id);
              this.score = Math.max(0, this.score - this.cfg.SIGNAL_PENALTY);
              this._applyPenaltyLife('직진 신호 위반! 직진 녹색 불을 확인하세요');
            } else {
              this.score += this.cfg.TURN_BONUS;
              if (typeof this.callbacks.onMissionComplete === 'function') {
                this.callbacks.onMissionComplete(this.navMission.label, this.cfg.TURN_BONUS);
              }
            }
            this._assignNextMission(this.navMission.nextIx, this.navMission.nextIz, this.navMission.exitDirIdx);
          } else if (mDist > halfRoad + 22) {
            this._reassignForwardMission(fwdX, fwdZ);
          }
        }
      }
    }

    _reassignForwardMission(fwdX, fwdZ) {
      const newDirIdx = this._getDominantDirectionIndex(fwdX, fwdZ);
      const nd = DIRECTIONS[newDirIdx];
      let bestInter = null;
      let bestFwd = Infinity;

      for (let i = 0; i < this.intersections.length; i += 1) {
        const inter = this.intersections[i];
        const toX = inter.x - this.carX;
        const toZ = inter.z - this.carZ;
        const fwdDist = toX * nd.dx + toZ * nd.dz;
        const latDist = Math.abs(toX * (-nd.dz) + toZ * nd.dx);
        if (fwdDist > 8 && latDist < this.cfg.BLOCK_SIZE * 0.5 && fwdDist < bestFwd) {
          bestFwd = fwdDist;
          bestInter = inter;
        }
      }

      if (bestInter) {
        this._assignNextMission(bestInter.kx, bestInter.kz, newDirIdx);
      } else {
        const nearKx = this._nearestGridIndex(this.carX);
        const nearKz = this._nearestGridIndex(this.carZ);
        this._assignNextMission(nearKx + nd.dx, nearKz + nd.dz, newDirIdx);
      }
    }

    _checkDynamicCollisions() {
      if (this.invulnerableTimer > 0) return;

      // AI 차량 충돌 판정
      const aiHitDist = this.vehicleMeta ? this.vehicleMeta.aiHitDist : 2.65;
      for (let i = 0; i < this.aiCars.length; i += 1) {
        const ai = this.aiCars[i];
        const dist = Math.hypot(ai.x - this.carX, ai.z - this.carZ);
        if (dist < aiHitDist) {
          // 충돌 반발 및 잔여 가속도 초기화
          const pushX = (this.carX - ai.x) / Math.max(0.1, dist);
          const pushZ = (this.carZ - ai.z) / Math.max(0.1, dist);
          this.carX += pushX * 0.9;
          this.carZ += pushZ * 0.9;
          this.speed = 0;
          this.currentAccel = 0;
          this._applyPenaltyLife('차량 접촉 사고!');
          return;
        }
      }

      // 보행자 충돌 판정
      for (let i = 0; i < this.pedestrians.length; i += 1) {
        const ped = this.pedestrians[i];
        if (!ped.mesh.visible) continue;
        const dist = Math.hypot(ped.mesh.position.x - this.carX, ped.mesh.position.z - this.carZ);
        if (dist < 1.9 && Math.abs(this.speed) > 0.8) {
          this.speed = 0;
          this.currentAccel = 0;
          this._applyPenaltyLife('보행자 주의! 횡단보도 앞 일시정지');
          return;
        }
      }
    }

    _applyPenaltyLife(reason) {
      this.lives -= 1;
      this.invulnerableTimer = this.cfg.INVULNERABLE_SEC;
      this.shakeTimer = 0.42;

      if (typeof this.callbacks.onCrash === 'function') {
        this.callbacks.onCrash(this.lives, reason);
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

    _updateCamera(dt) {
      const fwdX = -Math.sin(this.carYaw);
      const fwdZ = -Math.cos(this.carYaw);

      const vm = this.vehicleMeta || { camDistCity: 9.8, camHeightCity: 4.9 };
      const camDist = vm.camDistCity + (Math.abs(this.speed) / this.cfg.MAX_SPEED) * 1.5;
      const desiredX = this.carX - fwdX * camDist;
      const desiredZ = this.carZ - fwdZ * camDist;
      const desiredY = vm.camHeightCity;

      let shakeX = 0;
      let shakeY = 0;
      if (this.shakeTimer > 0) {
        this.shakeTimer = Math.max(0, this.shakeTimer - dt);
        const mag = this.shakeTimer * 0.55;
        shakeX = (Math.random() - 0.5) * mag;
        shakeY = (Math.random() - 0.5) * mag;
      }

      const smooth = Math.min(1, 7.5 * dt);
      this.camera.position.x += (desiredX - this.camera.position.x) * smooth + shakeX;
      this.camera.position.y += (desiredY - this.camera.position.y) * smooth + shakeY;
      this.camera.position.z += (desiredZ - this.camera.position.z) * smooth;

      const lookX = this.carX + fwdX * 18;
      const lookZ = this.carZ + fwdZ * 18;
      this.camLookTarget.x += (lookX - this.camLookTarget.x) * Math.min(1, 9.0 * dt);
      this.camLookTarget.y = 1.5;
      this.camLookTarget.z += (lookZ - this.camLookTarget.z) * Math.min(1, 9.0 * dt);
      this.camera.lookAt(this.camLookTarget);
    }

    _getUpcomingSignalInfo() {
      const halfRoad = this.cfg.ROAD_WIDTH / 2;
      const fwdX = -Math.sin(this.carYaw);
      const fwdZ = -Math.cos(this.carYaw);
      const headingDir = this._getDominantDirection(fwdX, fwdZ);

      let nearest = null;
      let minDist = Infinity;

      for (let i = 0; i < this.intersections.length; i += 1) {
        const inter = this.intersections[i];
        const toX = inter.x - this.carX;
        const toZ = inter.z - this.carZ;
        const forwardDist = toX * headingDir.dx + toZ * headingDir.dz;
        const lateralDist = Math.abs(toX * (-headingDir.dz) + toZ * headingDir.dx);

        if (lateralDist < halfRoad + 2.0 && forwardDist > 5 && forwardDist < 80 && forwardDist < minDist) {
          minDist = forwardDist;
          nearest = {
            signal: headingDir.axis === 'NS' ? inter.nsSignal : inter.ewSignal,
            pattern: inter.signalPattern,
            distance: Math.max(0, Math.round(forwardDist - (halfRoad + 4.8)))
          };
        }
      }
      return nearest;
    }

    _distToMission() {
      if (!this.navMission) return 999;
      return Math.hypot(
        this.navMission.intersection.x - this.carX,
        this.navMission.intersection.z - this.carZ
      );
    }

    _emitHud(steerDeg, throttle, brake) {
      if (typeof this.callbacks.onHudUpdate !== 'function') return;

      const speedKmh = Math.round(this.speed * 3.6);
      const speedRatio = Math.min(1, Math.abs(this.speed) / this.cfg.MAX_SPEED);
      const signalInfo = this._getUpcomingSignalInfo();

      let navText = '안전 운전하세요';
      let navIcon = '🧭';
      if (this.navMission) {
        const distM = Math.max(0, Math.round(this._distToMission() - this.cfg.ROAD_WIDTH / 2));
        const street = this.navMission.intersection.streetName;
        const prefix = street ? `[${street}] ` : '';
        navIcon = this.navMission.icon;
        navText = distM <= 5
          ? `${prefix}사거리에서 ${this.navMission.label}`
          : `${prefix}전방 ${distM}m 사거리 ${this.navMission.label}`;
      }

      this.callbacks.onHudUpdate({
        score: Math.floor(this.score),
        distance: Math.floor(this.distance),
        lives: this.lives,
        bestScore: Math.max(this.bestScore, Math.floor(this.score)),
        speedKmh,
        speedRatio,
        steerDeg,
        throttle,
        brake,
        lkaMode: this.lkaMode,
        cityNav: {
          icon: navIcon,
          text: navText,
          missionType: this.navMission ? this.navMission.type : null,
          signal: signalInfo ? signalInfo.signal : null,
          signalPattern: signalInfo ? signalInfo.pattern : null,
          signalDist: signalInfo ? signalInfo.distance : null
        }
      });
    }

    _renderMinimap() {
      if (!this.minimapCtx || !this.minimapCanvas) return;
      const ctx = this.minimapCtx;
      const w = this.minimapCanvas.width;
      const h = this.minimapCanvas.height;

      // 8x8 초대형 도심 가독성을 위해 플레이어 주변 반경 195m 추적 미니맵으로 렌더링
      const viewRadius = 195;
      const scale = (w * 0.5) / viewRadius;
      const toMx = (wx) => w * 0.5 + (wx - this.carX) * scale;
      const toMy = (wz) => h * 0.5 + (wz - this.carZ) * scale;

      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, w, h);

      // 무한 순환 격자 도로 그리기
      const spacing = this.cfg.BLOCK_SIZE;
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = Math.max(5, this.cfg.ROAD_WIDTH * scale);
      const minKx = Math.floor((this.carX - viewRadius - 24) / spacing);
      const maxKx = Math.ceil((this.carX + viewRadius + 24) / spacing);
      const minKz = Math.floor((this.carZ - viewRadius - 24) / spacing);
      const maxKz = Math.ceil((this.carZ + viewRadius + 24) / spacing);
      const minLineX = toMx(minKx * spacing - 24);
      const maxLineX = toMx(maxKx * spacing + 24);
      const minLineY = toMy(minKz * spacing - 24);
      const maxLineY = toMy(maxKz * spacing + 24);

      for (let kx = minKx; kx <= maxKx; kx += 1) {
        const mx = toMx(kx * spacing);
        ctx.beginPath();
        ctx.moveTo(mx, minLineY);
        ctx.lineTo(mx, maxLineY);
        ctx.stroke();
      }
      for (let kz = minKz; kz <= maxKz; kz += 1) {
        const my = toMy(kz * spacing);
        ctx.beginPath();
        ctx.moveTo(minLineX, my);
        ctx.lineTo(maxLineX, my);
        ctx.stroke();
      }

      // 사거리 신호 상태 표시 (NS 기준 색)
      this.intersections.forEach((inter) => {
        const mx = toMx(inter.x);
        const my = toMy(inter.z);
        if (mx < -10 || mx > w + 10 || my < -10 || my > h + 10) return;
        ctx.fillStyle =
          inter.nsSignal === 'STRAIGHT_LEFT' || inter.nsSignal === 'STRAIGHT'
            ? '#22c55e'
            : inter.nsSignal === 'LEFT'
              ? '#14b8a6'
              : inter.nsSignal === 'YELLOW'
                ? '#facc15'
                : '#ef4444';
        ctx.beginPath();
        ctx.arc(mx, my, 2.8, 0, Math.PI * 2);
        ctx.fill();
      });

      // 네비게이션 목표 사거리 강조 링
      if (this.navMission) {
        const mx = Math.max(8, Math.min(w - 8, toMx(this.navMission.intersection.x)));
        const my = Math.max(8, Math.min(h - 8, toMy(this.navMission.intersection.z)));
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(mx, my, 7 + Math.sin(this.simTime * 6) * 1.5, 0, Math.PI * 2);
        ctx.stroke();
      }

      // AI 차량 점
      ctx.fillStyle = '#94a3b8';
      this.aiCars.forEach((ai) => {
        const mx = toMx(ai.x);
        const my = toMy(ai.z);
        if (mx < 0 || mx > w || my < 0 || my > h) return;
        ctx.beginPath();
        ctx.arc(mx, my, 2.3, 0, Math.PI * 2);
        ctx.fill();
      });

      // 플레이어 차량 화살표 (미니맵 중앙 고정)
      ctx.save();
      ctx.translate(w * 0.5, h * 0.5);
      ctx.rotate(-this.carYaw);
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(0, -7);
      ctx.lineTo(4.8, 5.2);
      ctx.lineTo(0, 2.6);
      ctx.lineTo(-4.8, 5.2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    _nearestGridIndex(val) {
      return Math.round(val / this.cfg.BLOCK_SIZE);
    }

    _nearestGridCoord(val) {
      return Math.round(val / this.cfg.BLOCK_SIZE) * this.cfg.BLOCK_SIZE;
    }

    _nearestIndex(val) {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < this.gridCoords.length; i += 1) {
        const d = Math.abs(this.gridCoords[i] - val);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      return bestIdx;
    }

    _getDominantDirectionIndex(fwdX, fwdZ) {
      if (Math.abs(fwdZ) >= Math.abs(fwdX)) {
        return fwdZ <= 0 ? 0 : 2; // N : S
      }
      return fwdX >= 0 ? 1 : 3; // E : W
    }

    _getDominantDirection(fwdX, fwdZ) {
      return DIRECTIONS[this._getDominantDirectionIndex(fwdX, fwdZ)];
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
        return Number(global.localStorage.getItem(global.GAME_CONFIG.STORAGE_CITY_BEST_KEY)) || 0;
      } catch (err) {
        return 0;
      }
    }

    _saveBestScore(score) {
      try {
        global.localStorage.setItem(global.GAME_CONFIG.STORAGE_CITY_BEST_KEY, String(score));
      } catch (err) {
        // 무시
      }
    }

    dispose() {
      global.removeEventListener('resize', this._onResize);
      if (this.shared.lampLeftOnMat && this.shared.lampLeftOnMat.map) {
        this.shared.lampLeftOnMat.map.dispose();
      }
      if (this.shared.lampLeftOffMat && this.shared.lampLeftOffMat.map) {
        this.shared.lampLeftOffMat.map.dispose();
      }
      if (this.shared.buildingWindowTex) {
        this.shared.buildingWindowTex.dispose();
      }
      (this.shared.roadSignMats || []).forEach((mat) => {
        if (mat.map) mat.map.dispose();
        mat.dispose();
      });
      (this.shared.shopSignMats || []).forEach((mat) => mat.dispose());
      if (this.shared.tileYellowGeo) this.shared.tileYellowGeo.dispose();
      if (this.shared.tileWhiteGeo) this.shared.tileWhiteGeo.dispose();
      if (this.shared.yellowLineMat) this.shared.yellowLineMat.dispose();
      if (this.shared.whiteLineMat) this.shared.whiteLineMat.dispose();
      (this.shared.blockGeos || []).forEach((g) => g.dispose());
      (this.shared.blockMats || []).forEach((m) => m.dispose());
      if (this.shared.pedGeos) {
        Object.values(this.shared.pedGeos).forEach((g) => g.dispose());
      }
      if (this.shared.pedMats) {
        [
          ...(this.shared.pedMats.jackets || []),
          ...(this.shared.pedMats.pants || []),
          ...(this.shared.pedMats.skins || []),
          ...(this.shared.pedMats.hairs || []),
          this.shared.pedMats.shoe,
          this.shared.pedMats.bag
        ].forEach((m) => m && m.dispose());
      }
      Object.values(this.sidewalkMatCache || {}).forEach((mat) => {
        if (mat.map) mat.map.dispose();
        mat.dispose();
      });
      if (this.scene) {
        this.scene.clear();
      }
      if (this.renderer) {
        this.renderer.dispose();
      }
    }
  }

  global.CityDrivingGame = CityDrivingGame;
})(window);
