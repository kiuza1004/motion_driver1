(function (global) {
  'use strict';

  const HAND_CONNECTIONS_FALLBACK = [
    [0, 1], [1, 2], [2, 3], [3, 4],
    [0, 5], [5, 6], [6, 7], [7, 8],
    [5, 9], [9, 10], [10, 11], [11, 12],
    [9, 13], [13, 14], [14, 15], [15, 16],
    [13, 17], [17, 18], [18, 19], [19, 20],
    [0, 17]
  ];

  const FINGERTIP_INDICES = [8, 12, 16, 20];

  /**
   * 웹캠 + MediaPipe Hands 기반 모션캡쳐 컨트롤러
   * - 양손 손바닥 중심을 이은 직선의 기울기로 조향각 계산
   * - 손바닥 크기 대비 손끝 거리 비율(스케일 불변)로 주먹/펼침 제스처 판정
   * - EMA 필터 + 데드존으로 미세 떨림 제거
   */
  class MotionController {
    constructor(videoEl, canvasEl, callbacks) {
      this.video = videoEl;
      this.canvas = canvasEl;
      this.ctx = canvasEl.getContext('2d');
      this.callbacks = callbacks || {};

      this.config = global.GAME_CONFIG.MOTION;
      this.hands = null;
      this.stream = null;
      this.isRunning = false;
      this.isProcessingFrame = false;
      this.lastInferenceTime = 0;
      this.rafId = null;

      this.sensitivity = 1.0;
      this.controlMode = 'motion_grip'; // 'motion_grip' | 'motion_auto'

      this.state = {
        steer: 0,           // -1 (좌) ~ +1 (우)
        steerDeg: 0,        // 시각 표시용 각도
        throttle: 0,        // 0 ~ 1
        brake: 0,           // 0 ~ 1
        handsDetected: 0,
        gestureText: '양손을 화면에 보여주세요',
        lastValidTime: 0
      };
    }

    setSensitivity(value) {
      this.sensitivity = Math.max(0.5, Math.min(2.0, Number(value) || 1.0));
    }

    setControlMode(mode) {
      this.controlMode = mode;
    }

    getState() {
      const now = performance.now();
      const elapsed = now - this.state.lastValidTime;

      // 양손이 시야에서 잠시 벗어나면 유예 시간 후 서서히 중립 복귀
      if (this.state.handsDetected < 2 && elapsed > this.config.LOST_HAND_GRACE_MS) {
        this.state.steer *= 0.88;
        this.state.steerDeg *= 0.88;
        if (Math.abs(this.state.steer) < 0.01) {
          this.state.steer = 0;
          this.state.steerDeg = 0;
        }
        this.state.throttle = 0;
        this.state.brake = 0;
      }

      return {
        steer: this.state.steer,
        steerDeg: this.state.steerDeg,
        throttle: this.state.throttle,
        brake: this.state.brake,
        handsDetected: this.state.handsDetected,
        gestureText: this.state.gestureText
      };
    }

    async start() {
      if (this.isRunning) return;

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('이 브라우저는 웹캠 API(getUserMedia)를 지원하지 않습니다. localhost 또는 HTTPS 환경에서 실행해 주세요.');
      }

      if (typeof global.Hands !== 'function') {
        throw new Error('MediaPipe Hands 라이브러리를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.');
      }

      this._notifyStatus('warning', '카메라 초기화 중...');

      try {
        this.stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: this.config.CAMERA_WIDTH },
            height: { ideal: this.config.CAMERA_HEIGHT },
            facingMode: 'user'
          },
          audio: false
        });
      } catch (err) {
        this._notifyStatus('offline', '카메라 연결 실패');
        throw new Error(this._formatCameraError(err));
      }

      this.video.srcObject = this.stream;
      await this.video.play();

      if (!this.hands) {
        this.hands = new global.Hands({
          locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4/${file}`
        });

        this.hands.setOptions({
          maxNumHands: 2,
          modelComplexity: 0,
          minDetectionConfidence: 0.6,
          minTrackingConfidence: 0.55
        });

        this.hands.onResults((results) => this._onResults(results));
      }

      this.isRunning = true;
      this._notifyStatus('online', '모션캡쳐 활성');
      this._scheduleNextFrame();
    }

    stop() {
      this.isRunning = false;
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }

      if (this.stream) {
        this.stream.getTracks().forEach((track) => track.stop());
        this.stream = null;
      }

      this.video.srcObject = null;
      this.state.steer = 0;
      this.state.steerDeg = 0;
      this.state.throttle = 0;
      this.state.brake = 0;
      this.state.handsDetected = 0;
      this._notifyStatus('offline', '카메라 중지됨');
    }

    _scheduleNextFrame() {
      if (!this.isRunning) return;
      this.rafId = requestAnimationFrame((ts) => this._tick(ts));
    }

    async _tick(timestamp) {
      if (!this.isRunning) return;

      // 비전 추론은 최대 ~25fps로 제한하여 60fps 게임 루프 성능 보장
      const minIntervalMs = 40;
      if (
        !this.isProcessingFrame &&
        this.video.readyState >= 2 &&
        timestamp - this.lastInferenceTime >= minIntervalMs
      ) {
        this.isProcessingFrame = true;
        this.lastInferenceTime = timestamp;
        try {
          await this.hands.send({ image: this.video });
        } catch (err) {
          // 간헐적 프레임 오류는 무시하고 다음 프레임 진행
        } finally {
          this.isProcessingFrame = false;
        }
      }

      this._scheduleNextFrame();
    }

    _onResults(results) {
      const landmarksList = results.multiHandLandmarks || [];
      this.state.handsDetected = landmarksList.length;

      // 거울 좌표계(mx = 1 - x)로 변환된 손 정보 계산
      const handsData = landmarksList.map((lm) => this._analyzeSingleHand(lm));
      handsData.sort((a, b) => a.centerX - b.centerX);

      if (handsData.length >= 2) {
        const leftHand = handsData[0];
        const rightHand = handsData[handsData.length - 1];
        this._updateControlsFromTwoHands(leftHand, rightHand);
        this._notifyStatus('online', '양손 인식 완료');
      } else if (handsData.length === 1) {
        this.state.gestureText = '한 손만 인식됨 · 양손을 보여주세요';
        this._notifyStatus('warning', '한 손만 인식됨');
      } else {
        this.state.gestureText = '양손을 카메라 앞에 들어주세요';
        this._notifyStatus('warning', '손 탐색 중...');
      }

      this._drawPreview(results.image, handsData);

      if (typeof this.callbacks.onGestureUpdate === 'function') {
        this.callbacks.onGestureUpdate(this.state.gestureText);
      }
    }

    _analyzeSingleHand(landmarks) {
      const wrist = landmarks[0];
      const middleMcp = landmarks[9];

      // 거울 화면 기준 손바닥 중심 좌표
      const centerX = 1 - (wrist.x + middleMcp.x) * 0.5;
      const centerY = (wrist.y + middleMcp.y) * 0.5;

      // 손바닥 기준 길이 (카메라 거리 변화에 영향 받지 않도록 정규화)
      const palmSize = Math.max(
        0.001,
        Math.hypot(middleMcp.x - wrist.x, middleMcp.y - wrist.y)
      );

      let tipDistSum = 0;
      for (let i = 0; i < FINGERTIP_INDICES.length; i += 1) {
        const tip = landmarks[FINGERTIP_INDICES[i]];
        tipDistSum += Math.hypot(tip.x - wrist.x, tip.y - wrist.y);
      }
      const openRatio = (tipDistSum / FINGERTIP_INDICES.length) / palmSize;

      let pose = 'NEUTRAL';
      if (openRatio < this.config.GRIP_FIST_RATIO) {
        pose = 'FIST';
      } else if (openRatio > this.config.GRIP_OPEN_RATIO) {
        pose = 'OPEN';
      }

      return {
        landmarks,
        centerX,
        centerY,
        openRatio,
        pose
      };
    }

    _updateControlsFromTwoHands(leftHand, rightHand) {
      const dx = Math.max(0.02, rightHand.centerX - leftHand.centerX);
      const dy = rightHand.centerY - leftHand.centerY;

      // 시계 방향(우회전) => rightHand가 내려가므로 dy > 0 => 양수 각도
      const rawDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
      const deadzone = this.config.DEADZONE_DEG;

      let effectiveDeg = 0;
      if (Math.abs(rawDeg) > deadzone) {
        effectiveDeg = rawDeg - Math.sign(rawDeg) * deadzone;
      }

      const maxDeg = this.config.MAX_STEER_DEG / this.sensitivity;
      const targetSteer = Math.max(-1, Math.min(1, effectiveDeg / maxDeg));
      const targetSteerDeg = Math.max(-90, Math.min(90, targetSteer * 75));

      // EMA 지수이동평균으로 떨림 제거
      const alpha = this.config.EMA_ALPHA;
      this.state.steer = this.state.steer + (targetSteer - this.state.steer) * alpha;
      this.state.steerDeg = this.state.steerDeg + (targetSteerDeg - this.state.steerDeg) * alpha;
      this.state.lastValidTime = performance.now();

      const bothOpen = leftHand.pose === 'OPEN' && rightHand.pose === 'OPEN';
      const anyFist = leftHand.pose === 'FIST' || rightHand.pose === 'FIST';

      if (this.controlMode === 'motion_auto') {
        if (bothOpen) {
          this.state.throttle = 0;
          this.state.brake = 1;
          this.state.gestureText = '브레이크 (양손 펼침)';
        } else {
          this.state.throttle = 1;
          this.state.brake = 0;
          this.state.gestureText = '자동 가속 주행 중';
        }
      } else {
        if (bothOpen) {
          this.state.throttle = 0;
          this.state.brake = 1;
          this.state.gestureText = '브레이크 (양손 펼침)';
        } else if (anyFist) {
          this.state.throttle = 1;
          this.state.brake = 0;
          this.state.gestureText = '가속 중 (핸들 쥐기)';
        } else {
          this.state.throttle = 0;
          this.state.brake = 0;
          this.state.gestureText = '탄력 주행 (주먹=가속 / 펼침=정지)';
        }
      }
    }

    _drawPreview(videoImage, handsData) {
      const ctx = this.ctx;
      const w = this.canvas.width;
      const h = this.canvas.height;

      ctx.save();
      ctx.clearRect(0, 0, w, h);

      // 좌우 반전된 웹캠 배경 그리기
      if (videoImage) {
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(videoImage, 0, 0, w, h);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      }

      // 반투명 어두운 필터로 관절 가독성 확보
      ctx.fillStyle = 'rgba(2, 6, 23, 0.28)';
      ctx.fillRect(0, 0, w, h);

      // 양손을 잇는 가상 핸들 바 그리기
      if (handsData.length >= 2) {
        const left = handsData[0];
        const right = handsData[handsData.length - 1];
        const lx = left.centerX * w;
        const ly = left.centerY * h;
        const rx = right.centerX * w;
        const ry = right.centerY * h;

        ctx.strokeStyle = this.state.brake > 0 ? '#f43f5e' : this.state.throttle > 0 ? '#22c55e' : '#38bdf8';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(rx, ry);
        ctx.stroke();

        // 핸들 중심점
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc((lx + rx) * 0.5, (ly + ry) * 0.5, 5, 0, Math.PI * 2);
        ctx.fill();
      }

      // 각 손의 관절 및 포즈 색상 표시
      handsData.forEach((hand) => {
        const color =
          hand.pose === 'FIST' ? '#22c55e' : hand.pose === 'OPEN' ? '#f43f5e' : '#38bdf8';

        ctx.strokeStyle = 'rgba(226, 232, 240, 0.65)';
        ctx.lineWidth = 1.6;
        for (let i = 0; i < HAND_CONNECTIONS_FALLBACK.length; i += 1) {
          const pair = HAND_CONNECTIONS_FALLBACK[i];
          const a = hand.landmarks[pair[0]];
          const b = hand.landmarks[pair[1]];
          ctx.beginPath();
          ctx.moveTo((1 - a.x) * w, a.y * h);
          ctx.lineTo((1 - b.x) * w, b.y * h);
          ctx.stroke();
        }

        ctx.fillStyle = color;
        for (let i = 0; i < hand.landmarks.length; i += 1) {
          const p = hand.landmarks[i];
          ctx.beginPath();
          ctx.arc((1 - p.x) * w, p.y * h, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }

        // 손바닥 중심 링
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(hand.centerX * w, hand.centerY * h, 10, 0, Math.PI * 2);
        ctx.stroke();
      });

      ctx.restore();
    }

    _notifyStatus(level, text) {
      if (typeof this.callbacks.onStatusChange === 'function') {
        this.callbacks.onStatusChange(level, text);
      }
    }

    _formatCameraError(err) {
      if (!err) return '웹캠을 열 수 없습니다.';
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        return '카메라 권한이 거부되었습니다. 브라우저 주소창에서 카메라 권한을 허용하거나 키보드 모드를 선택해 주세요.';
      }
      if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        return '연결된 웹캠을 찾을 수 없습니다. 웹캠 연결을 확인하거나 키보드 모드를 선택해 주세요.';
      }
      if (err.name === 'NotReadableError') {
        return '다른 프로그램에서 웹캠을 사용 중입니다. 해당 프로그램을 종료한 뒤 다시 시도해 주세요.';
      }
      return `카메라 오류: ${err.message || err.name}`;
    }
  }

  global.MotionController = MotionController;
})(window);
