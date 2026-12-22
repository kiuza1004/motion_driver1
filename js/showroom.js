(function (global) {
  'use strict';

  /**
   * 3D 차고(쇼룸) 360° 턴테이블 뷰어 (Three.js r147 · 비용 0원)
   * - 차종 선택 시 자동 360° 회전, 마우스 드래그/모바일 터치 자유 회전, 휠/핀치/버튼 확대·축소 지원
   * - 닫힘 상태에서는 requestAnimationFrame을 완전히 중지해 주행 프레임에 영향 없음
   */
  class VehicleShowroom {
    constructor(stageEl, callbacks) {
      this.stageEl = stageEl;
      this.callbacks = callbacks || {};

      this.scene = null;
      this.camera = null;
      this.renderer = null;
      this.turntable = null;
      this.vehicleGroup = null;

      this.isOpen = false;
      this.autoRotate = true;
      this.vehicleId = 'luxury_gt';

      // 카메라 오빗 상태 (전방 40° 얼짱 각도 시작)
      this.orbitYaw = 0.68;
      this.orbitPitch = 0.24;
      this.camDist = 5.4;
      this.targetCamDist = 5.4;
      this.velYaw = 0;
      this.velPitch = 0;
      this.popProgress = 1;

      this.rafId = null;
      this.lastTime = 0;
      this.pointers = new Map();
      this.lastPinchDist = null;
      this.lastDragTime = 0;

      this._onResize = this._handleResize.bind(this);
      this._onPointerDown = this._handlePointerDown.bind(this);
      this._onPointerMove = this._handlePointerMove.bind(this);
      this._onPointerUp = this._handlePointerUp.bind(this);
      this._onWheel = this._handleWheel.bind(this);
    }

    _ensureInit() {
      if (this.renderer || typeof global.THREE === 'undefined' || !this.stageEl) return;
      const THREE = global.THREE;

      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0x07101f);
      this.scene.fog = new THREE.Fog(0x07101f, 12, 28);

      const w = this.stageEl.clientWidth || 640;
      const h = this.stageEl.clientHeight || 420;
      this.camera = new THREE.PerspectiveCamera(44, w / h, 0.1, 60);

      this.renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance'
      });
      this.renderer.setSize(w, h);
      this.renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, 1.75));
      this.renderer.outputEncoding = THREE.sRGBEncoding;
      this.stageEl.innerHTML = '';
      this.stageEl.appendChild(this.renderer.domElement);

      // 스튜디오 3점 조명 (상단 확산광 + 주광 + 림라이트)
      const hemi = new THREE.HemisphereLight(0xf8fafc, 0x1e293b, 1.05);
      this.scene.add(hemi);

      const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.35);
      keyLight.position.set(5, 8, 6);
      this.scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.85);
      rimLight.position.set(-6, 4, -6);
      this.scene.add(rimLight);

      // 원형 턴테이블 스테이지 & 스튜디오 바닥
      const studioFloor = new THREE.Mesh(
        new THREE.CircleGeometry(32, 48),
        new THREE.MeshStandardMaterial({ color: 0x09111e, metalness: 0.35, roughness: 0.72 })
      );
      studioFloor.rotation.x = -Math.PI / 2;
      studioFloor.position.y = -0.14;
      this.scene.add(studioFloor);

      this.turntable = new THREE.Group();
      const deck = new THREE.Mesh(
        new THREE.CylinderGeometry(3.05, 3.22, 0.14, 48),
        new THREE.MeshStandardMaterial({ color: 0x132038, metalness: 0.55, roughness: 0.35 })
      );
      deck.position.y = -0.07;
      this.turntable.add(deck);

      const glowRing = new THREE.Mesh(
        new THREE.RingGeometry(2.96, 3.08, 48),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide })
      );
      glowRing.rotation.x = -Math.PI / 2;
      glowRing.position.y = 0.005;
      this.turntable.add(glowRing);

      const innerRing = new THREE.Mesh(
        new THREE.RingGeometry(2.1, 2.16, 48),
        new THREE.MeshBasicMaterial({ color: 0x1e3a5f, side: THREE.DoubleSide })
      );
      innerRing.rotation.x = -Math.PI / 2;
      innerRing.position.y = 0.004;
      this.turntable.add(innerRing);

      this.scene.add(this.turntable);

      const domEl = this.renderer.domElement;
      domEl.style.touchAction = 'none';
      domEl.addEventListener('pointerdown', this._onPointerDown);
      domEl.addEventListener('pointermove', this._onPointerMove);
      domEl.addEventListener('pointerup', this._onPointerUp);
      domEl.addEventListener('pointercancel', this._onPointerUp);
      domEl.addEventListener('wheel', this._onWheel, { passive: false });
      global.addEventListener('resize', this._onResize);
    }

    open(vehicleId) {
      this._ensureInit();
      this.isOpen = true;
      this.orbitYaw = 0.68;
      this.orbitPitch = 0.24;
      this.velYaw = 0;
      this.velPitch = 0;
      this.setVehicle(vehicleId || this.vehicleId);
      this._handleResize();

      if (this.rafId === null) {
        this.lastTime = performance.now();
        const loop = (now) => {
          if (!this.isOpen) {
            this.rafId = null;
            return;
          }
          const dt = Math.min(0.05, (now - this.lastTime) / 1000);
          this.lastTime = now;
          this._tick(dt, now);
          this.rafId = requestAnimationFrame(loop);
        };
        this.rafId = requestAnimationFrame(loop);
      }
    }

    close() {
      this.isOpen = false;
      this.pointers.clear();
      this.lastPinchDist = null;
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    }

    setVehicle(vehicleId) {
      this._ensureInit();
      this.vehicleId = vehicleId || 'luxury_gt';
      if (!this.turntable || !global.VehicleBuilder) return;

      if (this.vehicleGroup) {
        this.turntable.remove(this.vehicleGroup);
        this.vehicleGroup = null;
      }

      const built = global.VehicleBuilder.buildPlayerVehicle(this.vehicleId, {
        isLightweight: false
      });
      this.vehicleGroup = built.root;
      // 쇼룸 진입 시 헤드라이트·브레이크등 은은한 점등 연출
      if (built.brakeLightMat) {
        built.brakeLightMat.color.setHex(0xdc2626);
      }
      this.turntable.add(this.vehicleGroup);

      const meta = built.meta;
      this.targetCamDist = meta.camDistShowroom || (meta.isMoto ? 4.2 : 5.5);
      this.camDist = this.targetCamDist;
      this.popProgress = 0;

      if (typeof this.callbacks.onVehicleChanged === 'function') {
        this.callbacks.onVehicleChanged(meta);
      }
    }

    setAutoRotate(enabled) {
      this.autoRotate = Boolean(enabled);
    }

    zoomBy(delta) {
      this.targetCamDist = Math.max(3.2, Math.min(8.5, this.targetCamDist + delta));
    }

    resetView() {
      const meta = global.VehicleBuilder
        ? global.VehicleBuilder.getVehicleMeta(this.vehicleId)
        : { isMoto: false };
      this.orbitYaw = 0.68;
      this.orbitPitch = 0.24;
      this.targetCamDist = meta.camDistShowroom || (meta.isMoto ? 4.2 : 5.5);
      this.velYaw = 0;
      this.velPitch = 0;
    }

    _handlePointerDown(e) {
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (e.target && e.target.setPointerCapture) {
        try { e.target.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ }
      }
      this.lastPinchDist = null;
      this.velYaw = 0;
      this.velPitch = 0;
    }

    _handlePointerMove(e) {
      if (!this.pointers.has(e.pointerId)) return;
      const prev = this.pointers.get(e.pointerId);
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.lastDragTime = performance.now();

      if (this.pointers.size === 2) {
        const pts = [...this.pointers.values()];
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (this.lastPinchDist !== null) {
          this.zoomBy((this.lastPinchDist - dist) * 0.015);
        }
        this.lastPinchDist = dist;
        return;
      }

      if (this.pointers.size === 1) {
        const dYaw = -dx * 0.0085;
        const dPitch = dy * 0.0065;
        this.orbitYaw += dYaw;
        this.orbitPitch = Math.max(0.08, Math.min(0.88, this.orbitPitch + dPitch));
        this.velYaw = dYaw * 16;
        this.velPitch = dPitch * 16;
      }
    }

    _handlePointerUp(e) {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) {
        this.lastPinchDist = null;
      }
    }

    _handleWheel(e) {
      e.preventDefault();
      this.zoomBy(e.deltaY * 0.0035);
    }

    _handleResize() {
      if (!this.renderer || !this.camera || !this.stageEl) return;
      const w = this.stageEl.clientWidth || 640;
      const h = this.stageEl.clientHeight || 420;
      if (w < 10 || h < 10) return;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    }

    _tick(dt, now) {
      if (!this.renderer || !this.scene || !this.camera) return;

      if (this.popProgress < 1 && this.vehicleGroup) {
        this.popProgress = Math.min(1, this.popProgress + dt * 5.2);
        const s = 0.88 + 0.12 * (1 - Math.pow(1 - this.popProgress, 3));
        this.vehicleGroup.scale.setScalar(s);
      }

      // 드래그 관성 감속 & 유휴 시 360° 자동 턴테이블 회전
      if (this.pointers.size === 0) {
        this.orbitYaw += this.velYaw * dt;
        this.orbitPitch = Math.max(0.08, Math.min(0.88, this.orbitPitch + this.velPitch * dt));
        const damp = Math.max(0, 1 - 6.5 * dt);
        this.velYaw *= damp;
        this.velPitch *= damp;

        if (this.autoRotate && now - this.lastDragTime > 1200) {
          this.orbitYaw += 0.42 * dt;
        }
      }

      this.camDist += (this.targetCamDist - this.camDist) * Math.min(1, 10 * dt);

      const cosP = Math.cos(this.orbitPitch);
      const cx = Math.sin(this.orbitYaw) * cosP * this.camDist;
      const cy = 0.62 + Math.sin(this.orbitPitch) * this.camDist;
      const cz = -Math.cos(this.orbitYaw) * cosP * this.camDist;

      this.camera.position.set(cx, cy, cz);
      this.camera.lookAt(0, 0.72, 0);
      this.renderer.render(this.scene, this.camera);
    }

    dispose() {
      this.close();
      global.removeEventListener('resize', this._onResize);
      if (this.renderer && this.renderer.domElement) {
        const domEl = this.renderer.domElement;
        domEl.removeEventListener('pointerdown', this._onPointerDown);
        domEl.removeEventListener('pointermove', this._onPointerMove);
        domEl.removeEventListener('pointerup', this._onPointerUp);
        domEl.removeEventListener('pointercancel', this._onPointerUp);
        domEl.removeEventListener('wheel', this._onWheel);
        this.renderer.dispose();
      }
      this.renderer = null;
      this.scene = null;
      this.camera = null;
    }
  }

  global.VehicleShowroom = VehicleShowroom;
})(window);
