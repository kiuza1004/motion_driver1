(function (global) {
  'use strict';

  /**
   * 플레이어 차종 카탈로그 (럭셔리카 5종 + 오토바이 2종, 비용 0원 · Three.js r147 호환)
   * - 기본값 'luxury_gt'는 기존 player_car.glb 및 기준 물리(배율 1.0)를 유지해 하위 호환 보장
   */
  const VEHICLE_CATALOG = [
    {
      id: 'luxury_gt',
      name: '시그니처 GT 쿠페',
      shortName: 'GT 쿠페',
      category: 'luxury',
      categoryLabel: '럭셔리카',
      icon: '🏎️',
      badge: '기본 · 3D GLB',
      desc: '균형 잡힌 럭셔리 스포츠 쿠페 (정밀 핸들링 · 기본 기준 물리)',
      isMoto: false,
      accelMult: 1.0,
      maxSpeedMult: 1.0,
      steerMult: 1.0,
      leanScale: 0.08,
      camDistCity: 9.8,
      camHeightCity: 4.9,
      camHeightHw: 4.6,
      camDistHw: 9.2,
      halfWidthCity: 1.15,
      aiHitDist: 2.65,
      hwHalfWidth: 1.0,
      engineProfile: 'gt'
    },
    {
      id: 'luxury_sedan',
      name: '프레스티지 리무진',
      shortName: '럭셔리 세단',
      category: 'luxury',
      categoryLabel: '럭셔리카',
      icon: '🚘',
      badge: '마이바흐 스타일',
      desc: '옵시디언 블랙 & 샴페인 골드 투톤 세단 (부드러운 V12 크루징)',
      isMoto: false,
      accelMult: 1.02,
      maxSpeedMult: 1.04,
      steerMult: 0.97,
      leanScale: 0.06,
      camDistCity: 10.2,
      camHeightCity: 5.0,
      camHeightHw: 4.7,
      camDistHw: 9.5,
      halfWidthCity: 1.18,
      aiHitDist: 2.7,
      hwHalfWidth: 1.04,
      engineProfile: 'sedan'
    },
    {
      id: 'luxury_suv',
      name: '플래그십 럭셔리 SUV',
      shortName: '럭셔리 SUV',
      category: 'luxury',
      categoryLabel: '럭셔리카',
      icon: '🚙',
      badge: 'G-바겐 감성',
      desc: '딥 에메랄드 풀사이즈 럭셔리 SUV (높은 시야각 · 묵직한 직진 안정성)',
      isMoto: false,
      accelMult: 0.96,
      maxSpeedMult: 0.99,
      steerMult: 0.95,
      leanScale: 0.09,
      camDistCity: 10.5,
      camHeightCity: 5.4,
      camHeightHw: 5.0,
      camDistHw: 9.8,
      halfWidthCity: 1.22,
      aiHitDist: 2.75,
      hwHalfWidth: 1.08,
      engineProfile: 'suv'
    },
    {
      id: 'luxury_roadster',
      name: '오픈톱 로드스터',
      shortName: '컨버터블',
      category: 'luxury',
      categoryLabel: '럭셔리카',
      icon: '🏎️',
      badge: '오픈카',
      desc: '펄 화이트 & 버건디 가죽 인테리어 오픈톱 컨버터블 (경쾌한 코너링)',
      isMoto: false,
      accelMult: 1.08,
      maxSpeedMult: 1.06,
      steerMult: 1.06,
      leanScale: 0.07,
      camDistCity: 9.5,
      camHeightCity: 4.7,
      camHeightHw: 4.4,
      camDistHw: 8.9,
      halfWidthCity: 1.12,
      aiHitDist: 2.6,
      hwHalfWidth: 0.96,
      engineProfile: 'roadster'
    },
    {
      id: 'luxury_hyper',
      name: '하이퍼 럭셔리 쿠페',
      shortName: '하이퍼카',
      category: 'luxury',
      categoryLabel: '럭셔리카',
      icon: '⚡',
      badge: '최고속 · 카본윙',
      desc: '사파이어 & 카본 에어로 하이퍼카 (강력한 가속 · 최고 속도 특화)',
      isMoto: false,
      accelMult: 1.18,
      maxSpeedMult: 1.14,
      steerMult: 1.08,
      leanScale: 0.05,
      camDistCity: 9.4,
      camHeightCity: 4.5,
      camHeightHw: 4.25,
      camDistHw: 8.7,
      halfWidthCity: 1.15,
      aiHitDist: 2.62,
      hwHalfWidth: 1.0,
      engineProfile: 'hyper'
    },
    {
      id: 'moto_superbike',
      name: '슈퍼스포츠 바이크',
      shortName: '스포츠 바이크',
      category: 'motorcycle',
      categoryLabel: '오토바이',
      icon: '🏍️',
      badge: '코너 린각',
      desc: '날렵한 차폭과 코너 기울기(린앵글)를 구현한 리터급 레이싱 오토바이',
      isMoto: true,
      accelMult: 1.22,
      maxSpeedMult: 1.12,
      steerMult: 1.12,
      leanScale: 0.56,
      camDistCity: 7.8,
      camHeightCity: 3.7,
      camHeightHw: 3.55,
      camDistHw: 7.5,
      halfWidthCity: 0.72,
      aiHitDist: 2.05,
      hwHalfWidth: 0.54,
      engineProfile: 'superbike'
    },
    {
      id: 'moto_cruiser',
      name: '럭셔리 투어링 바이크',
      shortName: '크루저 바이크',
      category: 'motorcycle',
      categoryLabel: '오토바이',
      icon: '🛵',
      badge: '크롬 투어러',
      desc: '크롬 트윈 머플러와 사이드백을 갖춘 프리미엄 장거리 크루저 오토바이',
      isMoto: true,
      accelMult: 1.08,
      maxSpeedMult: 1.05,
      steerMult: 1.04,
      leanScale: 0.42,
      camDistCity: 8.1,
      camHeightCity: 3.85,
      camHeightHw: 3.7,
      camDistHw: 7.8,
      halfWidthCity: 0.78,
      aiHitDist: 2.15,
      hwHalfWidth: 0.62,
      engineProfile: 'cruiser'
    }
  ];

  const VEHICLE_MAP = Object.fromEntries(VEHICLE_CATALOG.map((v) => [v.id, v]));

  function getVehicleMeta(id) {
    return VEHICLE_MAP[id] || VEHICLE_CATALOG[0];
  }

  function getVehicleStats(id) {
    const m = getVehicleMeta(id);
    const clampPct = (v) => Math.max(25, Math.min(100, Math.round(v)));
    return {
      accel: clampPct(((m.accelMult - 0.85) / 0.4) * 55 + 45),
      topSpeed: clampPct(((m.maxSpeedMult - 0.9) / 0.28) * 55 + 45),
      handling: clampPct(((m.steerMult - 0.88) / 0.28) * 55 + 45)
    };
  }

  function makeMat(THREE, isLightweight, color, opts) {
    const o = opts || {};
    if (isLightweight) {
      return new THREE.MeshLambertMaterial({ color });
    }
    return new THREE.MeshStandardMaterial({
      color,
      metalness: typeof o.metalness === 'number' ? o.metalness : 0.45,
      roughness: typeof o.roughness === 'number' ? o.roughness : 0.28
    });
  }

  function addBox(THREE, parent, w, h, d, mat, x, y, z, rx, ry, rz) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x || 0, y || 0, z || 0);
    if (rx) mesh.rotation.x = rx;
    if (ry) mesh.rotation.y = ry;
    if (rz) mesh.rotation.z = rz;
    parent.add(mesh);
    return mesh;
  }

  function createCarWheel(THREE, radius, width, tireMat, rimMat) {
    const grp = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 16), tireMat);
    tire.rotation.z = Math.PI / 2;
    grp.add(tire);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.64, radius * 0.64, width + 0.02, 12), rimMat);
    rim.rotation.z = Math.PI / 2;
    grp.add(rim);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.24, radius * 0.24, width + 0.04, 8), rimMat);
    hub.rotation.z = Math.PI / 2;
    grp.add(hub);
    return grp;
  }

  function createMotoWheel(THREE, radius, width, tireMat, rimMat) {
    const grp = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 18), tireMat);
    tire.rotation.z = Math.PI / 2;
    grp.add(tire);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.66, radius * 0.66, width + 0.015, 12), rimMat);
    rim.rotation.z = Math.PI / 2;
    grp.add(rim);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.48, radius * 0.48, width + 0.03, 12), rimMat);
    disc.rotation.z = Math.PI / 2;
    grp.add(disc);
    return grp;
  }

  function attachFourWheels(THREE, root, wheelPositions, radius, width, tireMat, rimMat, steerPivots, spinWheels) {
    wheelPositions.forEach(([x, z, isFront]) => {
      const wheel = createCarWheel(THREE, radius, width, tireMat, rimMat);
      spinWheels.push(wheel);
      if (isFront) {
        const pivot = new THREE.Group();
        pivot.position.set(x, radius, z);
        pivot.add(wheel);
        root.add(pivot);
        steerPivots.push(pivot);
      } else {
        wheel.position.set(x, radius, z);
        root.add(wheel);
      }
    });
  }

  function attachLights(THREE, root, cfg, mats) {
    const hlMat = mats.headlightMat || new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
    const brkMat = mats.brakeLightMat;
    const lbMat = mats.leftBlinkerMat;
    const rbMat = mats.rightBlinkerMat;

    // 헤드라이트
    (cfg.headXs || [-0.66, 0.66]).forEach((x) => {
      addBox(THREE, root, cfg.hlW || 0.38, cfg.hlH || 0.14, 0.08, hlMat, x, cfg.hlY || 0.62, cfg.frontZ);
    });

    // 브레이크등 (일체형 라이트바 또는 좌우 듀얼)
    if (cfg.fullTailBar) {
      addBox(THREE, root, cfg.tailW || 1.56, cfg.tlH || 0.12, 0.08, brkMat, 0, cfg.tlY || 0.72, cfg.rearZ);
    } else {
      (cfg.tailXs || [-0.62, 0.62]).forEach((x) => {
        addBox(THREE, root, cfg.tlW || 0.42, cfg.tlH || 0.16, 0.08, brkMat, x, cfg.tlY || 0.68, cfg.rearZ);
      });
    }

    // 좌/우 방향지시등
    addBox(THREE, root, 0.2, 0.14, 0.1, lbMat, -(cfg.blinkX || 0.88), cfg.tlY || 0.68, cfg.rearZ);
    addBox(THREE, root, 0.2, 0.14, 0.1, rbMat, cfg.blinkX || 0.88, cfg.tlY || 0.68, cfg.rearZ);
  }

  function buildGtCoupe(THREE, root, ctx) {
    const assets = global.AssetManager;
    const customCar = assets ? assets.cloneModel('player_car') : null;
    if (customCar) {
      root.add(customCar);
      [-0.58, 0.58].forEach((x) => {
        addBox(THREE, root, 0.38, 0.14, 0.08, ctx.brakeLightMat, x, 0.68, 2.12);
      });
      addBox(THREE, root, 0.18, 0.14, 0.09, ctx.leftBlinkerMat, -0.84, 0.68, 2.12);
      addBox(THREE, root, 0.18, 0.14, 0.09, ctx.rightBlinkerMat, 0.84, 0.68, 2.12);
      return;
    }

    const bodyMat = makeMat(THREE, ctx.light, 0x0ea5e9, { metalness: 0.55, roughness: 0.25 });
    const cabinMat = makeMat(THREE, ctx.light, 0x0284c7, { metalness: 0.5, roughness: 0.3 });
    const glassMat = makeMat(THREE, ctx.light, 0x0f172a, { metalness: 0.8, roughness: 0.12 });
    const tireMat = makeMat(THREE, ctx.light, 0x111827, { metalness: 0.1, roughness: 0.85 });
    const rimMat = makeMat(THREE, ctx.light, 0xe2e8f0, { metalness: 0.85, roughness: 0.2 });

    addBox(THREE, root, 1.98, 0.52, 4.24, bodyMat, 0, 0.56, 0);
    addBox(THREE, root, 1.56, 0.48, 2.0, cabinMat, 0, 1.06, 0.15);
    addBox(THREE, root, 1.48, 0.36, 2.08, glassMat, 0, 1.06, 0.15);
    attachFourWheels(THREE, root, [
      [-0.96, -1.28, true], [0.96, -1.28, true],
      [-0.96, 1.28, false], [0.96, 1.28, false]
    ], 0.37, 0.28, tireMat, rimMat, ctx.steerPivots, ctx.spinWheels);
    attachLights(THREE, root, { frontZ: -2.14, rearZ: 2.14 }, ctx);
  }

  function buildLuxurySedan(THREE, root, ctx) {
    const lowerMat = makeMat(THREE, ctx.light, 0x0f172a, { metalness: 0.72, roughness: 0.2 });
    const upperMat = makeMat(THREE, ctx.light, 0xd6c39c, { metalness: 0.78, roughness: 0.22 });
    const chromeMat = makeMat(THREE, ctx.light, 0xf1f5f9, { metalness: 0.92, roughness: 0.14 });
    const glassMat = makeMat(THREE, ctx.light, 0x090d16, { metalness: 0.85, roughness: 0.1 });
    const tireMat = makeMat(THREE, ctx.light, 0x111827, { metalness: 0.1, roughness: 0.85 });

    // 마이바흐 투톤 롱바디 차체
    addBox(THREE, root, 2.04, 0.48, 4.78, lowerMat, 0, 0.52, 0);
    addBox(THREE, root, 1.98, 0.22, 4.66, upperMat, 0, 0.84, 0);
    addBox(THREE, root, 1.66, 0.50, 2.48, upperMat, 0, 1.18, 0.18);
    addBox(THREE, root, 1.56, 0.38, 2.54, glassMat, 0, 1.16, 0.18);
    // 파노라마 글래스 루프
    addBox(THREE, root, 1.38, 0.04, 1.75, glassMat, 0, 1.44, 0.18);
    // 크롬 라디에이터 그릴 & 사이드 트림 & 듀얼 머플러
    addBox(THREE, root, 0.88, 0.34, 0.08, chromeMat, 0, 0.62, -2.4);
    for (let sx = -0.34; sx <= 0.34; sx += 0.11) {
      addBox(THREE, root, 0.03, 0.30, 0.1, lowerMat, sx, 0.62, -2.41);
    }
    addBox(THREE, root, 2.07, 0.05, 3.2, chromeMat, 0, 0.72, 0);
    [-0.64, 0.64].forEach((x) => {
      addBox(THREE, root, 0.24, 0.1, 0.12, chromeMat, x, 0.34, 2.41);
    });

    attachFourWheels(THREE, root, [
      [-0.99, -1.48, true], [0.99, -1.48, true],
      [-0.99, 1.48, false], [0.99, 1.48, false]
    ], 0.38, 0.30, tireMat, chromeMat, ctx.steerPivots, ctx.spinWheels);

    attachLights(THREE, root, {
      frontZ: -2.41, rearZ: 2.41,
      headXs: [-0.74, 0.74], hlW: 0.36, hlH: 0.13, hlY: 0.68,
      fullTailBar: true, tailW: 1.62, tlH: 0.12, tlY: 0.74, blinkX: 0.9
    }, ctx);
  }

  function buildLuxurySuv(THREE, root, ctx) {
    const bodyMat = makeMat(THREE, ctx.light, 0x064e3b, { metalness: 0.58, roughness: 0.26 });
    const trimMat = makeMat(THREE, ctx.light, 0x0f172a, { metalness: 0.35, roughness: 0.55 });
    const chromeMat = makeMat(THREE, ctx.light, 0xe2e8f0, { metalness: 0.9, roughness: 0.16 });
    const glassMat = makeMat(THREE, ctx.light, 0x090d16, { metalness: 0.85, roughness: 0.1 });
    const tireMat = makeMat(THREE, ctx.light, 0x111827, { metalness: 0.1, roughness: 0.88 });

    // 당당한 G-바겐 스타일 차체 및 루프
    addBox(THREE, root, 2.12, 0.62, 4.46, bodyMat, 0, 0.72, 0);
    addBox(THREE, root, 1.88, 0.62, 2.65, bodyMat, 0, 1.34, 0.42);
    addBox(THREE, root, 1.78, 0.46, 2.72, glassMat, 0, 1.34, 0.42);
    // 루프 레일 + 스키드 플레이트 + 플레어 휀더
    [-0.78, 0.78].forEach((x) => {
      addBox(THREE, root, 0.08, 0.07, 2.35, chromeMat, x, 1.68, 0.42);
    });
    addBox(THREE, root, 2.18, 0.24, 0.22, trimMat, 0, 0.48, -2.2);
    addBox(THREE, root, 1.3, 0.14, 0.12, chromeMat, 0, 0.38, -2.24);
    addBox(THREE, root, 0.96, 0.38, 0.08, chromeMat, 0, 0.74, -2.24);
    // 후면 스페어 타이어 커버
    const spare = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.24, 16), bodyMat);
    spare.rotation.x = Math.PI / 2;
    spare.position.set(0, 0.88, 2.32);
    root.add(spare);
    const spareRim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.26, 16), chromeMat);
    spareRim.rotation.x = Math.PI / 2;
    spareRim.position.set(0, 0.88, 2.33);
    root.add(spareRim);

    attachFourWheels(THREE, root, [
      [-1.04, -1.36, true], [1.04, -1.36, true],
      [-1.04, 1.36, false], [1.04, 1.36, false]
    ], 0.43, 0.32, tireMat, chromeMat, ctx.steerPivots, ctx.spinWheels);

    attachLights(THREE, root, {
      frontZ: -2.25, rearZ: 2.25,
      headXs: [-0.78, 0.78], hlW: 0.34, hlH: 0.22, hlY: 0.78,
      tailXs: [-0.78, 0.78], tlW: 0.36, tlH: 0.18, tlY: 0.74, blinkX: 0.96
    }, ctx);
  }

  function buildLuxuryRoadster(THREE, root, ctx) {
    const pearlMat = makeMat(THREE, ctx.light, 0xf8fafc, { metalness: 0.55, roughness: 0.18 });
    const leatherMat = makeMat(THREE, ctx.light, 0x881337, { metalness: 0.08, roughness: 0.72 });
    const woodMat = makeMat(THREE, ctx.light, 0x78350f, { metalness: 0.12, roughness: 0.45 });
    const chromeMat = makeMat(THREE, ctx.light, 0xe2e8f0, { metalness: 0.92, roughness: 0.14 });
    const glassMat = makeMat(THREE, ctx.light, 0x38bdf8, { metalness: 0.65, roughness: 0.15 });
    const tireMat = makeMat(THREE, ctx.light, 0x111827, { metalness: 0.1, roughness: 0.85 });
    const helmetMat = makeMat(THREE, ctx.light, 0x1e293b, { metalness: 0.3, roughness: 0.4 });

    // 낮고 유려한 오픈톱 차체
    addBox(THREE, root, 1.98, 0.46, 4.38, pearlMat, 0, 0.49, 0);
    // 롱 노즈 + 후면 요트 데크 트림
    addBox(THREE, root, 1.72, 0.16, 1.45, pearlMat, 0, 0.76, -1.28);
    addBox(THREE, root, 1.66, 0.08, 1.05, woodMat, 0, 0.76, 1.38);
    // 오픈 콕핏 & 버건디 시트 2좌석 + 롤바 + 운전자 실루엣
    addBox(THREE, root, 1.46, 0.22, 1.45, leatherMat, 0, 0.66, 0.18);
    [-0.36, 0.36].forEach((x) => {
      addBox(THREE, root, 0.52, 0.48, 0.16, leatherMat, x, 0.9, 0.64);
      addBox(THREE, root, 0.36, 0.22, 0.08, chromeMat, x, 1.1, 0.88);
    });
    // 운전자(좌핸들) 상체 및 선글라스/헤어
    addBox(THREE, root, 0.36, 0.38, 0.24, helmetMat, -0.36, 0.98, 0.36);
    const driverHead = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), makeMat(THREE, ctx.light, 0xf1c27d, { roughness: 0.6 }));
    driverHead.position.set(-0.36, 1.26, 0.34);
    root.add(driverHead);
    // 크롬 A필러 윈드실드
    addBox(THREE, root, 1.54, 0.36, 0.06, glassMat, 0, 0.92, -0.52, 0.52, 0, 0);
    addBox(THREE, root, 1.58, 0.05, 0.08, chromeMat, 0, 1.08, -0.44);
    addBox(THREE, root, 0.82, 0.24, 0.08, chromeMat, 0, 0.52, -2.2);

    attachFourWheels(THREE, root, [
      [-0.96, -1.36, true], [0.96, -1.36, true],
      [-0.96, 1.36, false], [0.96, 1.36, false]
    ], 0.36, 0.28, tireMat, chromeMat, ctx.steerPivots, ctx.spinWheels);

    attachLights(THREE, root, {
      frontZ: -2.21, rearZ: 2.21,
      headXs: [-0.72, 0.72], hlW: 0.36, hlH: 0.13, hlY: 0.58,
      tailXs: [-0.68, 0.68], tlW: 0.44, tlH: 0.12, tlY: 0.62, blinkX: 0.9
    }, ctx);
  }

  function buildLuxuryHyper(THREE, root, ctx) {
    const sapphireMat = makeMat(THREE, ctx.light, 0x1d4ed8, { metalness: 0.78, roughness: 0.16 });
    const carbonMat = makeMat(THREE, ctx.light, 0x18181b, { metalness: 0.45, roughness: 0.42 });
    const goldMat = makeMat(THREE, ctx.light, 0xfbbf24, { metalness: 0.9, roughness: 0.18 });
    const glassMat = makeMat(THREE, ctx.light, 0x020617, { metalness: 0.9, roughness: 0.08 });
    const tireMat = makeMat(THREE, ctx.light, 0x09090b, { metalness: 0.1, roughness: 0.88 });

    // 초저중심 쐐기형 와이드 차체
    addBox(THREE, root, 2.12, 0.36, 4.46, sapphireMat, 0, 0.42, 0);
    addBox(THREE, root, 2.18, 0.08, 4.56, carbonMat, 0, 0.22, 0);
    addBox(THREE, root, 1.54, 0.38, 2.12, carbonMat, 0, 0.76, 0.12);
    addBox(THREE, root, 1.44, 0.28, 2.18, glassMat, 0, 0.75, 0.12);
    // 측면 C자 에어로 인테이크 + 카본 리어 GT 윙 + 4구 티타늄 배기구
    [-1.06, 1.06].forEach((x) => {
      addBox(THREE, root, 0.08, 0.34, 1.45, carbonMat, x, 0.48, 0.28);
    });
    addBox(THREE, root, 2.08, 0.06, 0.42, carbonMat, 0, 1.02, 2.02);
    [-0.56, 0.56].forEach((x) => {
      addBox(THREE, root, 0.08, 0.42, 0.22, carbonMat, x, 0.8, 2.02);
    });
    [-0.24, -0.08, 0.08, 0.24].forEach((x) => {
      addBox(THREE, root, 0.1, 0.09, 0.12, goldMat, x, 0.3, 2.26);
    });
    addBox(THREE, root, 0.56, 0.26, 0.08, carbonMat, 0, 0.44, -2.26);

    attachFourWheels(THREE, root, [
      [-1.02, -1.38, true], [1.02, -1.38, true],
      [-1.04, 1.38, false], [1.04, 1.38, false]
    ], 0.37, 0.34, tireMat, goldMat, ctx.steerPivots, ctx.spinWheels);

    attachLights(THREE, root, {
      frontZ: -2.26, rearZ: 2.26,
      headXs: [-0.74, 0.74], hlW: 0.42, hlH: 0.09, hlY: 0.5,
      fullTailBar: true, tailW: 1.76, tlH: 0.09, tlY: 0.56, blinkX: 0.96
    }, ctx);
  }

  function addMotoRider(THREE, root, suitHex, helmetHex, light, isSport) {
    const suitMat = makeMat(THREE, light, suitHex, { metalness: 0.15, roughness: 0.65 });
    const pantMat = makeMat(THREE, light, 0x0f172a, { metalness: 0.1, roughness: 0.78 });
    const helmetMat = makeMat(THREE, light, helmetHex, { metalness: 0.7, roughness: 0.2 });
    const visorMat = makeMat(THREE, light, 0x020617, { metalness: 0.9, roughness: 0.08 });

    const leanPitch = isSport ? -0.48 : -0.14;
    const seatY = isSport ? 0.88 : 0.78;
    const seatZ = isSport ? 0.18 : 0.24;

    const rider = new THREE.Group();
    rider.position.set(0, seatY, seatZ);

    // 골반 및 다리 (양측 연료탱크/풋페그 파지)
    addBox(THREE, rider, 0.34, 0.18, 0.26, pantMat, 0, 0.06, 0);
    [-0.19, 0.19].forEach((x) => {
      addBox(THREE, rider, 0.13, 0.42, 0.16, pantMat, x, -0.14, isSport ? -0.12 : -0.22, isSport ? 0.55 : -0.25);
    });

    // 상체 + 레이싱 혹 + 팔 + 헬멧
    const torso = new THREE.Group();
    torso.position.set(0, 0.12, -0.02);
    torso.rotation.x = leanPitch;
    addBox(THREE, torso, 0.38, 0.46, 0.22, suitMat, 0, 0.24, 0);
    if (isSport) {
      addBox(THREE, torso, 0.2, 0.24, 0.14, helmetMat, 0, 0.34, 0.14);
    }
    [-0.22, 0.22].forEach((x) => {
      addBox(THREE, torso, 0.1, 0.38, 0.11, suitMat, x, 0.36, -0.2, 1.05, 0, x < 0 ? -0.15 : 0.15);
    });

    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.165, 14, 10), helmetMat);
    helm.position.set(0, 0.62, -0.02);
    torso.add(helm);
    addBox(THREE, torso, 0.24, 0.11, 0.12, visorMat, 0, 0.61, -0.13);

    rider.add(torso);
    root.add(rider);
  }

  function buildMotoSuperbike(THREE, root, ctx) {
    const cowlMat = makeMat(THREE, ctx.light, 0xdc2626, { metalness: 0.65, roughness: 0.2 });
    const carbonMat = makeMat(THREE, ctx.light, 0x18181b, { metalness: 0.4, roughness: 0.45 });
    const goldMat = makeMat(THREE, ctx.light, 0xf59e0b, { metalness: 0.85, roughness: 0.22 });
    const chromeMat = makeMat(THREE, ctx.light, 0xe2e8f0, { metalness: 0.9, roughness: 0.16 });
    const glassMat = makeMat(THREE, ctx.light, 0x0f172a, { metalness: 0.75, roughness: 0.12 });
    const tireMat = makeMat(THREE, ctx.light, 0x09090b, { metalness: 0.1, roughness: 0.88 });
    const hlMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });

    // 1. 조향 가능한 앞바퀴·도립 포크·클립온 핸들바 그룹
    const frontFork = new THREE.Group();
    frontFork.position.set(0, 0.34, -0.78);
    const frontWheel = createMotoWheel(THREE, 0.33, 0.14, tireMat, goldMat);
    ctx.spinWheels.push(frontWheel);
    frontFork.add(frontWheel);

    [-0.1, 0.1].forEach((x) => {
      addBox(THREE, frontFork, 0.05, 0.74, 0.05, goldMat, x, 0.34, 0.1, 0.34, 0, 0);
    });
    addBox(THREE, frontFork, 0.56, 0.05, 0.06, carbonMat, 0, 0.68, 0.2);
    addBox(THREE, frontFork, 0.18, 0.06, 0.32, cowlMat, 0, 0.26, -0.02);
    frontFork.rotation.y = 0;
    root.add(frontFork);
    ctx.steerPivots.push(frontFork);

    // 2. 차체 페어링, 연료탱크, 리어 스윙암 & 광폭 리어 타이어
    const rearWheel = createMotoWheel(THREE, 0.34, 0.21, tireMat, goldMat);
    rearWheel.position.set(0, 0.34, 0.8);
    ctx.spinWheels.push(rearWheel);
    root.add(rearWheel);

    addBox(THREE, root, 0.34, 0.42, 1.12, cowlMat, 0, 0.64, -0.14);
    addBox(THREE, root, 0.38, 0.28, 0.56, cowlMat, 0, 0.9, -0.24);
    addBox(THREE, root, 0.36, 0.22, 0.48, carbonMat, 0, 0.5, -0.1);
    // 프론트 카울 노즈 & 스모크 스크린 & 트윈 LED 눈매
    addBox(THREE, root, 0.42, 0.28, 0.52, cowlMat, 0, 0.88, -0.76, -0.28, 0, 0);
    addBox(THREE, root, 0.34, 0.24, 0.32, glassMat, 0, 1.04, -0.72, -0.68, 0, 0);
    [-0.12, 0.12].forEach((x) => {
      addBox(THREE, root, 0.12, 0.07, 0.06, hlMat, x, 0.84, -1.03);
    });
    // 날렵한 업스윕 테일 & 티타늄 배기 머플러
    addBox(THREE, root, 0.24, 0.16, 0.72, cowlMat, 0, 0.9, 0.56, 0.22, 0, 0);
    addBox(THREE, root, 0.09, 0.11, 0.54, chromeMat, 0.19, 0.56, 0.64, 0.28, 0, 0);

    // 브레이크등 + 좌우 깜빡이
    addBox(THREE, root, 0.18, 0.09, 0.06, ctx.brakeLightMat, 0, 0.94, 0.94);
    addBox(THREE, root, 0.09, 0.08, 0.06, ctx.leftBlinkerMat, -0.18, 0.9, 0.92);
    addBox(THREE, root, 0.09, 0.08, 0.06, ctx.rightBlinkerMat, 0.18, 0.9, 0.92);

    // 헬멧 착용 레이싱 라이더
    addMotoRider(THREE, root, 0xb91c1c, 0xf8fafc, ctx.light, true);
  }

  function buildMotoCruiser(THREE, root, ctx) {
    const blackMat = makeMat(THREE, ctx.light, 0x111827, { metalness: 0.68, roughness: 0.22 });
    const chromeMat = makeMat(THREE, ctx.light, 0xf1f5f9, { metalness: 0.92, roughness: 0.14 });
    const goldMat = makeMat(THREE, ctx.light, 0xfbbf24, { metalness: 0.88, roughness: 0.2 });
    const glassMat = makeMat(THREE, ctx.light, 0xbae6fd, { metalness: 0.45, roughness: 0.12 });
    const tireMat = makeMat(THREE, ctx.light, 0x09090b, { metalness: 0.1, roughness: 0.88 });
    const hlMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });

    // 1. 조향 가능한 크롬 프론트 포크 + 넓은 핸들바 + 원형 헤드램프 + 대형 윈드실드
    const frontFork = new THREE.Group();
    frontFork.position.set(0, 0.34, -0.92);
    const frontWheel = createMotoWheel(THREE, 0.34, 0.16, tireMat, chromeMat);
    ctx.spinWheels.push(frontWheel);
    frontFork.add(frontWheel);

    [-0.12, 0.12].forEach((x) => {
      addBox(THREE, frontFork, 0.06, 0.82, 0.06, chromeMat, x, 0.38, 0.12, 0.42, 0, 0);
    });
    addBox(THREE, frontFork, 0.78, 0.05, 0.07, chromeMat, 0, 0.76, 0.28);
    // 원형 헤드램프 + 보조 안개등 + 투명 투어링 윈드실드
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.1, 14), hlMat);
    lamp.rotation.x = Math.PI / 2;
    lamp.position.set(0, 0.62, -0.02);
    frontFork.add(lamp);
    [-0.18, 0.18].forEach((x) => {
      addBox(THREE, frontFork, 0.09, 0.09, 0.08, hlMat, x, 0.56, 0.02);
    });
    addBox(THREE, frontFork, 0.48, 0.42, 0.04, glassMat, 0, 0.94, 0.08, -0.22, 0, 0);
    root.add(frontFork);
    ctx.steerPivots.push(frontFork);

    // 2. 묵직한 차체, 물방울 탱크, 투어링 새들백, 크롬 트윈 머플러
    const rearWheel = createMotoWheel(THREE, 0.34, 0.23, tireMat, chromeMat);
    rearWheel.position.set(0, 0.34, 0.86);
    ctx.spinWheels.push(rearWheel);
    root.add(rearWheel);

    addBox(THREE, root, 0.34, 0.36, 1.32, blackMat, 0, 0.56, -0.04);
    addBox(THREE, root, 0.42, 0.26, 0.62, blackMat, 0, 0.84, -0.26);
    addBox(THREE, root, 0.44, 0.04, 0.52, goldMat, 0, 0.86, -0.26);
    // 양측 하드 새들백 + 리어 투어 트렁크 + 트윈 수평 크롬 배기 파이프
    [-0.3, 0.3].forEach((x) => {
      addBox(THREE, root, 0.2, 0.28, 0.58, blackMat, x, 0.62, 0.72);
      addBox(THREE, root, 0.21, 0.04, 0.52, chromeMat, x, 0.74, 0.72);
      addBox(THREE, root, 0.09, 0.09, 1.15, chromeMat, x * 0.82, 0.36, 0.56);
    });
    addBox(THREE, root, 0.44, 0.26, 0.36, blackMat, 0, 0.88, 0.86);

    addBox(THREE, root, 0.34, 0.1, 0.06, ctx.brakeLightMat, 0, 0.86, 1.06);
    addBox(THREE, root, 0.11, 0.09, 0.06, ctx.leftBlinkerMat, -0.26, 0.72, 1.03);
    addBox(THREE, root, 0.11, 0.09, 0.06, ctx.rightBlinkerMat, 0.26, 0.72, 1.03);

    addMotoRider(THREE, root, 0x1e293b, 0x0f172a, ctx.light, false);
  }

  const BUILDERS = {
    luxury_gt: buildGtCoupe,
    luxury_sedan: buildLuxurySedan,
    luxury_suv: buildLuxurySuv,
    luxury_roadster: buildLuxuryRoadster,
    luxury_hyper: buildLuxuryHyper,
    moto_superbike: buildMotoSuperbike,
    moto_cruiser: buildMotoCruiser
  };

  function buildPlayerVehicle(vehicleId, options) {
    const THREE = global.THREE;
    const opts = options || {};
    const meta = getVehicleMeta(vehicleId);
    const root = new THREE.Group();

    const brakeLightMat = new THREE.MeshBasicMaterial({ color: 0x7f1d1d });
    const leftBlinkerMat = new THREE.MeshBasicMaterial({ color: 0x78350f });
    const rightBlinkerMat = new THREE.MeshBasicMaterial({ color: 0x78350f });

    const ctx = {
      light: opts.isLightweight !== false,
      brakeLightMat,
      leftBlinkerMat,
      rightBlinkerMat,
      steerPivots: [],
      spinWheels: []
    };

    const builder = BUILDERS[meta.id] || buildGtCoupe;
    const assets = global.AssetManager;
    if (meta.id !== 'luxury_gt' && assets && typeof assets.hasModel === 'function' && assets.hasModel(meta.id)) {
      const extModel = assets.cloneModel(meta.id);
      if (extModel) {
        root.add(extModel);
        if (meta.isMoto) {
          addBox(THREE, root, 0.22, 0.09, 0.06, brakeLightMat, 0, 0.86, 0.96);
          addBox(THREE, root, 0.09, 0.08, 0.06, leftBlinkerMat, -0.2, 0.82, 0.94);
          addBox(THREE, root, 0.09, 0.08, 0.06, rightBlinkerMat, 0.2, 0.82, 0.94);
        } else {
          [-0.58, 0.58].forEach((x) => {
            addBox(THREE, root, 0.36, 0.14, 0.08, brakeLightMat, x, 0.68, 2.12);
          });
          addBox(THREE, root, 0.18, 0.14, 0.09, leftBlinkerMat, -0.84, 0.68, 2.12);
          addBox(THREE, root, 0.18, 0.14, 0.09, rightBlinkerMat, 0.84, 0.68, 2.12);
        }
      } else {
        builder(THREE, root, ctx);
      }
    } else {
      builder(THREE, root, ctx);
    }

    return {
      root,
      meta,
      brakeLightMat,
      leftBlinkerMat,
      rightBlinkerMat,
      steerPivots: ctx.steerPivots,
      spinWheels: ctx.spinWheels
    };
  }

  global.VehicleBuilder = {
    CATALOG: VEHICLE_CATALOG,
    getVehicleMeta,
    getVehicleStats,
    buildPlayerVehicle
  };
})(window);
