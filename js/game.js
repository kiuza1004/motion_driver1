(function (global) {
  'use strict';

  const TRAFFIC_COLORS = [0xef4444, 0xf59e0b, 0x10b981, 0x8b5cf6, 0xec4899, 0xe2e8f0];

  /**
   * Three.js (r147) 기반 3D 무한 고속도로 드라이브 게임 엔진
   */
  class DrivingGame {
    constructor(containerEl, callbacks) {
      this.container = containerEl;
      this.callbacks = callbacks || {};
      this.cfg = global.GAME_CONFIG;

      this.scene = null;
      this.camera = null;
      this.renderer = null;

      this.playerCar = null;
      this.brakeLightMat = null;
      this.roadLines = [];
      this.sceneryItems = [];
      this.trafficCars = [];
      this.coins = [];

      // 공유 지오메트리 및 재질 (GC 부담 최소화)
      this.shared = {};

      // 런타임 상태
      this.state = 'MENU'; // 'MENU' | 'PLAYING' | 'PAUSED' | 'GAMEOVER'
      this.speed = this.cfg.CRUISE_SPEED;
      this.currentAccel = 0;
      this.smoothThrottle = 0;
      this.smoothBrake = 0;
      this.playerX = 0;
      this.score = 0;
      this.distance = 0;
      this.lives = this.cfg.INITIAL_LIVES;
      this.invulnerableTimer = 0;
      this.shakeTimer = 0;
      this.trafficSpawnTimer = 0.8;
      this.coinSpawnTimer = 1.2;

      this.bestScore = this._loadBestScore();

      this._initThree();
      this._buildEnvironment();
      this._buildPlayerCar();
      this._onResize = this._handleResize.bind(this);
      global.addEventListener('resize', this._onResize);
    }

    _initThree() {
      if (typeof global.THREE === 'undefined') {
        throw new Error('Three.js 라이브러리를 불러오지 못했습니다.');
      }
      const THREE = global.THREE;

      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0x0b1528);
      this.scene.fog = new THREE.FogExp2(0x0b1528, 0.0082);

      const width = this.container.clientWidth || global.innerWidth;
      const height = this.container.clientHeight || global.innerHeight;
      this.camera = new THREE.PerspectiveCamera(62, width / height, 0.1, 240);
      this.camera.position.set(0, 4.4, 8.8);
      this.camera.lookAt(0, 1.2, -18);

      this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
      this.renderer.setSize(width, height);
      this.renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, 2));
      this.renderer.outputEncoding = THREE.sRGBEncoding;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.1;
      this.container.innerHTML = '';
      this.container.appendChild(this.renderer.domElement);

      // 조명 설정
      const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x1e293b, 1.05);
      this.scene.add(hemiLight);

      const dirLight = new THREE.DirectionalLight(0xfff7ed, 1.15);
      dirLight.position.set(18, 30, 16);
      this.scene.add(dirLight);

      // 공유 지오메트리 준비
      this.shared.wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.34, 12);
      this.shared.wheelGeo.rotateZ(Math.PI / 2);
      this.shared.wheelMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
      this.shared.glassMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
      this.shared.headlightMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
      this.shared.taillightMat = new THREE.MeshBasicMaterial({ color: 0xdc2626 });

      this.shared.coinGeo = new THREE.CylinderGeometry(0.65, 0.65, 0.16, 16);
      this.shared.coinGeo.rotateX(Math.PI / 2);
      this.shared.coinMat = new THREE.MeshLambertMaterial({
        color: 0xfacc15,
        emissive: 0x854d0e
      });
    }

    _buildEnvironment() {
      const THREE = global.THREE;

      // 지면
      const groundGeo = new THREE.PlaneGeometry(260, 320);
      const groundMat = new THREE.MeshLambertMaterial({ color: 0x0f2419 });
      const ground = new THREE.Mesh(groundGeo, groundMat);
      ground.rotation.x = -Math.PI / 2;
      ground.position.set(0, -0.05, -90);
      this.scene.add(ground);

      // 아스팔트 도로 (외부 텍스처 스크롤 지원)
      const assets = global.AssetManager;
      this.roadTexture = assets ? assets.getTiledTexture('asphalt', 3, 42) : null;
      const roadGeo = new THREE.PlaneGeometry(this.cfg.ROAD_WIDTH, 320);
      const roadMat = this.roadTexture
        ? new THREE.MeshStandardMaterial({ map: this.roadTexture, roughness: 0.92, metalness: 0.05 })
        : new THREE.MeshLambertMaterial({ color: 0x1e293b });
      const road = new THREE.Mesh(roadGeo, roadMat);
      road.rotation.x = -Math.PI / 2;
      road.position.set(0, 0, -90);
      this.scene.add(road);

      // 도로 양측 실선 경계
      const edgeGeo = new THREE.PlaneGeometry(0.24, 320);
      const edgeMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
      [-this.cfg.ROAD_WIDTH / 2 + 0.35, this.cfg.ROAD_WIDTH / 2 - 0.35].forEach((x) => {
        const edge = new THREE.Mesh(edgeGeo, edgeMat);
        edge.rotation.x = -Math.PI / 2;
        edge.position.set(x, 0.02, -90);
        this.scene.add(edge);
      });

      // 가드레일
      const railGeo = new THREE.BoxGeometry(0.35, 0.7, 320);
      const railMat = new THREE.MeshLambertMaterial({ color: 0x64748b });
      [-this.cfg.ROAD_WIDTH / 2 - 0.6, this.cfg.ROAD_WIDTH / 2 + 0.6].forEach((x) => {
        const rail = new THREE.Mesh(railGeo, railMat);
        rail.position.set(x, 0.38, -90);
        this.scene.add(rail);
      });

      // 점선 차선 (이동 스크롤용, 22m 4차선 기준)
      const dashGeo = new THREE.PlaneGeometry(0.22, 3.8);
      const dashMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });
      const centerMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
      const dividerXs = [-5.2, 0, 5.2];

      for (let z = 20; z >= -200; z -= 10) {
        dividerXs.forEach((x) => {
          const dash = new THREE.Mesh(dashGeo, x === 0 ? centerMat : dashMat);
          dash.rotation.x = -Math.PI / 2;
          dash.position.set(x, 0.02, z);
          this.scene.add(dash);
          this.roadLines.push(dash);
        });
      }

      // 가로등 및 도로변 나무/빌딩 풍경
      const poleGeo = new THREE.CylinderGeometry(0.1, 0.14, 6.2, 6);
      const poleMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
      const lampGeo = new THREE.BoxGeometry(1.1, 0.2, 0.4);
      const lampMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

      const trunkGeo = new THREE.CylinderGeometry(0.28, 0.38, 2.2, 6);
      const trunkMat = new THREE.MeshLambertMaterial({ color: 0x451a03 });
      const foliageGeo = new THREE.ConeGeometry(1.7, 4.4, 7);
      const foliageMat = new THREE.MeshLambertMaterial({ color: 0x14532d });

      const treeKeys = ['tree_01', 'tree_02'];
      for (let z = 15, idx = 0; z >= -205; z -= 22, idx += 1) {
        [-1, 1].forEach((side) => {
          const customLamp = assets ? assets.cloneModel('street_lamp') : null;
          if (customLamp) {
            customLamp.position.set(side * (this.cfg.ROAD_WIDTH / 2 + 1.5), 0, z);
            customLamp.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
            this.scene.add(customLamp);
            this.sceneryItems.push(customLamp);
          } else {
            const lampGroup = new THREE.Group();
            const pole = new THREE.Mesh(poleGeo, poleMat);
            pole.position.y = 3.1;
            lampGroup.add(pole);

            const lamp = new THREE.Mesh(lampGeo, lampMat);
            lamp.position.set(-side * 0.5, 6.1, 0);
            lampGroup.add(lamp);

            lampGroup.position.set(side * (this.cfg.ROAD_WIDTH / 2 + 1.4), 0, z);
            this.scene.add(lampGroup);
            this.sceneryItems.push(lampGroup);
          }

          const customTree = assets ? assets.cloneModel(treeKeys[idx % treeKeys.length]) : null;
          if (customTree) {
            customTree.position.set(
              side * (this.cfg.ROAD_WIDTH / 2 + 7.5 + Math.random() * 6),
              0,
              z - Math.random() * 8
            );
            this.scene.add(customTree);
            this.sceneryItems.push(customTree);
          } else {
            const treeGroup = new THREE.Group();
            const trunk = new THREE.Mesh(trunkGeo, trunkMat);
            trunk.position.y = 1.1;
            treeGroup.add(trunk);

            const foliage = new THREE.Mesh(foliageGeo, foliageMat);
            foliage.position.y = 4.0;
            treeGroup.add(foliage);

            treeGroup.position.set(
              side * (this.cfg.ROAD_WIDTH / 2 + 5.5 + Math.random() * 7),
              0,
              z - Math.random() * 8
            );
            this.scene.add(treeGroup);
            this.sceneryItems.push(treeGroup);
          }
        });
      }
    }

    _buildPlayerCar() {
      const THREE = global.THREE;
      const assets = global.AssetManager;
      const car = new THREE.Group();
      this.brakeLightMat = new THREE.MeshBasicMaterial({ color: 0x991b1b });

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

        const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.1, 0.35), accentMat);
        spoiler.position.set(0, 1.12, 1.95);
        car.add(spoiler);

        [-0.68, 0.68].forEach((x) => {
          const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.1), this.shared.headlightMat);
          hl.position.set(x, 0.66, -2.16);
          car.add(hl);

          const tl = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.2, 0.1), this.brakeLightMat);
          tl.position.set(x, 0.68, 2.16);
          car.add(tl);
        });

        [
          [-1.05, 0.42, -1.32],
          [1.05, 0.42, -1.32],
          [-1.05, 0.42, 1.32],
          [1.05, 0.42, 1.32]
        ].forEach((pos) => {
          const wheel = new THREE.Mesh(this.shared.wheelGeo, this.shared.wheelMat);
          wheel.position.set(pos[0], pos[1], pos[2]);
          car.add(wheel);
        });
      }

      car.position.set(0, 0, 0);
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
        const isSuv = Math.random() > 0.6;
        const bodyHeight = isSuv ? 0.95 : 0.68;
        carLength = isSuv ? 4.5 : 4.1;

        const bodyMat = new THREE.MeshLambertMaterial({ color });
        const body = new THREE.Mesh(new THREE.BoxGeometry(1.95, bodyHeight, carLength), bodyMat);
        body.position.y = 0.42 + bodyHeight / 2;
        car.add(body);

        const cabin = new THREE.Mesh(
          new THREE.BoxGeometry(1.62, isSuv ? 0.65 : 0.52, carLength * 0.52),
          this.shared.glassMat
        );
        cabin.position.set(0, 0.42 + bodyHeight + 0.25, 0.1);
        car.add(cabin);

        [-0.65, 0.65].forEach((x) => {
          const tl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.18, 0.08), this.shared.taillightMat);
          tl.position.set(x, 0.72, carLength / 2 + 0.02);
          car.add(tl);
        });

        [
          [-1.0, 0.42, -1.3],
          [1.0, 0.42, -1.3],
          [-1.0, 0.42, 1.3],
          [1.0, 0.42, 1.3]
        ].forEach((pos) => {
          const wheel = new THREE.Mesh(this.shared.wheelGeo, this.shared.wheelMat);
          wheel.position.set(pos[0], pos[1], pos[2]);
          car.add(wheel);
        });
      }

      const laneX = this.cfg.LANE_CENTERS[laneIndex];
      car.position.set(laneX, 0, -175);
      this.scene.add(car);

      return {
        mesh: car,
        laneIndex,
        speed: 14 + Math.random() * 14,
        halfWidth: 1.0,
        halfLength: carLength / 2,
        nearMissAwarded: false
      };
    }

    _spawnTrafficWave() {
      // 최근 스폰된 차선 확인하여 모든 4개 차선이 동시에 막히지 않도록 방지
      const busyLanes = new Set();
      this.trafficCars.forEach((tc) => {
        if (tc.mesh.position.z < -135) {
          busyLanes.add(tc.laneIndex);
        }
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

      // 같은 위치에 차량이 있는지 확인
      const blocked = this.trafficCars.some(
        (tc) => Math.abs(tc.mesh.position.x - laneX) < 1.5 && tc.mesh.position.z < -155
      );
      if (blocked) return;

      const mesh = new THREE.Mesh(this.shared.coinGeo, this.shared.coinMat);
      mesh.position.set(laneX, 1.05, -175);
      this.scene.add(mesh);
      this.coins.push({ mesh });
    }

    startNewRun() {
      this._clearDynamicEntities();
      this.speed = this.cfg.CRUISE_SPEED;
      this.currentAccel = 0;
      this.smoothThrottle = 0;
      this.smoothBrake = 0;
      this.playerX = 0;
      this.score = 0;
      this.distance = 0;
      this.lives = this.cfg.INITIAL_LIVES;
      this.invulnerableTimer = 0;
      this.shakeTimer = 0;
      this.trafficSpawnTimer = 0.7;
      this.coinSpawnTimer = 1.1;

      this.playerCar.visible = true;
      this.playerCar.position.set(0, 0, 0);
      this.playerCar.rotation.set(0, 0, 0);

      this.state = 'PLAYING';
      this._emitHud(0, 0, 0);
    }

    setPaused(paused) {
      if (this.state !== 'PLAYING' && this.state !== 'PAUSED') return;
      this.state = paused ? 'PAUSED' : 'PLAYING';
    }

    returnToMenu() {
      this._clearDynamicEntities();
      this.state = 'MENU';
      this.playerX = 0;
      this.speed = this.cfg.CRUISE_SPEED;
      this.playerCar.visible = true;
      this.playerCar.position.set(0, 0, 0);
      this.playerCar.rotation.set(0, 0, 0);
    }

    /**
     * 매 프레임(60fps) 업데이트 및 렌더링
     * @param {number} dt 경과 시간(초)
     * @param {{steer: number, steerDeg: number, throttle: number, brake: number}} input
     */
    update(dt, input) {
      const clampedDt = Math.min(dt, 0.05);

      if (this.state === 'MENU') {
        this._scrollWorld(16 * clampedDt);
        this.renderer.render(this.scene, this.camera);
        return;
      }

      if (this.state !== 'PLAYING') {
        this.renderer.render(this.scene, this.camera);
        return;
      }

      // 1. 비대칭 페달 램프 및 Jerk 제한 물리 갱신 (부드러운 가속 + 신속한 제동)
      const rawThrottle = Math.max(0, Math.min(1, input.throttle || 0));
      const rawBrake = Math.max(0, Math.min(1, input.brake || 0));
      const accelRampUp = this.cfg.PEDAL_RAMP_UP || 1.5;
      const brakeRampUp = this.cfg.BRAKE_RAMP_UP || 4.0;
      const rampDown = this.cfg.PEDAL_RAMP_DOWN || 2.6;

      const stepPedal = (cur, target, upRate) => {
        const rate = target > cur ? upRate : rampDown;
        const delta = target - cur;
        const maxStep = rate * clampedDt;
        if (Math.abs(delta) <= maxStep) return target;
        return cur + Math.sign(delta) * maxStep;
      };

      this.smoothThrottle = stepPedal(this.smoothThrottle, rawBrake > 0.12 ? 0 : rawThrottle, accelRampUp);
      this.smoothBrake = stepPedal(this.smoothBrake, rawBrake, brakeRampUp);

      let targetAccel = 0;
      if (this.smoothBrake > 0.05) {
        const minEase = 0.6 + 0.4 * Math.min(1, Math.max(0, this.speed - this.cfg.MIN_SPEED) / 6);
        targetAccel = -this.cfg.BRAKE_RATE * this.smoothBrake * minEase;
      } else if (this.smoothThrottle > 0.05) {
        const topEase = Math.min(1, Math.max(0.15, (this.cfg.MAX_SPEED - this.speed) / 10));
        targetAccel = this.cfg.ACCEL_RATE * this.smoothThrottle * topEase;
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
      this.speed = Math.max(this.cfg.MIN_SPEED, Math.min(this.cfg.MAX_SPEED, this.speed));

      // 브레이크등 점등 효과
      this.brakeLightMat.color.setHex(this.smoothBrake > 0.1 ? 0xff1e42 : 0x7f1d1d);

      // 2. 좌우 조향 물리
      const speedFactor = 0.65 + (this.speed / this.cfg.MAX_SPEED) * 0.55;
      this.playerX += input.steer * this.cfg.LATERAL_SPEED * speedFactor * clampedDt;
      this.playerX = Math.max(-this.cfg.MAX_PLAYER_X, Math.min(this.cfg.MAX_PLAYER_X, this.playerX));

      this.playerCar.position.x = this.playerX;
      this.playerCar.rotation.y = -input.steer * 0.14;
      this.playerCar.rotation.z = -input.steer * 0.07;

      // 무적 깜빡임 타이머
      if (this.invulnerableTimer > 0) {
        this.invulnerableTimer = Math.max(0, this.invulnerableTimer - clampedDt);
        this.playerCar.visible = Math.floor(this.invulnerableTimer * 14) % 2 === 0;
        if (this.invulnerableTimer === 0) {
          this.playerCar.visible = true;
        }
      }

      // 3. 거리 & 점수 누적
      const travelDz = this.speed * clampedDt;
      this.distance += travelDz;
      this.score += travelDz * (1 + (this.speed / this.cfg.MAX_SPEED) * 1.5);

      // 4. 도로 및 풍경 스크롤
      this._scrollWorld(travelDz);

      // 5. 장애물 차량 및 코인 생성/업데이트
      this._updateSpawners(clampedDt);
      this._updateTraffic(clampedDt);
      this._updateCoins(clampedDt);

      // 6. 동적 카메라 (속도감 FOV + 충돌 진동)
      const speedRatio = (this.speed - this.cfg.MIN_SPEED) / (this.cfg.MAX_SPEED - this.cfg.MIN_SPEED);
      const targetFov = 60 + speedRatio * 14;
      this.camera.fov += (targetFov - this.camera.fov) * 0.08;
      this.camera.updateProjectionMatrix();

      let shakeX = 0;
      let shakeY = 0;
      if (this.shakeTimer > 0) {
        this.shakeTimer = Math.max(0, this.shakeTimer - clampedDt);
        const mag = this.shakeTimer * 0.7;
        shakeX = (Math.random() - 0.5) * mag;
        shakeY = (Math.random() - 0.5) * mag;
      }

      this.camera.position.x += (this.playerX * 0.62 - this.camera.position.x) * 0.12 + shakeX;
      this.camera.position.y = 4.4 + shakeY;
      this.camera.lookAt(this.playerX * 0.4, 1.15, -20);

      this.renderer.render(this.scene, this.camera);
      this._emitHud(input.steerDeg, input.throttle, input.brake);
    }

    _scrollWorld(dz) {
      if (this.roadTexture) {
        this.roadTexture.offset.y += dz * 0.13;
      }

      for (let i = 0; i < this.roadLines.length; i += 1) {
        const line = this.roadLines[i];
        line.position.z += dz;
        if (line.position.z > 22) {
          line.position.z -= 220;
        }
      }

      for (let i = 0; i < this.sceneryItems.length; i += 1) {
        const item = this.sceneryItems[i];
        item.position.z += dz;
        if (item.position.z > 20) {
          item.position.z -= 220;
        }
      }
    }

    _updateSpawners(dt) {
      // 속도가 높을수록 난이도(스폰 빈도) 점진적 상승
      const difficulty = Math.min(1, this.distance / 2500);
      this.trafficSpawnTimer -= dt;
      if (this.trafficSpawnTimer <= 0) {
        this._spawnTrafficWave();
        const span = this.cfg.TRAFFIC_MAX_SPAWN_SEC - this.cfg.TRAFFIC_MIN_SPAWN_SEC;
        this.trafficSpawnTimer =
          this.cfg.TRAFFIC_MIN_SPAWN_SEC + (1 - difficulty * 0.65) * Math.random() * span;
      }

      this.coinSpawnTimer -= dt;
      if (this.coinSpawnTimer <= 0) {
        this._spawnCoin();
        this.coinSpawnTimer = this.cfg.COIN_SPAWN_SEC * (0.8 + Math.random() * 0.5);
      }
    }

    _updateTraffic(dt) {
      for (let i = this.trafficCars.length - 1; i >= 0; i -= 1) {
        const tc = this.trafficCars[i];
        const relSpeed = Math.max(6, this.speed - tc.speed);
        tc.mesh.position.z += relSpeed * dt;

        const dx = Math.abs(tc.mesh.position.x - this.playerX);
        const dz = Math.abs(tc.mesh.position.z);

        // 충돌 판정 (AABB)
        if (dx < 1.0 + tc.halfWidth - 0.25 && dz < 2.1 + tc.halfLength - 0.35) {
          if (this.invulnerableTimer <= 0) {
            this._handleCollision(i);
            continue;
          }
        }

        // 니어미스 보너스 판정 (고속 근접 추월)
        if (
          !tc.nearMissAwarded &&
          tc.mesh.position.z > 2.8 &&
          dx < this.cfg.NEAR_MISS_DIST_X &&
          this.speed > 32
        ) {
          tc.nearMissAwarded = true;
          this.score += this.cfg.NEAR_MISS_BONUS;
          if (typeof this.callbacks.onNearMiss === 'function') {
            this.callbacks.onNearMiss(this.cfg.NEAR_MISS_BONUS);
          }
        }

        if (tc.mesh.position.z > 24) {
          this.scene.remove(tc.mesh);
          this.trafficCars.splice(i, 1);
        }
      }
    }

    _updateCoins(dt) {
      for (let i = this.coins.length - 1; i >= 0; i -= 1) {
        const coin = this.coins[i];
        coin.mesh.position.z += this.speed * dt;
        coin.mesh.rotation.y += 3.5 * dt;

        const dx = Math.abs(coin.mesh.position.x - this.playerX);
        const dz = Math.abs(coin.mesh.position.z);

        if (dx < 1.55 && dz < 2.2) {
          this.score += this.cfg.COIN_BONUS;
          this.scene.remove(coin.mesh);
          this.coins.splice(i, 1);
          if (typeof this.callbacks.onCoin === 'function') {
            this.callbacks.onCoin(this.cfg.COIN_BONUS);
          }
          continue;
        }

        if (coin.mesh.position.z > 20) {
          this.scene.remove(coin.mesh);
          this.coins.splice(i, 1);
        }
      }
    }

    _handleCollision(trafficIndex) {
      const tc = this.trafficCars[trafficIndex];
      this.scene.remove(tc.mesh);
      this.trafficCars.splice(trafficIndex, 1);

      this.lives -= 1;
      this.speed = Math.max(this.cfg.MIN_SPEED, this.speed * 0.55);
      this.invulnerableTimer = this.cfg.INVULNERABLE_SEC;
      this.shakeTimer = 0.45;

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

    _emitHud(steerDeg, throttle, brake) {
      if (typeof this.callbacks.onHudUpdate !== 'function') return;
      const speedRatio =
        (this.speed - this.cfg.MIN_SPEED) / (this.cfg.MAX_SPEED - this.cfg.MIN_SPEED);

      this.callbacks.onHudUpdate({
        score: Math.floor(this.score),
        distance: Math.floor(this.distance),
        lives: this.lives,
        bestScore: Math.max(this.bestScore, Math.floor(this.score)),
        speedKmh: Math.round(this.speed * this.cfg.SPEED_TO_KMH),
        speedRatio,
        steerDeg,
        throttle,
        brake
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
        // 스토리지 비활성 환경 무시
      }
    }
  }

  global.DrivingGame = DrivingGame;
})(window);
