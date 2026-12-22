(function (global) {
  'use strict';

  /**
   * 플레이어 차종 카탈로그 (럭셔리카 5종 + 오토바이 2종 + 스페셜 1종 = 총 8종 3D GLB, 비용 0원 · Three.js r147 호환)
   * - 기본값 'luxury_gt'는 기존 player_car.glb 및 기준 물리(배율 1.0)를 유지해 하위 호환 보장
   * - 나머지 7종은 assets/models/*.glb 외부 디자인 에셋만 사용 (구형 성냥갑/조립식 빌더 제거)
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
      badge: '3D GLB · 리무진',
      desc: '투톤 럭셔리 리무진 세단 (부드러운 V12 크루징 · 전용 3D GLB)',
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
      badge: '3D GLB · 플래그십',
      desc: '당당한 풀사이즈 플래그십 럭셔리 SUV (높은 시야각 · 전용 3D GLB)',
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
      badge: '3D GLB · 오픈카',
      desc: '오픈톱 럭셔리 컨버터블 로드스터 (경쾌한 코너링 · 전용 3D GLB)',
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
      badge: '3D GLB · 하이퍼카',
      desc: '에어로 하이퍼 럭셔리 쿠페 (강력한 가속 · 최고 속도 특화 · 전용 3D GLB)',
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
      badge: '3D GLB · 린앵글',
      desc: '날렵한 차폭과 코너 기울기(린앵글)를 구현한 슈퍼스포츠 바이크 (전용 3D GLB)',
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
      badge: '3D GLB · 크루저',
      desc: '클래식 크롬 디테일과 투어링 실루엣의 럭셔리 크루저 바이크 (전용 3D GLB)',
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
    },
    {
      id: 'santa_sleigh',
      name: '산타 루돌프 썰매',
      shortName: '산타 썰매',
      category: 'special',
      categoryLabel: '스페셜',
      icon: '🎅',
      badge: '3D GLB · 스페셜',
      desc: '루돌프와 산타가 함께 달리는 스페셜 에디션 썰매 (전용 3D GLB)',
      isMoto: false,
      accelMult: 1.12,
      maxSpeedMult: 1.08,
      steerMult: 1.06,
      leanScale: 0.14,
      camDistCity: 10.6,
      camHeightCity: 5.2,
      camHeightHw: 4.8,
      camDistHw: 9.8,
      camDistShowroom: 6.8,
      halfWidthCity: 1.15,
      aiHitDist: 2.75,
      hwHalfWidth: 1.02,
      engineProfile: 'sleigh'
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

  function buildSafetyFallback(THREE, root, ctx, isMoto) {
    const bodyMat = makeMat(THREE, ctx.light, 0x0ea5e9, { metalness: 0.55, roughness: 0.25 });
    const cabinMat = makeMat(THREE, ctx.light, 0x0284c7, { metalness: 0.5, roughness: 0.3 });
    if (isMoto) {
      addBox(THREE, root, 0.42, 0.58, 2.1, bodyMat, 0, 0.58, 0);
      addBox(THREE, root, 0.24, 0.12, 0.08, ctx.brakeLightMat, 0, 0.78, 1.06);
      return;
    }
    addBox(THREE, root, 1.98, 0.52, 4.24, bodyMat, 0, 0.56, 0);
    addBox(THREE, root, 1.56, 0.48, 2.0, cabinMat, 0, 1.06, 0.15);
    addBox(THREE, root, 0.42, 0.14, 0.08, ctx.brakeLightMat, -0.58, 0.68, 2.14);
    addBox(THREE, root, 0.42, 0.14, 0.08, ctx.brakeLightMat, 0.58, 0.68, 2.14);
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
    buildSafetyFallback(THREE, root, ctx, false);
  }

  function bindGlbTaillightMaterial(extModel, brakeLightMat) {
    if (!extModel || typeof extModel.traverse !== 'function') return;
    extModel.traverse((child) => {
      if (!child.isMesh || !child.material) return;
      if (Array.isArray(child.material)) {
        child.material = child.material.map((m) => {
          const name = ((m && m.name) || '').toLowerCase();
          return (name === 'tail' || name === 'redlight') ? brakeLightMat : m;
        });
      } else {
        const name = (child.material.name || '').toLowerCase();
        if (name === 'tail' || name === 'redlight') {
          child.material = brakeLightMat;
        }
      }
    });
  }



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

    const assets = global.AssetManager;
    if (meta.id === 'luxury_gt') {
      buildGtCoupe(THREE, root, ctx);
    } else if (assets && typeof assets.hasModel === 'function' && assets.hasModel(meta.id)) {
      const extModel = assets.cloneModel(meta.id);
      if (extModel) {
        if (meta.id !== 'santa_sleigh') {
          bindGlbTaillightMaterial(extModel, brakeLightMat);
        }
        root.add(extModel);
      } else {
        buildSafetyFallback(THREE, root, ctx, Boolean(meta.isMoto));
      }
    } else {
      buildSafetyFallback(THREE, root, ctx, Boolean(meta.isMoto));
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
