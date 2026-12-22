(function (global) {
  'use strict';

  /**
   * 외부 GLB 3D 모델 및 JPG 텍스처 통합 로더/캐시 매니저 (Three.js r147 UMD 호환)
   * - 품질 프로파일('fast' | 'balanced' | 'high') 지원:
   *   * fast(모바일 기본): 핵심 차량 4종 + 도로/인도 텍스처만 로드 + Lambert 셰이더 경량화
   *   * balanced(PC 기본): 차량 4종 + 빌딩 5종 로드 + PBR 노멀/러프니스 해제(Lambert 60fps 최적화)
   *   * high(고품질): 13종 전체 GLB 3D 모델 로드
   */
  const MODEL_SPECS = {
    player_car: { path: 'assets/models/player_car.glb', fitAxis: 'z', targetSize: 4.3, rotY: Math.PI, essential: true, balanced: true },
    luxury_sedan: { path: 'assets/models/luxury_sedan.glb', fitAxis: 'z', targetSize: 4.65, rotY: 0, essential: true, balanced: true },
    luxury_suv: { path: 'assets/models/luxury_suv.glb', fitAxis: 'z', targetSize: 4.55, rotY: 0, essential: true, balanced: true },
    luxury_roadster: { path: 'assets/models/luxury_roadster.glb', fitAxis: 'z', targetSize: 4.40, rotY: 0, essential: true, balanced: true },
    luxury_hyper: { path: 'assets/models/luxury_hyper.glb', fitAxis: 'z', targetSize: 4.45, rotY: 0, essential: true, balanced: true },
    moto_superbike: { path: 'assets/models/moto_superbike.glb', fitAxis: 'z', targetSize: 2.55, rotY: 0, essential: true, balanced: true },
    moto_cruiser: { path: 'assets/models/moto_cruiser.glb', fitAxis: 'z', targetSize: 2.65, rotY: 0, essential: true, balanced: true },
    santa_sleigh: { path: 'assets/models/santa_sleigh.glb', fitAxis: 'z', targetSize: 4.80, rotY: 0, essential: true, balanced: true },
    ai_car_01: { path: 'assets/models/ai_car_01.glb', fitAxis: 'z', targetSize: 4.2, rotY: Math.PI, essential: true, balanced: true },
    ai_car_02: { path: 'assets/models/ai_car_02.glb', fitAxis: 'z', targetSize: 4.4, rotY: Math.PI, essential: true, balanced: true },
    ai_car_03: { path: 'assets/models/ai_car_03.glb', fitAxis: 'z', targetSize: 4.2, rotY: Math.PI, essential: true, balanced: true },
    building_01: { path: 'assets/models/building_01.glb', fitAxis: 'y', targetSize: 12.5, rotY: 0, essential: false, balanced: true },
    building_02: { path: 'assets/models/building_02.glb', fitAxis: 'y', targetSize: 18.0, rotY: 0, essential: false, balanced: true },
    building_03: { path: 'assets/models/building_03.glb', fitAxis: 'y', targetSize: 16.5, rotY: 0, essential: false, balanced: true },
    building_04: { path: 'assets/models/building_04.glb', fitAxis: 'y', targetSize: 27.0, rotY: 0, essential: false, balanced: true },
    building_05: { path: 'assets/models/building_05.glb', fitAxis: 'y', targetSize: 22.0, rotY: 0, essential: false, balanced: true },
    tree_01: { path: 'assets/models/tree_01.glb', fitAxis: 'y', targetSize: 5.4, rotY: 0, essential: false, balanced: false },
    tree_02: { path: 'assets/models/tree_02.glb', fitAxis: 'y', targetSize: 6.2, rotY: 0, essential: false, balanced: false },
    street_lamp: { path: 'assets/models/street_lamp.glb', fitAxis: 'y', targetSize: 6.4, rotY: 0, essential: false, balanced: false },
    traffic_light: { path: 'assets/models/traffic_light.glb', fitAxis: 'y', targetSize: 5.2, rotY: 0, essential: false, balanced: false }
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
     * 지정 품질 프로파일('fast' | 'balanced' | 'high')에 맞춰 GLB 모델과 텍스처 로딩
     * @param {(loaded: number, total: number) => void} onProgress
     * @param {'fast' | 'balanced' | 'high'} quality
     */
    loadAll(onProgress, quality) {
      const isMobile = Boolean(global.GAME_CONFIG && global.GAME_CONFIG.IS_MOBILE);
      const targetQuality = (quality === 'fast' || quality === 'balanced' || quality === 'high')
        ? quality
        : (isMobile ? 'fast' : 'balanced');

      const rank = { fast: 1, balanced: 2, high: 3 };
      const curRank = rank[this.loadedQuality] || 0;
      const targetRank = rank[targetQuality];

      // 이미 요청 수준 이상의 에셋이 로드되어 있으면 프로파일만 갱신하고 즉시 완료
      if (this.isLoaded && curRank >= targetRank) {
        this.loadedQuality = targetQuality;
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

      // fast: 차량 4종 / balanced: 차량 4종+빌딩 5종(가로수·폴대 소품 제외) / high: 전체 13종
      const modelEntries = Object.entries(MODEL_SPECS).filter(([key, spec]) => {
        if (this.models[key]) return false;
        if (targetQuality === 'fast' && !spec.essential) return false;
        if (targetQuality === 'balanced' && !spec.balanced) return false;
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

      const useLightShading = targetQuality !== 'high';
      const maxTexSize = targetQuality === 'high' ? 1024 : 512;

      const modelPromises = modelEntries.map(([key, spec]) =>
        new Promise((resolve) => {
          gltfLoader.load(
            spec.path,
            (gltf) => {
              this.models[key] = this._normalizeModel(gltf.scene, spec, useLightShading, maxTexSize);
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
              this._downscaleTexture(tex, maxTexSize);
              tex.wrapS = THREE.RepeatWrapping;
              tex.wrapT = THREE.RepeatWrapping;
              tex.encoding = THREE.sRGBEncoding;
              tex.anisotropy = useLightShading ? 1 : 2;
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

    _downscaleTexture(tex, maxDim) {
      if (!tex || !tex.image || typeof document === 'undefined') return tex;
      const img = tex.image;
      const w = img.width || img.videoWidth || 0;
      const h = img.height || img.videoHeight || 0;
      if (w <= maxDim && h <= maxDim) return tex;

      const scale = maxDim / Math.max(w, h);
      const nw = Math.max(64, Math.round(w * scale));
      const nh = Math.max(64, Math.round(h * scale));
      try {
        const canvas = document.createElement('canvas');
        canvas.width = nw;
        canvas.height = nh;
        const ctx = canvas.getContext('2d');
        if (ctx && typeof ctx.drawImage === 'function') {
          ctx.drawImage(img, 0, 0, nw, nh);
          tex.image = canvas;
          tex.needsUpdate = true;
        }
      } catch (err) {
        // 리사이즈 불가 시 원본 유지
      }
      return tex;
    }

    /**
     * 모델 바운딩 박스 기준 자동 스케일 + 바닥(y=0) 중앙 정렬 + 텍스처 축소/경량 PBR 최적화
     */
    _normalizeModel(rawScene, spec, lightweightShading, maxTexSize) {
      const THREE = global.THREE;
      const wrapper = new THREE.Group();
      const texLimit = maxTexSize || 512;

      rawScene.traverse((node) => {
        if (node.isMesh && node.material) {
          const mats = Array.isArray(node.material) ? node.material : [node.material];
          const updatedMats = mats.map((mat) => {
            if (mat.map) {
              this._downscaleTexture(mat.map, texLimit);
            }
            if (lightweightShading) {
              // 모바일에서는 고비용 PBR 노멀/러프니스/메탈니스 맵을 해제하고 가벼운 Lambert 셰이더로 변환
              const lambert = new THREE.MeshLambertMaterial({
                name: mat.name || '',
                color: mat.color ? mat.color.clone() : new THREE.Color(0xffffff),
                map: mat.map || null,
                emissive: mat.emissive ? mat.emissive.clone() : new THREE.Color(0x000000),
                transparent: Boolean(mat.transparent),
                opacity: typeof mat.opacity === 'number' ? mat.opacity : 1,
                vertexColors: Boolean(mat.vertexColors),
                side: typeof mat.side === 'number' ? mat.side : THREE.FrontSide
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
