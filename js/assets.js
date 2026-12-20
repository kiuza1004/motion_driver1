(function (global) {
  'use strict';

  /**
   * 외부 GLB 3D 모델 및 JPG 텍스처 통합 로더/캐시 매니저 (Three.js r147 UMD 호환)
   * - 품질 프로파일('fast' | 'high') 지원:
   *   * fast(모바일 기본): 핵심 차량 4종 + 도로/인도 텍스처만 로드(초기 로딩 75% 절감) + PBR 맵을 Lambert로 경량화
   *   * high(PC 기본): 13종 전체 GLB 3D 모델 로드
   */
  const MODEL_SPECS = {
    player_car: { path: 'assets/models/player_car.glb', fitAxis: 'z', targetSize: 4.3, rotY: Math.PI, essential: true },
    ai_car_01: { path: 'assets/models/ai_car_01.glb', fitAxis: 'z', targetSize: 4.2, rotY: Math.PI, essential: true },
    ai_car_02: { path: 'assets/models/ai_car_02.glb', fitAxis: 'z', targetSize: 4.4, rotY: Math.PI, essential: true },
    ai_car_03: { path: 'assets/models/ai_car_03.glb', fitAxis: 'z', targetSize: 4.2, rotY: Math.PI, essential: true },
    building_01: { path: 'assets/models/building_01.glb', fitAxis: 'y', targetSize: 12.5, rotY: 0, essential: false },
    building_02: { path: 'assets/models/building_02.glb', fitAxis: 'y', targetSize: 18.0, rotY: 0, essential: false },
    building_03: { path: 'assets/models/building_03.glb', fitAxis: 'y', targetSize: 16.5, rotY: 0, essential: false },
    building_04: { path: 'assets/models/building_04.glb', fitAxis: 'y', targetSize: 27.0, rotY: 0, essential: false },
    building_05: { path: 'assets/models/building_05.glb', fitAxis: 'y', targetSize: 22.0, rotY: 0, essential: false },
    tree_01: { path: 'assets/models/tree_01.glb', fitAxis: 'y', targetSize: 5.4, rotY: 0, essential: false },
    tree_02: { path: 'assets/models/tree_02.glb', fitAxis: 'y', targetSize: 6.2, rotY: 0, essential: false },
    street_lamp: { path: 'assets/models/street_lamp.glb', fitAxis: 'y', targetSize: 6.4, rotY: 0, essential: false },
    traffic_light: { path: 'assets/models/traffic_light.glb', fitAxis: 'y', targetSize: 5.2, rotY: 0, essential: false }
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
      this.loadedQuality = null;
      this.loadingPromise = null;
    }

    /**
     * 지정 품질 프로파일('fast' | 'high')에 맞춰 GLB 모델과 텍스처 로딩
     * @param {(loaded: number, total: number) => void} onProgress
     * @param {'fast' | 'high'} quality
     */
    loadAll(onProgress, quality) {
      const isMobile = Boolean(global.GAME_CONFIG && global.GAME_CONFIG.IS_MOBILE);
      const targetQuality = quality === 'fast' || quality === 'high'
        ? quality
        : (isMobile ? 'fast' : 'high');

      // 이미 같은 품질 또는 더 높은(high) 품질이 로드되어 있으면 즉시 완료
      if (this.isLoaded && (this.loadedQuality === targetQuality || this.loadedQuality === 'high')) {
        if (typeof onProgress === 'function') {
          onProgress(1, 1);
        }
        return Promise.resolve(this);
      }

      if (this.loadingPromise && this.loadedQuality === targetQuality) {
        return this.loadingPromise;
      }

      const THREE = global.THREE;
      if (!THREE || !THREE.GLTFLoader) {
        this.isLoaded = true;
        this.loadedQuality = targetQuality;
        return Promise.resolve(this);
      }

      const gltfLoader = new THREE.GLTFLoader();
      const texLoader = new THREE.TextureLoader();

      // fast 프로파일: 필수 차량 4종 + 텍스처만 로드 (이미 로드된 모델은 재로드 생략)
      const modelEntries = Object.entries(MODEL_SPECS).filter(([key, spec]) => {
        if (this.models[key]) return false;
        if (targetQuality === 'fast' && !spec.essential) return false;
        if (isMobile && key === 'traffic_light') return false;
        return true;
      });
      const texEntries = Object.entries(TEXTURE_SPECS).filter(([key]) => !this.textures[key]);
      const total = modelEntries.length + texEntries.length;

      if (total === 0) {
        this.isLoaded = true;
        this.loadedQuality = targetQuality;
        if (typeof onProgress === 'function') onProgress(1, 1);
        return Promise.resolve(this);
      }

      let loaded = 0;
      const report = () => {
        loaded += 1;
        if (typeof onProgress === 'function') {
          onProgress(loaded, total);
        }
      };

      const isFast = targetQuality === 'fast';

      const modelPromises = modelEntries.map(([key, spec]) =>
        new Promise((resolve) => {
          gltfLoader.load(
            spec.path,
            (gltf) => {
              this.models[key] = this._normalizeModel(gltf.scene, spec, isFast);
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
              tex.anisotropy = isFast ? 1 : 4;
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

      this.loadedQuality = targetQuality;
      this.loadingPromise = Promise.all([...modelPromises, ...texPromises]).then(() => {
        this.isLoaded = true;
        this.loadingPromise = null;
        return this;
      });

      return this.loadingPromise;
    }

    /**
     * 모델 바운딩 박스 기준 자동 스케일 + 바닥(y=0) 중앙 정렬 + 모바일/경량 PBR 머티리얼 최적화
     */
    _normalizeModel(rawScene, spec, lightweightShading) {
      const THREE = global.THREE;
      const wrapper = new THREE.Group();

      rawScene.traverse((node) => {
        if (node.isMesh && node.material) {
          const mats = Array.isArray(node.material) ? node.material : [node.material];
          const updatedMats = mats.map((mat) => {
            if (lightweightShading) {
              // 모바일에서는 고비용 PBR 노멀/러프니스/메탈니스 맵을 해제하고 가벼운 Lambert 셰이더로 변환
              const lambert = new THREE.MeshLambertMaterial({
                color: mat.color ? mat.color.clone() : new THREE.Color(0xffffff),
                map: mat.map || null,
                emissive: mat.emissive ? mat.emissive.clone() : new THREE.Color(0x000000),
                transparent: Boolean(mat.transparent),
                opacity: typeof mat.opacity === 'number' ? mat.opacity : 1
              });
              if (mat.normalMap) mat.normalMap.dispose();
              if (mat.roughnessMap) mat.roughnessMap.dispose();
              if (mat.metalnessMap) mat.metalnessMap.dispose();
              if (mat.aoMap) mat.aoMap.dispose();
              mat.dispose();
              return lambert;
            }

            if (typeof mat.metalness === 'number') {
              mat.metalness = Math.min(mat.metalness, 0.25);
            }
            if (typeof mat.roughness === 'number') {
              mat.roughness = Math.max(mat.roughness, 0.45);
            }
            mat.needsUpdate = true;
            return mat;
          });
          node.material = Array.isArray(node.material) ? updatedMats : updatedMats[0];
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
