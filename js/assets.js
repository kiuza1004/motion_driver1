(function (global) {
  'use strict';

  /**
   * 외부 GLB 3D 모델 및 JPG 텍스처 통합 로더/캐시 매니저 (Three.js r147 UMD 호환)
   * - 모든 모델의 바운딩 박스를 측정해 실제 미터(m) 단위로 자동 스케일 및 바닥(y=0) 정렬
   * - 로드 실패 시 null을 반환해 기존 프로시저럴 메시로 안전하게 폴백
   */
  const MODEL_SPECS = {
    player_car: { path: 'assets/models/player_car.glb', fitAxis: 'z', targetSize: 4.3, rotY: Math.PI },
    ai_car_01: { path: 'assets/models/ai_car_01.glb', fitAxis: 'z', targetSize: 4.2, rotY: Math.PI },
    ai_car_02: { path: 'assets/models/ai_car_02.glb', fitAxis: 'z', targetSize: 4.4, rotY: Math.PI },
    ai_car_03: { path: 'assets/models/ai_car_03.glb', fitAxis: 'z', targetSize: 4.2, rotY: Math.PI },
    building_01: { path: 'assets/models/building_01.glb', fitAxis: 'y', targetSize: 12.5, rotY: 0 },
    building_02: { path: 'assets/models/building_02.glb', fitAxis: 'y', targetSize: 18.0, rotY: 0 },
    building_03: { path: 'assets/models/building_03.glb', fitAxis: 'y', targetSize: 16.5, rotY: 0 },
    building_04: { path: 'assets/models/building_04.glb', fitAxis: 'y', targetSize: 27.0, rotY: 0 },
    building_05: { path: 'assets/models/building_05.glb', fitAxis: 'y', targetSize: 22.0, rotY: 0 },
    tree_01: { path: 'assets/models/tree_01.glb', fitAxis: 'y', targetSize: 5.4, rotY: 0 },
    tree_02: { path: 'assets/models/tree_02.glb', fitAxis: 'y', targetSize: 6.2, rotY: 0 },
    street_lamp: { path: 'assets/models/street_lamp.glb', fitAxis: 'y', targetSize: 6.4, rotY: 0 },
    traffic_light: { path: 'assets/models/traffic_light.glb', fitAxis: 'y', targetSize: 5.2, rotY: 0 }
  };

  const TEXTURE_SPECS = {
    asphalt: 'assets/textures/asphalt.jpg',
    sidewalk: 'assets/textures/sidewalk.jpg'
  };

  class AssetManager {
    constructor() {
      this.models = {};
      this.textures = {};
      this.isLoaded = false;
      this.loadingPromise = null;
    }

    /**
     * 모든 GLB 모델 및 텍스처를 병렬 로딩하고 캐싱
     * @param {(loaded: number, total: number) => void} onProgress
     */
    loadAll(onProgress) {
      if (this.isLoaded) {
        if (typeof onProgress === 'function') {
          const total = Object.keys(MODEL_SPECS).length + Object.keys(TEXTURE_SPECS).length;
          onProgress(total, total);
        }
        return Promise.resolve(this);
      }

      if (this.loadingPromise) return this.loadingPromise;

      const THREE = global.THREE;
      if (!THREE || !THREE.GLTFLoader) {
        this.isLoaded = true;
        return Promise.resolve(this);
      }

      const gltfLoader = new THREE.GLTFLoader();
      const texLoader = new THREE.TextureLoader();
      const isMobile = Boolean(global.GAME_CONFIG && global.GAME_CONFIG.IS_MOBILE);

      // 모바일에서는 신호등 기둥(256개 배치 대상)을 경량 기둥으로 대체해 VRAM·로딩 대폭 절감
      const modelEntries = Object.entries(MODEL_SPECS).filter(([key]) => {
        if (isMobile && key === 'traffic_light') return false;
        return true;
      });
      const texEntries = Object.entries(TEXTURE_SPECS);
      const total = modelEntries.length + texEntries.length;
      let loaded = 0;

      const report = () => {
        loaded += 1;
        if (typeof onProgress === 'function') {
          onProgress(loaded, total);
        }
      };

      const modelPromises = modelEntries.map(([key, spec]) =>
        new Promise((resolve) => {
          gltfLoader.load(
            spec.path,
            (gltf) => {
              this.models[key] = this._normalizeModel(gltf.scene, spec);
              report();
              resolve();
            },
            undefined,
            () => {
              this.models[key] = null;
              report();
              resolve();
            }
          );
        })
      );

      const texPromises = texEntries.map(([key, url]) =>
        new Promise((resolve) => {
          texLoader.load(
            url,
            (tex) => {
              tex.wrapS = THREE.RepeatWrapping;
              tex.wrapT = THREE.RepeatWrapping;
              tex.encoding = THREE.sRGBEncoding;
              tex.anisotropy = isMobile ? 1 : 4;
              this.textures[key] = tex;
              report();
              resolve();
            },
            undefined,
            () => {
              this.textures[key] = null;
              report();
              resolve();
            }
          );
        })
      );

      this.loadingPromise = Promise.all([...modelPromises, ...texPromises]).then(() => {
        this.isLoaded = true;
        return this;
      });

      return this.loadingPromise;
    }

    /**
     * 모델 바운딩 박스 기준 자동 스케일 + 바닥(y=0) 중앙 정렬 + PBR 재질 밝기 보정
     */
    _normalizeModel(rawScene, spec) {
      const THREE = global.THREE;
      const wrapper = new THREE.Group();

      rawScene.traverse((node) => {
        if (node.isMesh && node.material) {
          const mats = Array.isArray(node.material) ? node.material : [node.material];
          mats.forEach((mat) => {
            // 환경맵 없는 주간 조명에서 금속 재질이 어둡게 보이지 않도록 보정
            if (typeof mat.metalness === 'number') {
              mat.metalness = Math.min(mat.metalness, 0.25);
            }
            if (typeof mat.roughness === 'number') {
              mat.roughness = Math.max(mat.roughness, 0.45);
            }
            mat.needsUpdate = true;
          });
        }
      });

      if (spec.rotY) {
        rawScene.rotation.y = spec.rotY;
      }
      rawScene.updateMatrixWorld(true);

      const box = new THREE.Box3().setFromObject(rawScene);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      const refDim =
        spec.fitAxis === 'z'
          ? Math.max(size.z, 0.001)
          : spec.fitAxis === 'x'
            ? Math.max(size.x, 0.001)
            : Math.max(size.y, 0.001);

      const scale = spec.targetSize / refDim;
      rawScene.scale.setScalar(scale);
      rawScene.position.set(
        -center.x * scale,
        -box.min.y * scale,
        -center.z * scale
      );

      wrapper.add(rawScene);
      return wrapper;
    }

    hasModel(key) {
      return Boolean(this.models[key]);
    }

    cloneModel(key) {
      const proto = this.models[key];
      return proto ? proto.clone(true) : null;
    }

    getTiledTexture(key, repeatX, repeatY) {
      const base = this.textures[key];
      if (!base) return null;
      const cloned = base.clone();
      cloned.repeat.set(repeatX, repeatY);
      cloned.needsUpdate = true;
      return cloned;
    }
  }

  global.AssetManager = new AssetManager();
})(window);
