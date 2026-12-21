(function (global) {
  'use strict';

  const BUILDING_PALETTE = [
    0xdbeafe, 0xfef3c7, 0xe2e8f0, 0xfce7f3, 0xdcfce7, 0xe0e7ff, 0xfde68a, 0xcbd5e1
  ];
  const AI_CAR_COLORS = [0xef4444, 0xf59e0b, 0x10b981, 0x6366f1, 0xec4899, 0x475569];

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

  /**
   * 3D 일반 도심 사거리 정밀 주행 엔진
   * - 인도(연석/보도블록), 횡단보도, 4방향 신호등, 보행자, 신호 준수 AI 차량
   * - 0 km/h 완전 정차, 앞바퀴 조향(Bicycle) 물리, 좌회전/우회전 네비게이션 및 미니맵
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
      this.intersections = [];
      this.blockGroups = [];
      this.pedestrians = [];
      this.aiCars = [];
      this.shared = {};
      this.isMobile = Boolean(global.GAME_CONFIG && global.GAME_CONFIG.IS_MOBILE);
      this.isLightweight = Boolean(
        global.AssetManager && global.AssetManager.loadedQuality === 'fast'
      );
      this.minimapCounter = 0;

      this.playerCar = null;
      this.frontWheelPivots = [];
      this.brakeLightMat = null;
      this.leftBlinkerMat = null;
      this.rightBlinkerMat = null;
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
      this.lkaMode = this.lkaEnabled ? 'idle' : 'off';
      this.entryLaneContext = null;
      this.turnAssist = null;
      this.turnOverrideHoldTimer = 0;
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

      this._onResize = this._handleResize.bind(this);
      global.addEventListener('resize', this._onResize);
    }

    _initGridCoords() {
      const n = this.cfg.GRID_COUNT;
      const spacing = this.cfg.BLOCK_SIZE;
      const offset = ((n - 1) / 2) * spacing;
      this.gridCoords = [];
      for (let i = 0; i < n; i += 1) {
        this.gridCoords.push(i * spacing - offset);
      }
      this.minCoord = this.gridCoords[0];
      this.maxCoord = this.gridCoords[n - 1];
      this.worldBound = this.maxCoord + 22;
    }

    _initThree() {
      if (typeof global.THREE === 'undefined') {
        throw new Error('Three.js 라이브러리를 불러오지 못했습니다.');
      }
      const THREE = global.THREE;

      this.scene = new THREE.Scene();
      // 밝은 주간 도심 하늘색 (경량 모드에서는 가시거리 단축으로 GPU 부하 절감)
      this.scene.background = new THREE.Color(0x93c5fd);
      this.scene.fog = this.isLightweight
        ? new THREE.Fog(0xbfdbfe, 68, 175)
        : new THREE.Fog(0xbfdbfe, 130, 340);

      const width = this.container.clientWidth || global.innerWidth;
      const height = this.container.clientHeight || global.innerHeight;
      this.camera = new THREE.PerspectiveCamera(66, width / height, 0.1, this.isLightweight ? 190 : 380);
      this.camLookTarget = new THREE.Vector3(0, 1.4, -10);

      this.renderer = new THREE.WebGLRenderer({
        antialias: !this.isLightweight,
        powerPreference: 'high-performance'
      });
      this.renderer.setSize(width, height);
      this.renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, this.isLightweight ? 1.0 : 2));
      this.renderer.outputEncoding = THREE.sRGBEncoding;
      if (!this.isLightweight) {
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.12;
      } else {
        this.renderer.toneMapping = THREE.NoToneMapping;
      }
      this.container.innerHTML = '';
      this.container.appendChild(this.renderer.domElement);

      const hemiLight = new THREE.HemisphereLight(0xf8fafc, 0x64748b, 1.05);
      this.scene.add(hemiLight);

      const sunLight = new THREE.DirectionalLight(0xfffbeb, 1.05);
      sunLight.position.set(60, 110, 50);
      this.scene.add(sunLight);

      const fillLight = new THREE.DirectionalLight(0xbfdbfe, 0.45);
      fillLight.position.set(-55, 65, -45);
      this.scene.add(fillLight);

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
      this.sidewalkMatCache = {};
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
      const totalSpan = (this.maxCoord - this.minCoord) + 60;

      // 1. 기본 지면
      const baseGround = new THREE.Mesh(
        new THREE.PlaneGeometry(totalSpan + 160, totalSpan + 160),
        new THREE.MeshLambertMaterial({ color: 0x86efac })
      );
      baseGround.rotation.x = -Math.PI / 2;
      baseGround.position.y = -0.06;
      this.scene.add(baseGround);

      // 2. 아스팔트 도로망 (경량 모드에서는 Lambert 셰이더로 GPU 부하 절감)
      const assets = global.AssetManager;
      const nsAsphaltTex = assets ? assets.getTiledTexture('asphalt', 3, Math.round(totalSpan / 8)) : null;
      const ewAsphaltTex = assets ? assets.getTiledTexture('asphalt', Math.round(totalSpan / 8), 3) : null;
      const makeRoadMat = (tex) => {
        if (!tex) return new THREE.MeshLambertMaterial({ color: 0x334155 });
        return this.isLightweight
          ? new THREE.MeshLambertMaterial({ map: tex })
          : new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, metalness: 0.05 });
      };
      const nsAsphaltMat = makeRoadMat(nsAsphaltTex);
      const ewAsphaltMat = makeRoadMat(ewAsphaltTex);
      const yellowLineMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
      const whiteLineMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });

      this.gridCoords.forEach((coord) => {
        // 남북(NS) 도로
        const nsRoad = new THREE.Mesh(new THREE.PlaneGeometry(roadW, totalSpan), nsAsphaltMat);
        nsRoad.rotation.x = -Math.PI / 2;
        nsRoad.position.set(coord, 0.0, 0);
        this.scene.add(nsRoad);

        // 동서(EW) 도로
        const ewRoad = new THREE.Mesh(new THREE.PlaneGeometry(totalSpan, roadW), ewAsphaltMat);
        ewRoad.rotation.x = -Math.PI / 2;
        ewRoad.position.set(0, 0.005, coord);
        this.scene.add(ewRoad);
      });

      // 3. 차선(중앙 황색 복선 + 백색 점선) InstancedMesh 일괄 배칭 (드로우콜 1,600개 -> 2개!)
      const segLen = this.cfg.BLOCK_SIZE - roadW - 14;
      const centerGeo = new THREE.PlaneGeometry(0.22, segLen);
      centerGeo.rotateX(-Math.PI / 2);
      const dashGeo = new THREE.PlaneGeometry(0.18, 3.6);
      dashGeo.rotateX(-Math.PI / 2);

      const nGrid = this.gridCoords.length;
      const maxCenters = nGrid * (nGrid - 1) * 4 + 8;
      const centerInst = new THREE.InstancedMesh(centerGeo, yellowLineMat, maxCenters);

      const dashSteps = Math.floor((segLen - 6) / 7) + 2;
      const maxDashes = nGrid * (nGrid - 1) * 4 * dashSteps + 16;
      const dashInst = new THREE.InstancedMesh(dashGeo, whiteLineMat, maxDashes);

      const dummy = new THREE.Object3D();
      let cIdx = 0;
      let dIdx = 0;

      for (let i = 0; i < nGrid; i += 1) {
        const roadCoord = this.gridCoords[i];

        for (let j = 0; j < nGrid - 1; j += 1) {
          const mid = (this.gridCoords[j] + this.gridCoords[j + 1]) / 2;

          // NS 도로 중앙 황색 복선
          [-0.16, 0.16].forEach((off) => {
            dummy.position.set(roadCoord + off, 0.02, mid);
            dummy.rotation.set(0, 0, 0);
            dummy.updateMatrix();
            centerInst.setMatrixAt(cIdx++, dummy.matrix);
          });

          // EW 도로 중앙 황색 복선
          [-0.16, 0.16].forEach((off) => {
            dummy.position.set(mid, 0.02, roadCoord + off);
            dummy.rotation.set(0, Math.PI / 2, 0);
            dummy.updateMatrix();
            centerInst.setMatrixAt(cIdx++, dummy.matrix);
          });

          // 편도 2차선 구분 점선
          for (let d = -segLen / 2 + 3; d <= segLen / 2 - 3; d += 7) {
            [-this.cfg.LANE_WIDTH, this.cfg.LANE_WIDTH].forEach((laneOff) => {
              dummy.position.set(roadCoord + laneOff, 0.02, mid + d);
              dummy.rotation.set(0, 0, 0);
              dummy.updateMatrix();
              dashInst.setMatrixAt(dIdx++, dummy.matrix);

              dummy.position.set(mid + d, 0.02, roadCoord + laneOff);
              dummy.rotation.set(0, Math.PI / 2, 0);
              dummy.updateMatrix();
              dashInst.setMatrixAt(dIdx++, dummy.matrix);
            });
          }
        }
      }
      centerInst.count = cIdx;
      centerInst.instanceMatrix.needsUpdate = true;
      dashInst.count = dIdx;
      dashInst.instanceMatrix.needsUpdate = true;
      this.scene.add(centerInst, dashInst);

      // 4. 사거리(횡단보도, 정지선, 4방향 신호등, 보행자) 생성
      this._buildIntersections(halfRoad, whiteLineMat);

      // 5. 인도(경계석+보도블록), 가로수, 가로등, 도심 상가/건물 블록 생성
      this._buildBlocksAndSidewalks(halfRoad);
    }

    _buildIntersections(halfRoad, whiteLineMat) {
      const THREE = global.THREE;
      const stripeGeo = new THREE.PlaneGeometry(0.85, 3.4);
      stripeGeo.rotateX(-Math.PI / 2);
      const stopLineGeo = new THREE.PlaneGeometry(halfRoad - 1.0, 0.55);
      stopLineGeo.rotateX(-Math.PI / 2);

      const nGrid = this.gridCoords.length;
      const stripeSteps = Math.floor((halfRoad * 2 - 2.8) / 1.8) + 2;
      const maxStripes = nGrid * nGrid * 4 * stripeSteps + 32;
      const stripeInst = new THREE.InstancedMesh(stripeGeo, whiteLineMat, maxStripes);
      const stopInst = new THREE.InstancedMesh(stopLineGeo, whiteLineMat, nGrid * nGrid * 4 + 16);

      const dummy = new THREE.Object3D();
      let sIdx = 0;
      let stIdx = 0;

      const splitHalf =
        this.cfg.STRAIGHT_SEC + this.cfg.YELLOW_SEC + this.cfg.LEFT_SEC + this.cfg.YELLOW_SEC + this.cfg.ALL_RED_SEC;
      const simulHalf = this.cfg.SIMUL_SEC + this.cfg.YELLOW_SEC + this.cfg.ALL_RED_SEC;

      for (let ix = 0; ix < nGrid; ix += 1) {
        for (let iz = 0; iz < nGrid; iz += 1) {
          const cx = this.gridCoords[ix];
          const cz = this.gridCoords[iz];

          // 4면 횡단보도 InstancedMesh 배칭 (3,500개+ -> 1개 드로우콜!)
          for (let s = -halfRoad + 1.4; s <= halfRoad - 1.4; s += 1.8) {
            [cz - halfRoad - 2.2, cz + halfRoad + 2.2].forEach((zPos) => {
              dummy.position.set(cx + s, 0.025, zPos);
              dummy.rotation.set(0, 0, 0);
              dummy.updateMatrix();
              stripeInst.setMatrixAt(sIdx++, dummy.matrix);
            });
            [cx - halfRoad - 2.2, cx + halfRoad + 2.2].forEach((xPos) => {
              dummy.position.set(xPos, 0.025, cz + s);
              dummy.rotation.set(0, Math.PI / 2, 0);
              dummy.updateMatrix();
              stripeInst.setMatrixAt(sIdx++, dummy.matrix);
            });
          }

          // 우측 통행 기준 4개 진입 정지선 InstancedMesh 배칭
          const stopOffset = halfRoad + 4.8;
          [
            { x: cx + halfRoad / 2, z: cz + stopOffset, r: 0 },
            { x: cx - halfRoad / 2, z: cz - stopOffset, r: 0 },
            { x: cx - stopOffset, z: cz + halfRoad / 2, r: Math.PI / 2 },
            { x: cx + stopOffset, z: cz - halfRoad / 2, r: Math.PI / 2 }
          ].forEach((st) => {
            dummy.position.set(st.x, 0.028, st.z);
            dummy.rotation.set(0, st.r, 0);
            dummy.updateMatrix();
            stopInst.setMatrixAt(stIdx++, dummy.matrix);
          });

          // 4방향 한국형 4구 신호등 (거리 컬링용 그룹으로 묶어 배치)
          const lightContainer = new THREE.Group();
          this.scene.add(lightContainer);
          const lights = {
            NS: [],
            EW: []
          };

          lights.NS.push(this._createTrafficLight(cx + halfRoad + 1.4, cz - halfRoad - 1.5, 0, lightContainer));
          lights.NS.push(this._createTrafficLight(cx - halfRoad - 1.4, cz + halfRoad + 1.5, Math.PI, lightContainer));
          lights.EW.push(this._createTrafficLight(cx + halfRoad + 1.5, cz + halfRoad + 1.4, -Math.PI / 2, lightContainer));
          lights.EW.push(this._createTrafficLight(cx - halfRoad - 1.5, cz - halfRoad - 1.4, Math.PI / 2, lightContainer));

          // 보행자 2명 (남북 횡단보도 1명, 동서 횡단보도 1명)
          const pedA = this._createPedestrian(cx, cz - halfRoad - 2.2, 'EW_WALK');
          const pedB = this._createPedestrian(cx + halfRoad + 2.2, cz, 'NS_WALK');
          this.pedestrians.push(pedA, pedB);

          // 교차로마다 분리신호(직진/좌회전 별도)와 직좌 동시신호를 교차 배치
          const signalPattern = (ix + iz) % 2 === 0 ? 'SPLIT' : 'SIMUL';
          const cycleLen = (signalPattern === 'SPLIT' ? splitHalf : simulHalf) * 2;

          const intersection = {
            id: `${ix}_${iz}`,
            ix,
            iz,
            x: cx,
            z: cz,
            signalPattern,
            phaseOffset: ((ix * 7 + iz * 11) % cycleLen),
            nsSignal: 'RED',
            ewSignal: 'RED',
            lightContainer,
            lights,
            pedA,
            pedB
          };
          this.intersections.push(intersection);
        }
      }

      stripeInst.count = sIdx;
      stripeInst.instanceMatrix.needsUpdate = true;
      stopInst.count = stIdx;
      stopInst.instanceMatrix.needsUpdate = true;
      this.scene.add(stripeInst, stopInst);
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

    _createPedestrian(baseX, baseZ, walkType) {
      const THREE = global.THREE;
      const root = new THREE.Group();
      const bodyPivot = new THREE.Group();
      root.add(bodyPivot);

      const jacketPalette = [0x1e3a8a, 0x9f1239, 0xb45309, 0x065f46, 0x334155, 0x4338ca, 0xd6d3d1];
      const pantsPalette = [0x1e293b, 0x334155, 0x1d4ed8, 0x44403c, 0x0f172a];
      const skinPalette = [0xf6d0b1, 0xf1c27d, 0xe8b896];
      const hairPalette = [0x18181b, 0x292524, 0x451a03];

      const jacketMat = new THREE.MeshStandardMaterial({
        color: jacketPalette[Math.floor(Math.random() * jacketPalette.length)],
        roughness: 0.82,
        metalness: 0.05
      });
      const pantsMat = new THREE.MeshStandardMaterial({
        color: pantsPalette[Math.floor(Math.random() * pantsPalette.length)],
        roughness: 0.88,
        metalness: 0.02
      });
      const skinMat = new THREE.MeshStandardMaterial({
        color: skinPalette[Math.floor(Math.random() * skinPalette.length)],
        roughness: 0.72,
        metalness: 0.02
      });
      const hairMat = new THREE.MeshStandardMaterial({
        color: hairPalette[Math.floor(Math.random() * hairPalette.length)],
        roughness: 0.9,
        metalness: 0.05
      });
      const shoeMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.75 });
      const bagMat = new THREE.MeshStandardMaterial({ color: 0x3f3f46, roughness: 0.8 });

      // 1. 좌/우 다리 (고관절 피벗 기준 보행 스윙)
      const createLeg = (sideX) => {
        const hip = new THREE.Group();
        hip.position.set(sideX, 0.84, 0);

        const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.072, 0.42, 8), pantsMat);
        thigh.position.y = -0.21;
        hip.add(thigh);

        const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.054, 0.38, 8), pantsMat);
        calf.position.y = -0.60;
        hip.add(calf);

        // 신발 (+Z 방향이 보행자 정면)
        const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.085, 0.24), shoeMat);
        shoe.position.set(0, -0.80, 0.045);
        hip.add(shoe);

        return hip;
      };

      const leftLeg = createLeg(-0.11);
      const rightLeg = createLeg(0.11);
      bodyPivot.add(leftLeg, rightLeg);

      // 2. 골반 + 상체 재킷
      const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.165, 0.14, 10), pantsMat);
      pelvis.scale.set(1.15, 1, 0.75);
      pelvis.position.y = 0.88;
      bodyPivot.add(pelvis);

      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.165, 0.50, 10), jacketMat);
      torso.scale.set(1.12, 1, 0.68);
      torso.position.y = 1.18;
      bodyPivot.add(torso);

      // 일부 보행자에 백팩 추가 (도심 일상감 강화)
      if (Math.random() > 0.45) {
        const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.15), bagMat);
        backpack.position.set(0, 1.19, -0.17);
        bodyPivot.add(backpack);
      }

      // 3. 좌/우 팔 (어깨 피벗 기준 반대 위상 스윙)
      const createArm = (sideX) => {
        const shoulder = new THREE.Group();
        shoulder.position.set(sideX, 1.38, 0);

        const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.05, 0.28, 8), jacketMat);
        upperArm.position.y = -0.14;
        shoulder.add(upperArm);

        const foreArm = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.04, 0.24, 8), jacketMat);
        foreArm.position.y = -0.39;
        shoulder.add(foreArm);

        const hand = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 6), skinMat);
        hand.position.y = -0.53;
        shoulder.add(hand);

        return shoulder;
      };

      const leftArm = createArm(-0.27);
      const rightArm = createArm(0.27);
      bodyPivot.add(leftArm, rightArm);

      // 4. 목 + 구형 머리 + 헤어캡
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.064, 0.10, 8), skinMat);
      neck.position.y = 1.47;
      bodyPivot.add(neck);

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 12, 10), skinMat);
      head.scale.set(0.92, 1.06, 0.98);
      head.position.y = 1.62;
      bodyPivot.add(head);

      const hairCap = new THREE.Mesh(
        new THREE.SphereGeometry(0.142, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62),
        hairMat
      );
      hairCap.scale.set(0.94, 1.05, 1.0);
      hairCap.position.set(0, 1.63, -0.015);
      bodyPivot.add(hairCap);

      // 키 다양성 (1.62m ~ 1.80m)
      const heightScale = 0.94 + Math.random() * 0.12;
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
        progress: -1, // -1(한쪽 인도) ~ +1(반대쪽 인도)
        dir: 1,
        walkCycle: Math.random() * Math.PI * 2,
        speed: 0.16 + Math.random() * 0.06
      };
    }

    _buildBlocksAndSidewalks(halfRoad) {
      const THREE = global.THREE;
      const assets = global.AssetManager;
      const curbEdgeMat = new THREE.MeshLambertMaterial({ color: 0x94a3b8 });
      const trunkMat = new THREE.MeshLambertMaterial({ color: 0x78350f });
      const foliageMat = new THREE.MeshLambertMaterial({ color: 0x15803d });

      const trunkGeo = new THREE.CylinderGeometry(0.22, 0.28, 2.2, 6);
      const foliageGeo = new THREE.DodecahedronGeometry(1.45, 0);
      const buildingKeys = ['building_01', 'building_02', 'building_03', 'building_04', 'building_05'];
      const treeKeys = ['tree_01', 'tree_02'];
      const hasCustomBuildings = assets && assets.hasModel('building_01');
      const hasCustomTrees = assets && assets.hasModel('tree_01');
      const hasCustomLamp = assets && assets.hasModel('street_lamp');

      // 격자 안쪽 및 외곽 블록 좌표 범위 생성
      const ranges = [];
      const outerPad = 32;
      ranges.push([this.minCoord - halfRoad - outerPad, this.minCoord - halfRoad]);
      for (let i = 0; i < this.gridCoords.length - 1; i += 1) {
        ranges.push([this.gridCoords[i] + halfRoad, this.gridCoords[i + 1] - halfRoad]);
      }
      ranges.push([this.maxCoord + halfRoad, this.maxCoord + halfRoad + outerPad]);

      const curbH = this.cfg.CURB_HEIGHT;
      const swW = this.cfg.SIDEWALK_WIDTH;

      ranges.forEach(([x0, x1], bxIdx) => {
        ranges.forEach(([z0, z1], bzIdx) => {
          const w = x1 - x0;
          const d = z1 - z0;
          if (w < 6 || d < 6) return;

          const cx = (x0 + x1) / 2;
          const cz = (z0 + z1) / 2;

          // 블록 단위 거리 컬링용 그룹 (인도/건물/가로수/가로등 일괄 숨김·표시)
          const blockGroup = new THREE.Group();
          this.scene.add(blockGroup);
          this.blockGroups.push({ cx, cz, group: blockGroup });

          // 단차가 있는 보도블록 인도 + 경계석 (반복 크기별 재질 캐싱, 경량 모드 Lambert)
          const repX = Math.max(2, Math.round(w / 5));
          const repZ = Math.max(2, Math.round(d / 5));
          const swKey = `${repX}_${repZ}`;
          if (!this.sidewalkMatCache[swKey]) {
            const swTex = assets ? assets.getTiledTexture('sidewalk', repX, repZ) : null;
            if (swTex) {
              this.sidewalkMatCache[swKey] = this.isLightweight
                ? new THREE.MeshLambertMaterial({ map: swTex })
                : new THREE.MeshStandardMaterial({ map: swTex, roughness: 0.9, metalness: 0.04 });
            } else {
              this.sidewalkMatCache[swKey] = new THREE.MeshLambertMaterial({ color: 0xcbd5e1 });
            }
          }
          const sidewalkMat = this.sidewalkMatCache[swKey];

          const sidewalk = new THREE.Mesh(new THREE.BoxGeometry(w, curbH, d), sidewalkMat);
          sidewalk.position.set(cx, curbH / 2, cz);
          blockGroup.add(sidewalk);

          const curbTrim = new THREE.Mesh(
            new THREE.BoxGeometry(w + 0.08, curbH * 0.45, d + 0.08),
            curbEdgeMat
          );
          curbTrim.position.set(cx, curbH * 0.23, cz);
          blockGroup.add(curbTrim);

          // 인도 가장자리 가로수 & 가로등 배치 (차도 시야를 가리지 않도록 충분한 간격 유지)
          const inset = 3.5;
          if (w > 34 && d > 34) {
            const treePositions = this.isMobile
              ? [
                  [x0 + inset, cz - 14],
                  [x1 - inset, cz + 14]
                ]
              : [
                  [x0 + inset, cz - 14],
                  [x1 - inset, cz + 14],
                  [cx - 14, z0 + inset],
                  [cx + 14, z1 - inset]
                ];
            treePositions.forEach(([tx, tz], tIdx) => {
              const tKey = treeKeys[(bxIdx + bzIdx + tIdx) % treeKeys.length];
              const customTree = hasCustomTrees ? assets.cloneModel(tKey) : null;
              if (customTree) {
                customTree.position.set(tx, curbH, tz);
                customTree.rotation.y = ((bxIdx * 3 + tIdx) % 4) * (Math.PI / 2);
                blockGroup.add(customTree);
              } else {
                const tree = new THREE.Group();
                const trunk = new THREE.Mesh(trunkGeo, trunkMat);
                trunk.position.y = 1.1;
                tree.add(trunk);
                const foliage = new THREE.Mesh(foliageGeo, foliageMat);
                foliage.position.y = 3.0;
                tree.add(foliage);
                tree.position.set(tx, curbH, tz);
                blockGroup.add(tree);
              }
            });

            // 가로등 (인도에서 차도 방향으로 +Z 팔이 뻗도록 회전 배치)
            if (hasCustomLamp) {
              const lampSpecs = this.isMobile
                ? [
                    { x: x0 + 1.8, z: cz + 14, rotY: -Math.PI / 2 },
                    { x: x1 - 1.8, z: cz - 14, rotY: Math.PI / 2 }
                  ]
                : [
                    { x: x0 + 1.8, z: cz + 14, rotY: -Math.PI / 2 },
                    { x: x1 - 1.8, z: cz - 14, rotY: Math.PI / 2 },
                    { x: cx + 14, z: z0 + 1.8, rotY: Math.PI },
                    { x: cx - 14, z: z1 - 1.8, rotY: 0 }
                  ];
              lampSpecs.forEach((ls) => {
                const lamp = assets.cloneModel('street_lamp');
                if (lamp) {
                  lamp.position.set(ls.x, curbH, ls.z);
                  lamp.rotation.y = ls.rotY;
                  blockGroup.add(lamp);
                }
              });
            }
          }

          // 인도 안쪽 도심 공원 또는 상가/빌딩 배치 (8x8 대형 맵 다양성 및 60fps 최적화)
          const innerW = w - swW * 2;
          const innerD = d - swW * 2;
          const isParkBlock =
            w > 40 && d > 40 && (bxIdx + bzIdx * 2) % 5 === 2;

          if (isParkBlock && innerW > 20 && innerD > 20) {
            const lawn = new THREE.Mesh(
              new THREE.BoxGeometry(innerW - 2, 0.08, innerD - 2),
              new THREE.MeshLambertMaterial({ color: 0x4ade80 })
            );
            lawn.position.set(cx, curbH + 0.04, cz);
            blockGroup.add(lawn);

            // 공원 중앙 분수대/광장 원형 패드 + 주변 나무
            const plaza = new THREE.Mesh(
              new THREE.CylinderGeometry(7.5, 7.8, 0.14, 16),
              new THREE.MeshLambertMaterial({ color: 0xe2e8f0 })
            );
            plaza.position.set(cx, curbH + 0.09, cz);
            blockGroup.add(plaza);

            const parkTreePts = [
              [cx - 16, cz - 16],
              [cx + 16, cz - 16],
              [cx - 16, cz + 16],
              [cx + 16, cz + 16]
            ];
            parkTreePts.forEach(([ptx, ptz], pIdx) => {
              const tKey = treeKeys[(bxIdx + pIdx) % treeKeys.length];
              const pt = hasCustomTrees ? assets.cloneModel(tKey) : null;
              if (pt) {
                pt.position.set(ptx, curbH + 0.08, ptz);
                blockGroup.add(pt);
              }
            });
          } else if (innerW > 8 && innerD > 8) {
            // 대형 맵(8x8)에서 60fps 유지하도록 모바일은 블록당 1채, PC는 1~2채 배치
            const isLargeInner = innerW > 42 && innerD > 42;
            const subCols = !this.isMobile && isLargeInner && (bxIdx + bzIdx) % 2 === 0 ? 2 : 1;
            const subRows = !this.isMobile && isLargeInner && (bxIdx + bzIdx) % 2 === 1 ? 2 : 1;
            const cellW = innerW / subCols;
            const cellD = innerD / subRows;

            for (let sc = 0; sc < subCols; sc += 1) {
              for (let sr = 0; sr < subRows; sr += 1) {
                const seed = (bxIdx * 17 + bzIdx * 31 + sc * 7 + sr * 13) % 97;
                const bx = (x0 + swW) + (sc + 0.5) * cellW;
                const bz = (z0 + swW) + (sr + 0.5) * cellD;

                const bKey = buildingKeys[seed % buildingKeys.length];
                const customBld = hasCustomBuildings ? assets.cloneModel(bKey) : null;
                if (customBld) {
                  customBld.position.set(bx, curbH, bz);
                  customBld.rotation.y = (seed % 4) * (Math.PI / 2);
                  // 단독 빌딩 블록은 1.25배 스케일로 웅장한 랜드마크 구성
                  if (subCols === 1 && subRows === 1 && isLargeInner) {
                    customBld.scale.setScalar(1.25);
                  }
                  blockGroup.add(customBld);
                } else {
                  const bW = cellW * (0.65 + (seed % 5) * 0.04);
                  const bD = cellD * (0.65 + ((seed + 2) % 5) * 0.04);
                  const bH = 11 + (seed % 6) * 4.5;
                  const color = BUILDING_PALETTE[seed % BUILDING_PALETTE.length];

                  // 초경량 단일 메시 + 공유 유리창 패턴 텍스처로 도심 빌딩 디테일과 60fps 동시 확보
                  const building = new THREE.Mesh(
                    new THREE.BoxGeometry(bW, bH, bD),
                    new THREE.MeshLambertMaterial({
                      color,
                      map: this.shared.buildingWindowTex
                    })
                  );
                  building.position.set(bx, curbH + bH / 2, bz);
                  blockGroup.add(building);
                }
              }
            }
          }
        });
      });
    }

    _buildPlayerCar() {
      const THREE = global.THREE;
      const assets = global.AssetManager;
      const car = new THREE.Group();

      this.brakeLightMat = new THREE.MeshBasicMaterial({ color: 0x7f1d1d });
      this.leftBlinkerMat = new THREE.MeshBasicMaterial({ color: 0x78350f });
      this.rightBlinkerMat = new THREE.MeshBasicMaterial({ color: 0x78350f });
      this.frontWheelPivots = [];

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

      const laneOffset = this.cfg.LANE_WIDTH * 1.45; // 넓은 우측 2차선 중앙
      const n = this.cfg.GRID_COUNT;
      const spawnConfigs = [];
      for (let idx = 0; idx < 16; idx += 1) {
        spawnConfigs.push({
          ix: (idx * 3 + 1) % n,
          iz: (idx * 2 + 1) % n,
          dirIdx: idx % 4
        });
      }

      const assets = global.AssetManager;
      const aiKeys = ['ai_car_01', 'ai_car_02', 'ai_car_03'];

      spawnConfigs.forEach((sc, idx) => {
        const dir = DIRECTIONS[sc.dirIdx];
        const car = new THREE.Group();
        const customAi = assets ? assets.cloneModel(aiKeys[idx % aiKeys.length]) : null;

        if (customAi) {
          car.add(customAi);
        } else {
          const color = AI_CAR_COLORS[idx % AI_CAR_COLORS.length];
          const body = new THREE.Mesh(
            new THREE.BoxGeometry(1.85, 0.65, 3.9),
            new THREE.MeshLambertMaterial({ color })
          );
          body.position.y = 0.6;
          car.add(body);

          const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 1.9), this.shared.glassMat);
          cabin.position.y = 1.15;
          car.add(cabin);

          [
            [-0.94, 0.38, -1.2],
            [0.94, 0.38, -1.2],
            [-0.94, 0.38, 1.2],
            [0.94, 0.38, 1.2]
          ].forEach((p) => {
            const w = new THREE.Mesh(this.shared.wheelGeo, this.shared.wheelMat);
            w.position.set(p[0], p[1], p[2]);
            car.add(w);
          });
        }

        // 우측 통행 차선 오프셋 계산: rightVec = (-dz, dx)
        const rx = -dir.dz;
        const rz = dir.dx;
        const startX = this.gridCoords[sc.ix] + rx * laneOffset + dir.dx * 22;
        const startZ = this.gridCoords[sc.iz] + rz * laneOffset + dir.dz * 22;

        car.position.set(startX, 0, startZ);
        car.rotation.y = dir.yaw;
        this.scene.add(car);

        this.aiCars.push({
          mesh: car,
          dirIdx: sc.dirIdx,
          speed: 7.5 + (idx % 3) * 1.4,
          targetSpeed: 7.5 + (idx % 3) * 1.4,
          x: startX,
          z: startZ
        });
      });
    }

    _resetPlayerPose() {
      // 초대형 8x8 도심 중앙부 사거리 접근 도로 우측 1차선에 배치
      const midIdx = Math.floor(this.cfg.GRID_COUNT / 2);
      const startIx = Math.max(1, midIdx - 1);
      const startIz = Math.min(this.cfg.GRID_COUNT - 1, midIdx);
      this.carX = this.gridCoords[startIx] + this.cfg.LANE_WIDTH * 0.55;
      this.carZ = this.gridCoords[startIz] - 28;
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

      this._assignNextMission(startIx, startIz - 1, 0);
    }

    _assignNextMission(targetIx, targetIz, approachDirIdx) {
      const targetInter = this.intersections.find((it) => it.ix === targetIx && it.iz === targetIz);
      if (!targetInter) return;

      // 격자 내부로 이어지는 가능한 회전(좌회전, 우회전, 직진) 후보 계산
      const candidates = [
        { type: 'LEFT', label: '좌회전', icon: '⬅️', exitDirIdx: (approachDirIdx + 3) % 4 },
        { type: 'RIGHT', label: '우회전', icon: '➡️', exitDirIdx: (approachDirIdx + 1) % 4 },
        { type: 'STRAIGHT', label: '직진', icon: '⬆️', exitDirIdx: approachDirIdx }
      ].filter((c) => {
        const d = DIRECTIONS[c.exitDirIdx];
        const nextIx = targetIx + d.dx;
        const nextIz = targetIz + d.dz;
        return nextIx >= 0 && nextIx < this.cfg.GRID_COUNT && nextIz >= 0 && nextIz < this.cfg.GRID_COUNT;
      });

      // 좌회전/우회전을 우선적으로 자주 배정하여 정밀 회전 연습 강화
      const turnCandidates = candidates.filter((c) => c.type !== 'STRAIGHT');
      const pool = turnCandidates.length > 0 && Math.random() < 0.78 ? turnCandidates : candidates;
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
        nextIx: targetIx + exitDir.dx,
        nextIz: targetIz + exitDir.dz,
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

      this._spawnAiCars();
      this._resetPlayerPose();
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

      this._updateTrafficLights();
      this._updateDistanceCulling();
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
        const targetMax = input.autoAccel ? this.cfg.AUTO_CRUISE_SPEED : this.cfg.MAX_SPEED;
        if (this.speed < targetMax) {
          // 계기판 30 km/h 까지는 경쾌하게 출발하고, 30 km/h 이후에는 기존 부드러운 가속 곡선 유지
          const speedKmh = Math.max(0, this.speed) * 3.6;
          const launchLimitKmh = this.cfg.LAUNCH_SPEED_KMH || 30;
          const launchAccel = this.cfg.LAUNCH_ACCEL_RATE || this.cfg.ACCEL_RATE;
          let effectiveAccelRate = this.cfg.ACCEL_RATE;
          if (speedKmh < launchLimitKmh) {
            const blendStartKmh = Math.max(0, launchLimitKmh - 6);
            const blend = speedKmh <= blendStartKmh
              ? 0
              : (speedKmh - blendStartKmh) / (launchLimitKmh - blendStartKmh);
            effectiveAccelRate = launchAccel * (1 - blend) + this.cfg.ACCEL_RATE * blend;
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

      this.speed = Math.max(this.cfg.REVERSE_MAX_SPEED, Math.min(this.cfg.MAX_SPEED, this.speed));

      // 2. 미세 조향 비선형 곡선 + 차선 이탈 방지(LKA) / 동일 차선 회전 보조 + Bicycle 모델 회전
      const rawSteer = Math.max(-1, Math.min(1, input.steer || 0));
      const shapedSteer = Math.sign(rawSteer) * Math.pow(Math.abs(rawSteer), this.cfg.STEER_CURVE_POWER);

      // 고속일수록 최대 조향각을 살짝 줄여 직진 안정성 확보, 저속에서는 풀락 90도 회전
      const speedNorm = Math.min(1, Math.abs(this.speed) / this.cfg.MAX_SPEED);
      const maxAngle = this.cfg.MAX_WHEEL_ANGLE_RAD * (1 - speedNorm * 0.32);
      const manualWheelAngle = shapedSteer * maxAngle;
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

      // 앞바퀴 시각 회전 (정차 중에도 바퀴 각도 확인 가능)
      for (let i = 0; i < this.frontWheelPivots.length; i += 1) {
        this.frontWheelPivots[i].rotation.y = -this.currentWheelAngle;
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

      // 4. 차량 시각 갱신 (브레이크등 + 회전 방향지시등)
      this.playerCar.position.set(this.carX, 0, this.carZ);
      this.playerCar.rotation.y = this.carYaw;
      this.playerCar.rotation.z = -this.currentWheelAngle * Math.min(1, Math.abs(this.speed) / 14) * 0.08;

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
      if (!this.isLightweight || this.minimapCounter % 4 === 0) {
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
      const nearIx = this._nearestIndex(this.carX);
      const nearIz = this._nearestIndex(this.carZ);
      const nearX = this.gridCoords[nearIx];
      const nearZ = this.gridCoords[nearIz];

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
      const nextIx = inter.ix + exitDir.dx;
      const nextIz = inter.iz + exitDir.dz;
      if (
        nextIx < 0 ||
        nextIx >= this.cfg.GRID_COUNT ||
        nextIz < 0 ||
        nextIz >= this.cfg.GRID_COUNT
      ) {
        return null;
      }

      const appDir = DIRECTIONS[approachDirIdx];
      const halfRoad = this.cfg.ROAD_WIDTH / 2;
      const rxIn = -appDir.dz;
      const rzIn = appDir.dx;
      const rxOut = -exitDir.dz;
      const rzOut = exitDir.dx;

      // 좌회전은 교차로 중심을 지나는 완만한 아크, 우회전은 모서리 경계석을 피해 바깥 반경 확보
      const tangentDist = type === 'LEFT'
        ? Math.max(8.5, halfRoad - 1.2)
        : Math.max(halfRoad + 2.2, laneOffset + 5.2);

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
          this._applyLightVisual(inter.lights.NS, ns);
        }
        if (inter.ewSignal !== ew) {
          inter.ewSignal = ew;
          this._applyLightVisual(inter.lights.EW, ew);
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
      const blockRadiusSq = this.isLightweight ? 145 * 145 : 320 * 320;
      const lightRadiusSq = this.isLightweight ? 130 * 130 : 280 * 280;

      for (let i = 0; i < this.blockGroups.length; i += 1) {
        const b = this.blockGroups[i];
        const dx = b.cx - this.carX;
        const dz = b.cz - this.carZ;
        b.group.visible = dx * dx + dz * dz < blockRadiusSq;
      }

      for (let i = 0; i < this.intersections.length; i += 1) {
        const inter = this.intersections[i];
        const dx = inter.x - this.carX;
        const dz = inter.z - this.carZ;
        if (inter.lightContainer) {
          inter.lightContainer.visible = dx * dx + dz * dz < lightRadiusSq;
        }
      }
    }

    _updatePedestrians(dt) {
      const span = this.cfg.ROAD_WIDTH / 2 + 1.4;
      const pedRadiusSq = this.isLightweight ? 115 * 115 : 190 * 190;
      for (let i = 0; i < this.intersections.length; i += 1) {
        const inter = this.intersections[i];
        // 8x8 대형 맵 60fps 유지: 플레이어 반경 이내 교차로 보행자만 갱신/표시
        const distSq =
          (inter.x - this.carX) * (inter.x - this.carX) +
          (inter.z - this.carZ) * (inter.z - this.carZ);
        const visible = distSq < pedRadiusSq;
        inter.pedA.mesh.visible = visible;
        inter.pedB.mesh.visible = visible;
        if (!visible) continue;

        // 북/남 횡단보도(EW 이동)는 NS 차량이 RED일 때 횡단
        this._stepPedestrian(inter.pedA, inter.nsSignal === 'RED', span, dt);
        // 동/서 횡단보도(NS 이동)는 EW 차량이 RED일 때 횡단
        this._stepPedestrian(inter.pedB, inter.ewSignal === 'RED', span, dt);
      }
    }

    _stepPedestrian(ped, canWalk, span, dt) {
      const isInRoad = Math.abs(ped.progress) < 0.88;
      const isWalking = canWalk || isInRoad;

      if (isWalking) {
        ped.progress += ped.dir * ped.speed * dt;
        if (ped.progress >= 1) {
          ped.progress = 1;
          ped.dir = -1;
        } else if (ped.progress <= -1) {
          ped.progress = -1;
          ped.dir = 1;
        }

        // 자연스러운 좌/우 다리·팔 교차 보행 사이클
        ped.walkCycle += dt * 7.4;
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

    _updateAiCars(dt) {
      const halfRoad = this.cfg.ROAD_WIDTH / 2;
      const laneOffset = this.cfg.LANE_WIDTH * 1.45;

      for (let i = 0; i < this.aiCars.length; i += 1) {
        const ai = this.aiCars[i];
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

        // 격자 끝 교차로 도달 시 텔레포트 없이 중심선에서 자연스럽게 내부 방향으로 회전 순환
        const nearestIx = this._nearestIndex(ai.x);
        const nearestIz = this._nearestIndex(ai.z);
        const nearX = this.gridCoords[nearestIx];
        const nearZ = this.gridCoords[nearestIz];
        const atOuterEdge =
          (nearestIx === 0 && dir.dx < 0) ||
          (nearestIx === this.cfg.GRID_COUNT - 1 && dir.dx > 0) ||
          (nearestIz === 0 && dir.dz < 0) ||
          (nearestIz === this.cfg.GRID_COUNT - 1 && dir.dz > 0);
        const passedCenter =
          (dir.dx > 0 && ai.x >= nearX) ||
          (dir.dx < 0 && ai.x <= nearX) ||
          (dir.dz > 0 && ai.z >= nearZ) ||
          (dir.dz < 0 && ai.z <= nearZ);

        if ((atOuterEdge && passedCenter) || Math.abs(ai.x) > this.maxCoord + 8 || Math.abs(ai.z) > this.maxCoord + 8) {
          const turnOptions = [0, 1, 2, 3].filter((dIdx) => {
            if (dIdx === (ai.dirIdx + 2) % 4) return false; // 180도 급유턴 방지
            const d = DIRECTIONS[dIdx];
            const nix = nearestIx + d.dx;
            const niz = nearestIz + d.dz;
            return nix >= 0 && nix < this.cfg.GRID_COUNT && niz >= 0 && niz < this.cfg.GRID_COUNT;
          });
          if (turnOptions.length > 0) {
            ai.dirIdx = turnOptions[Math.floor(Math.random() * turnOptions.length)];
            const nd = DIRECTIONS[ai.dirIdx];
            ai.x = nearX + (-nd.dz) * laneOffset;
            ai.z = nearZ + nd.dx * laneOffset;
          }
        }

        ai.mesh.position.set(ai.x, 0, ai.z);
        ai.mesh.rotation.y = DIRECTIONS[ai.dirIdx].yaw;
      }
    }

    _enforceRoadBounds(dt) {
      const halfDrivable = this.cfg.ROAD_WIDTH / 2 - 1.15; // 차폭 여유 반영

      // 외곽 맵 끝 경계
      if (Math.abs(this.carX) > this.worldBound) {
        this.carX = Math.sign(this.carX) * this.worldBound;
        this.speed *= 0.35;
      }
      if (Math.abs(this.carZ) > this.worldBound) {
        this.carZ = Math.sign(this.carZ) * this.worldBound;
        this.speed *= 0.35;
      }

      // 가장 가까운 세로 도로(x) 및 가로 도로(z)와의 거리 계산
      const nearX = this.gridCoords[this._nearestIndex(this.carX)];
      const nearZ = this.gridCoords[this._nearestIndex(this.carZ)];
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
        this._assignNextMission(bestInter.ix, bestInter.iz, newDirIdx);
      } else {
        const nearIx = this._nearestIndex(this.carX);
        const nearIz = this._nearestIndex(this.carZ);
        const nextIx = Math.max(0, Math.min(this.cfg.GRID_COUNT - 1, nearIx + nd.dx));
        const nextIz = Math.max(0, Math.min(this.cfg.GRID_COUNT - 1, nearIz + nd.dz));
        this._assignNextMission(nextIx, nextIz, newDirIdx);
      }
    }

    _checkDynamicCollisions() {
      if (this.invulnerableTimer > 0) return;

      // AI 차량 충돌 판정
      for (let i = 0; i < this.aiCars.length; i += 1) {
        const ai = this.aiCars[i];
        const dist = Math.hypot(ai.x - this.carX, ai.z - this.carZ);
        if (dist < 2.65) {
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

      const camDist = 9.8 + (Math.abs(this.speed) / this.cfg.MAX_SPEED) * 1.5;
      const desiredX = this.carX - fwdX * camDist;
      const desiredZ = this.carZ - fwdZ * camDist;
      const desiredY = 4.9;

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
        navIcon = this.navMission.icon;
        navText = distM <= 5
          ? `사거리에서 ${this.navMission.label}`
          : `전방 ${distM}m 사거리 ${this.navMission.label}`;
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

      // 도로 격자 그리기
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = Math.max(5, this.cfg.ROAD_WIDTH * scale);
      const minLineX = toMx(this.minCoord - 24);
      const maxLineX = toMx(this.maxCoord + 24);
      const minLineY = toMy(this.minCoord - 24);
      const maxLineY = toMy(this.maxCoord + 24);

      this.gridCoords.forEach((c) => {
        const mx = toMx(c);
        if (mx >= -20 && mx <= w + 20) {
          ctx.beginPath();
          ctx.moveTo(mx, minLineY);
          ctx.lineTo(mx, maxLineY);
          ctx.stroke();
        }
        const my = toMy(c);
        if (my >= -20 && my <= h + 20) {
          ctx.beginPath();
          ctx.moveTo(minLineX, my);
          ctx.lineTo(maxLineX, my);
          ctx.stroke();
        }
      });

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
