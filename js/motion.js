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
  const FINGER_JOINTS = [
    [6, 8],   // 검지 PIP, TIP
    [10, 12], // 중지 PIP, TIP
    [14, 16], // 약지 PIP, TIP
    [18, 20]  // 소지 PIP, TIP
  ];

  /**
   * 웹캠 + MediaPipe Hands 기반 모션캡쳐 컨트롤러
   * - 양손 운전 모드: 양손 손바닥 중심을 이은 직선의 기울기로 조향각 계산
   * - 한손 운전 모드: 한 손 손바닥 중심의 화면 좌/우 위치로 조향각 계산
   * - 공통: 손바닥 크기 대비 손끝 거리 비율(스케일 불변)로 주먹/펼침 제스처 판정 + EMA 필터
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
      this.handMode = 'two_hand';       // 'two_hand' | 'one_hand'
      this.controlMode = 'motion_grip'; // 'motion_grip' | 'motion_auto'

      // 한손 운전 모드 자동 기준점(Anchor) 상태
      this.oneHandAnchorX = null;
      this.oneHandAnchorTilt = null;
      this.oneHandCalibCount = 0;
      this.previewVisible = true;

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

    setHandMode(mode) {
      this.handMode = mode === 'one_hand' ? 'one_hand' : 'two_hand';
      this.resetOneHandAnchor();
      this.state.steer = 0;
      this.state.steerDeg = 0;
      this.state.throttle = 0;
      this.state.brake = 0;
      if (this.hands) {
        this.hands.setOptions({
          maxNumHands: this.handMode === 'one_hand' ? 1 : 2
        });
      }
      this.state.gestureText =
        this.handMode === 'one_hand'
          ? '한 손을 카메라 앞에 들어주세요'
          : '양손을 카메라 앞에 들어주세요';
    }

    resetOneHandAnchor() {
      this.oneHandAnchorX = null;
      this.oneHandAnchorTilt = null;
      this.oneHandCalibCount = 0;
    }

    setControlMode(mode) {
      this.controlMode = mode;
    }

    setPreviewVisible(visible) {
      this.previewVisible = Boolean(visible);
    }

    getState() {
      const now = performance.now();
      const elapsed = now - this.state.lastValidTime;
      const requiredHands = this.handMode === 'one_hand' ? 1 : 2;

      // 필요한 손이 시야에서 벗어나면 브레이크 중엔 제동 유지, 가속 중엔 유예 후 부드럽게 해제
      if (this.state.handsDetected < requiredHands && elapsed > this.config.LOST_HAND_GRACE_MS) {
        if (this.handMode === 'one_hand') {
          this.resetOneHandAnchor();
        }
        this.state.steer *= 0.90;
        this.state.steerDeg *= 0.90;
        this.state.throttle *= 0.72;
        if (this.state.brake < 0.25) {
          this.state.brake *= 0.85;
        }
        if (Math.abs(this.state.steer) < 0.01) {
          this.state.steer = 0;
          this.state.steerDeg = 0;
        }
        if (this.state.throttle < 0.01) this.state.throttle = 0;
        if (this.state.brake < 0.01) this.state.brake = 0;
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
          maxNumHands: this.handMode === 'one_hand' ? 1 : 2,
          modelComplexity: 0,
          minDetectionConfidence: 0.6,
          minTrackingConfidence: 0.55
        });

        this.hands.onResults((results) => this._onResults(results));
      } else {
        this.hands.setOptions({
          maxNumHands: this.handMode === 'one_hand' ? 1 : 2
        });
      }

      this.isRunning = true;
      this._notifyStatus('online', this.handMode === 'one_hand' ? '한손 모션캡쳐 활성' : '양손 모션캡쳐 활성');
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
      this.resetOneHandAnchor();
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

      // 비전 추론 주기 제한 (데스크톱 ~25fps, 모바일 ~13fps로 발열/CPU 부하 대폭 감소)
      const minIntervalMs = this.config.INFERENCE_INTERVAL_MS || 40;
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

      if (this.handMode === 'one_hand') {
        if (handsData.length >= 1) {
          this._updateControlsFromOneHand(handsData[0]);
          this._notifyStatus('online', '한손 인식 완료');
        } else {
          this.state.gestureText = '한 손을 카메라 앞에 들어주세요';
          this._notifyStatus('warning', '손 탐색 중...');
        }
      } else {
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
      }

      if (this.previewVisible) {
        this._drawPreview(results.image, handsData);
      }

      if (typeof this.callbacks.onGestureUpdate === 'function') {
        const pedalState =
          this.state.brake > 0.1 ? 'brake' : this.state.throttle > 0.1 ? 'gas' : 'neutral';
        this.callbacks.onGestureUpdate(this.state.gestureText, pedalState);
      }
    }

    _analyzeSingleHand(landmarks) {
      const wrist = landmarks[0];
      const middleMcp = landmarks[9];

      // 거울 화면 기준 손바닥 중심 좌표
      const wristMx = 1 - wrist.x;
      const mcpMx = 1 - middleMcp.x;
      const centerX = (wristMx + mcpMx) * 0.5;
      const centerY = (wrist.y + middleMcp.y) * 0.5;

      // 손목(0) -> 중지 관절(9) 손바닥 기울기 각도 (주먹 쥐어도 안정적, +우회전 / -좌회전)
      const tiltVx = mcpMx - wristMx;
      const tiltVy = wrist.y - middleMcp.y; // 손이 위를 향할 때 양수
      const tiltDeg = (Math.atan2(tiltVx, Math.max(0.015, tiltVy)) * 180) / Math.PI;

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

      // 관절(PIP vs TIP) 신전 판정: 손 기울어짐과 원근 왜곡에 강인한 손가락 펼침/접힘 감지
      let extendedCount = 0;
      let curledCount = 0;
      for (let i = 0; i < FINGER_JOINTS.length; i += 1) {
        const pip = landmarks[FINGER_JOINTS[i][0]];
        const tip = landmarks[FINGER_JOINTS[i][1]];
        const pipDist = Math.hypot(pip.x - wrist.x, pip.y - wrist.y);
        const tipDist = Math.hypot(tip.x - wrist.x, tip.y - wrist.y);
        if (tipDist > pipDist * 1.10) {
          extendedCount += 1;
        } else if (tipDist < pipDist * 1.04) {
          curledCount += 1;
        }
      }

      let pose = 'NEUTRAL';
      if (extendedCount >= 3) {
        pose = 'OPEN';
      } else if (curledCount >= 3) {
        pose = 'FIST';
      } else if (openRatio > this.config.GRIP_OPEN_RATIO) {
        pose = 'OPEN';
      } else if (openRatio < this.config.GRIP_FIST_RATIO) {
        pose = 'FIST';
      }

      return {
        landmarks,
        centerX,
        centerY,
        tiltDeg,
        openRatio,
        extendedCount,
        curledCount,
        pose
      };
    }

    _updateControlsFromOneHand(hand) {
      // 최초 인식 시 편안한 손 위치/손목 각도를 0도 직진 기준점으로 자동 보정
      const clampedX = Math.max(0.2, Math.min(0.8, hand.centerX));
      const clampedTilt = Math.max(-22, Math.min(22, hand.tiltDeg));

      if (this.oneHandAnchorX === null) {
        this.oneHandAnchorX = clampedX;
        this.oneHandAnchorTilt = clampedTilt;
        this.oneHandCalibCount = 1;
      } else if (
        this.oneHandCalibCount < 4 &&
        Math.abs(clampedX - this.oneHandAnchorX) < 0.05
      ) {
        this.oneHandAnchorX = this.oneHandAnchorX * 0.75 + clampedX * 0.25;
        this.oneHandAnchorTilt = this.oneHandAnchorTilt * 0.75 + clampedTilt * 0.25;
        this.oneHandCalibCount += 1;
      }

      // 1) 기준점 대비 좌/우 수평 이동 조향 (+우회전 / -좌회전)
      const rawOffset = hand.centerX - this.oneHandAnchorX;
      const posDeadzone = this.config.ONE_HAND_DEADZONE;
      let effectiveOffset = 0;
      if (Math.abs(rawOffset) > posDeadzone) {
        effectiveOffset = rawOffset - Math.sign(rawOffset) * posDeadzone;
      }
      const maxOffset = this.config.ONE_HAND_MAX_OFFSET / this.sensitivity;
      const posSteer = Math.max(-1, Math.min(1, effectiveOffset / maxOffset));

      // 2) 기준점 대비 손목 기울기(회전) 조향 (+우회전 / -좌회전)
      const rawTilt = hand.tiltDeg - this.oneHandAnchorTilt;
      const tiltDeadzone = this.config.ONE_HAND_TILT_DEADZONE || 5.5;
      let effectiveTilt = 0;
      if (Math.abs(rawTilt) > tiltDeadzone) {
        effectiveTilt = rawTilt - Math.sign(rawTilt) * tiltDeadzone;
      }
      const maxTilt = (this.config.ONE_HAND_MAX_TILT_DEG || 30) / this.sensitivity;
      const tiltSteer = Math.max(-1, Math.min(1, effectiveTilt / maxTilt));

      // 수평 이동과 손목 기울기 중 어느 쪽으로 조작해도 직관적으로 1:1 반응하도록 결합
      const targetSteer = Math.max(-1, Math.min(1, posSteer * 0.9 + tiltSteer * 0.9));
      const targetSteerDeg = Math.max(-90, Math.min(90, targetSteer * 75));

      const alpha = this.config.EMA_ALPHA;
      this.state.steer = this.state.steer + (targetSteer - this.state.steer) * alpha;
      this.state.steerDeg = this.state.steerDeg + (targetSteerDeg - this.state.steerDeg) * alpha;
      this.state.lastValidTime = performance.now();

      const isOpen = hand.pose === 'OPEN';
      const isFist = hand.pose === 'FIST';
      const pedalAlpha = this.config.PEDAL_EMA_ALPHA || 0.16;
      const brakeAlpha = this.config.BRAKE_EMA_ALPHA || 0.68;

      // 손가락 쥐기/펼침 정도에 비례한 페달 계산 (손 펼침 시 즉시 강한 제동)
      const fistStrength = Math.max(
        0,
        Math.min(1, (this.config.GRIP_FIST_RATIO - hand.openRatio) / 0.30 + 0.45)
      );
      const openStrength = hand.extendedCount >= 4
        ? 1.0
        : Math.max(
            0.82,
            Math.min(1, (hand.openRatio - this.config.GRIP_OPEN_RATIO) / 0.20 + 0.82)
          );

      let targetThrottle = 0;
      let targetBrake = 0;

      if (this.controlMode === 'motion_auto') {
        if (isOpen) {
          targetBrake = openStrength;
          this.state.gestureText = '한손 브레이크 · 정차 (손 펼침)';
        } else {
          targetThrottle = 0.85;
          this.state.gestureText = '한손 자동 서행 (좌우 이동=조향)';
        }
      } else {
        if (isOpen) {
          targetBrake = openStrength;
          this.state.gestureText = '한손 브레이크 · 정차 (손 펼침)';
        } else if (isFist) {
          targetThrottle = fistStrength;
          this.state.gestureText = '한손 부드러운 가속 (주먹 쥐기)';
        } else {
          this.state.gestureText = '한손 탄력 주행 (주먹=가속 / 펼침=정차)';
        }
      }

      if (targetBrake > 0) {
        this.state.throttle = 0;
        this.state.brake += (targetBrake - this.state.brake) * brakeAlpha;
      } else {
        this.state.throttle += (targetThrottle - this.state.throttle) * pedalAlpha;
        this.state.brake += (0 - this.state.brake) * brakeAlpha;
      }
      if (this.state.throttle < 0.01) this.state.throttle = 0;
      if (this.state.brake < 0.01) this.state.brake = 0;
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
      const pedalAlpha = this.config.PEDAL_EMA_ALPHA || 0.16;
      const brakeAlpha = this.config.BRAKE_EMA_ALPHA || 0.68;
      this.state.steer = this.state.steer + (targetSteer - this.state.steer) * alpha;
      this.state.steerDeg = this.state.steerDeg + (targetSteerDeg - this.state.steerDeg) * alpha;
      this.state.lastValidTime = performance.now();

      const bothOpen = leftHand.pose === 'OPEN' && rightHand.pose === 'OPEN';
      const oneOpenNotFist =
        (leftHand.pose === 'OPEN' && rightHand.pose !== 'FIST') ||
        (rightHand.pose === 'OPEN' && leftHand.pose !== 'FIST');
      const combinedOpen =
        leftHand.extendedCount + rightHand.extendedCount >= 5 &&
        leftHand.pose !== 'FIST' &&
        rightHand.pose !== 'FIST';

      const shouldBrake = bothOpen || oneOpenNotFist || combinedOpen;
      const anyFist = !shouldBrake && (leftHand.pose === 'FIST' || rightHand.pose === 'FIST');

      const avgOpenRatio = (leftHand.openRatio + rightHand.openRatio) * 0.5;
      const fistStrength = Math.max(
        0,
        Math.min(1, (this.config.GRIP_FIST_RATIO - avgOpenRatio) / 0.30 + 0.45)
      );
      const openStrength = bothOpen
        ? 1.0
        : Math.max(
            0.85,
            Math.min(1, (avgOpenRatio - this.config.GRIP_OPEN_RATIO) / 0.20 + 0.85)
          );

      let targetThrottle = 0;
      let targetBrake = 0;

      if (this.controlMode === 'motion_auto') {
        if (shouldBrake) {
          targetBrake = openStrength;
          this.state.gestureText = '양손 브레이크 · 정차 (손 펼침)';
        } else {
          targetThrottle = 0.85;
          this.state.gestureText = '양손 자동 서행 주행 중';
        }
      } else {
        if (shouldBrake) {
          targetBrake = openStrength;
          this.state.gestureText = '양손 브레이크 · 정차 (손 펼침)';
        } else if (anyFist) {
          targetThrottle = fistStrength;
          this.state.gestureText = '양손 부드러운 가속 (핸들 쥐기)';
        } else {
          this.state.gestureText = '양손 탄력 주행 (주먹=가속 / 펼침=정차)';
        }
      }

      if (targetBrake > 0) {
        this.state.throttle = 0;
        this.state.brake += (targetBrake - this.state.brake) * brakeAlpha;
      } else {
        this.state.throttle += (targetThrottle - this.state.throttle) * pedalAlpha;
        this.state.brake += (0 - this.state.brake) * brakeAlpha;
      }
      if (this.state.throttle < 0.01) this.state.throttle = 0;
      if (this.state.brake < 0.01) this.state.brake = 0;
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

      const barColor =
        this.state.brake > 0 ? '#f43f5e' : this.state.throttle > 0 ? '#22c55e' : '#38bdf8';

      if (this.handMode === 'one_hand') {
        // 한손 운전 모드: 자동 보정된 기준점(anchorX) 직진 가이드선 표시
        const anchorNorm = this.oneHandAnchorX !== null ? this.oneHandAnchorX : 0.5;
        const centerPx = w * anchorNorm;
        const dzPx = this.config.ONE_HAND_DEADZONE * w;

        ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
        ctx.fillRect(centerPx - dzPx, 0, dzPx * 2, h);

        ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
        ctx.setLineDash([5, 4]);
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(centerPx, 0);
        ctx.lineTo(centerPx, h);
        ctx.stroke();
        ctx.setLineDash([]);

        if (handsData.length >= 1) {
          const hand = handsData[0];
          const hx = hand.centerX * w;
          const hy = hand.centerY * h;

          // 기준점에서 현재 손 위치까지 수평 조향 바
          ctx.strokeStyle = barColor;
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.moveTo(centerPx, hy);
          ctx.lineTo(hx, hy);
          ctx.stroke();

          // 손목 -> 중지 기울기 방향 화살표 표시
          const wrist = hand.landmarks[0];
          const mcp = hand.landmarks[9];
          ctx.strokeStyle = '#facc15';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo((1 - wrist.x) * w, wrist.y * h);
          ctx.lineTo((1 - mcp.x) * w, mcp.y * h);
          ctx.stroke();

          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(centerPx, hy, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (handsData.length >= 2) {
        // 양손 운전 모드: 양손을 잇는 가상 핸들 바 그리기
        const left = handsData[0];
        const right = handsData[handsData.length - 1];
        const lx = left.centerX * w;
        const ly = left.centerY * h;
        const rx = right.centerX * w;
        const ry = right.centerY * h;

        ctx.strokeStyle = barColor;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(rx, ry);
        ctx.stroke();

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
