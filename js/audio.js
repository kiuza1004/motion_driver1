(function (global) {
  'use strict';

  // 도심 로파이(Chill City-Pop) 코드 진행: Cmaj7 -> Am7 -> Dm7 -> G7
  const CITY_PROGRESSION = [
    { bass: 130.81, chord: [261.63, 329.63, 392.00, 493.88], melody: [523.25, 0, 659.25, 587.33] },
    { bass: 110.00, chord: [220.00, 261.63, 329.63, 392.00], melody: [493.88, 0, 523.25, 440.00] },
    { bass: 146.83, chord: [293.66, 349.23, 440.00, 523.25], melody: [587.33, 659.25, 523.25, 0] },
    { bass: 98.00,  chord: [246.94, 293.66, 349.23, 392.00], melody: [493.88, 587.33, 523.25, 392.00] }
  ];

  // 고속도로 신스웨이브 드라이빙 코드 진행: Am -> F -> C -> G
  const HIGHWAY_PROGRESSION = [
    { bass: 110.00, chord: [220.00, 261.63, 329.63], melody: [440.00, 523.25, 659.25, 523.25] },
    { bass: 87.31,  chord: [174.61, 220.00, 261.63], melody: [440.00, 523.25, 587.33, 523.25] },
    { bass: 130.81, chord: [261.63, 329.63, 392.00], melody: [523.25, 659.25, 783.99, 659.25] },
    { bass: 98.00,  chord: [196.00, 246.94, 293.66], melody: [493.88, 587.33, 659.25, 587.33] }
  ];

  /**
   * 외부 오디오 파일 없이 Web Audio API로 엔진음·효과음·코스별 배경음악(BGM)을 생성하는 매니저 (비용 0원)
   */
  class SoundManager {
    constructor() {
      this.ctx = null;
      this.engineOsc = null;
      this.engineGain = null;
      this.bgmMasterGain = null;

      this.muted = false;
      this.bgmEnabled = true;
      this.bgmPlaying = false;
      this.bgmMode = 'city';
      this.bgmStep = 0;
      this.bgmTimerId = null;
      this.initialized = false;
    }

    init() {
      if (this.initialized) {
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return;
      }

      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return;

      try {
        this.ctx = new AudioCtx();

        // 엔진음 채널
        this.engineOsc = this.ctx.createOscillator();
        this.engineGain = this.ctx.createGain();
        const engineFilter = this.ctx.createBiquadFilter();

        this.engineOsc.type = 'sawtooth';
        this.engineOsc.frequency.value = 52;
        engineFilter.type = 'lowpass';
        engineFilter.frequency.value = 210;

        this.engineGain.gain.value = 0.0;

        this.engineOsc.connect(engineFilter);
        engineFilter.connect(this.engineGain);
        this.engineGain.connect(this.ctx.destination);
        this.engineOsc.start();

        // BGM 마스터 채널 (따뜻한 로우패스 필터 포함)
        this.bgmMasterGain = this.ctx.createGain();
        this.bgmMasterGain.gain.value = this.muted || !this.bgmEnabled ? 0 : 0.14;
        const bgmFilter = this.ctx.createBiquadFilter();
        bgmFilter.type = 'lowpass';
        bgmFilter.frequency.value = 1800;

        this.bgmMasterGain.connect(bgmFilter);
        bgmFilter.connect(this.ctx.destination);

        this.initialized = true;
      } catch (err) {
        this.initialized = false;
      }
    }

    setMuted(muted) {
      this.muted = Boolean(muted);
      this._syncGains();
    }

    toggleMute() {
      this.setMuted(!this.muted);
      return this.muted;
    }

    toggleBgm() {
      this.bgmEnabled = !this.bgmEnabled;
      this._syncGains();
      return this.bgmEnabled;
    }

    _syncGains() {
      if (!this.initialized || !this.ctx) return;
      const now = this.ctx.currentTime;
      if (this.muted && this.engineGain) {
        this.engineGain.gain.setTargetAtTime(0, now, 0.05);
      }
      if (this.bgmMasterGain) {
        const target = this.muted || !this.bgmEnabled || !this.bgmPlaying ? 0 : 0.14;
        this.bgmMasterGain.gain.setTargetAtTime(target, now, 0.08);
      }
    }

    startBgm(courseMode) {
      this.init();
      this.bgmMode = courseMode === 'highway' ? 'highway' : 'city';
      this.bgmPlaying = true;
      this._syncGains();

      if (this.bgmTimerId !== null) {
        clearInterval(this.bgmTimerId);
        this.bgmTimerId = null;
      }

      if (!this.initialized) return;

      // 8분음표 기준 템포 (도심 ~96 BPM = 312ms, 고속도로 ~114 BPM = 263ms)
      const stepMs = this.bgmMode === 'highway' ? 263 : 312;
      this._playBgmStep();
      this.bgmTimerId = setInterval(() => this._playBgmStep(), stepMs);
    }

    stopBgm() {
      this.bgmPlaying = false;
      if (this.bgmTimerId !== null) {
        clearInterval(this.bgmTimerId);
        this.bgmTimerId = null;
      }
      this._syncGains();
    }

    _playBgmStep() {
      if (!this.initialized || !this.ctx || !this.bgmPlaying || this.muted || !this.bgmEnabled) return;
      if (this.ctx.state === 'suspended') return;

      const prog = this.bgmMode === 'highway' ? HIGHWAY_PROGRESSION : CITY_PROGRESSION;
      const barIndex = Math.floor(this.bgmStep / 8) % prog.length;
      const beatInBar = this.bgmStep % 8; // 0..7 (8분음표)
      const bar = prog[barIndex];
      const now = this.ctx.currentTime;

      // 1. 매 마디 첫 박 부드러운 코드 패드
      if (beatInBar === 0) {
        const dur = this.bgmMode === 'highway' ? 1.85 : 2.3;
        bar.chord.forEach((freq) => {
          this._playBgmNote(freq, now, dur, 'triangle', 0.16);
        });
      }

      // 2. 베이스라인 (도심: 0, 4박 부드러운 사인 / 고속도로: 짝수 박자 그루브)
      if (beatInBar === 0 || beatInBar === 4 || (this.bgmMode === 'highway' && (beatInBar === 2 || beatInBar === 6))) {
        const bassDur = this.bgmMode === 'highway' ? 0.24 : 0.55;
        this._playBgmNote(bar.bass, now, bassDur, 'sine', 0.38);
      }

      // 3. 멜로디 / 아르페지오 (짝수 8분음표)
      if (beatInBar % 2 === 0) {
        const melFreq = bar.melody[beatInBar / 2];
        if (melFreq > 0) {
          this._playBgmNote(
            melFreq,
            now,
            this.bgmMode === 'highway' ? 0.22 : 0.42,
            'sine',
            0.15
          );
        }
      }

      // 4. 잔잔한 리듬 킥 & 소프트 하이햇
      if (beatInBar === 0 || beatInBar === 4) {
        this._playSoftKick(now);
      } else if (beatInBar === 2 || beatInBar === 6) {
        this._playSoftHat(now);
      }

      this.bgmStep += 1;
    }

    _playBgmNote(freq, startTime, duration, type, peakGain) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, startTime);

      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      osc.connect(gain);
      gain.connect(this.bgmMasterGain);
      osc.start(startTime);
      osc.stop(startTime + duration + 0.03);
    }

    _playSoftKick(startTime) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(115, startTime);
      osc.frequency.exponentialRampToValueAtTime(42, startTime + 0.12);

      gain.gain.setValueAtTime(0.35, startTime);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.14);

      osc.connect(gain);
      gain.connect(this.bgmMasterGain);
      osc.start(startTime);
      osc.stop(startTime + 0.15);
    }

    _playSoftHat(startTime) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1600, startTime);
      osc.frequency.exponentialRampToValueAtTime(900, startTime + 0.04);

      gain.gain.setValueAtTime(0.05, startTime);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.045);

      osc.connect(gain);
      gain.connect(this.bgmMasterGain);
      osc.start(startTime);
      osc.stop(startTime + 0.05);
    }

    updateEngine(speedRatio, isRunning) {
      if (!this.initialized || !this.ctx || !this.engineOsc || !this.engineGain) return;
      const now = this.ctx.currentTime;

      if (this.muted || !isRunning) {
        this.engineGain.gain.setTargetAtTime(0, now, 0.08);
        return;
      }

      const clamped = Math.max(0, Math.min(1, speedRatio));
      const targetFreq = 46 + clamped * 105;
      const targetGain = 0.018 + clamped * 0.026;

      this.engineOsc.frequency.setTargetAtTime(targetFreq, now, 0.06);
      this.engineGain.gain.setTargetAtTime(targetGain, now, 0.08);
    }

    playCoin() {
      this._playTone(880, 1320, 0.14, 'sine', 0.09);
    }

    playNearMiss() {
      this._playTone(520, 780, 0.12, 'triangle', 0.07);
    }

    playSuccess() {
      this._playTone(660, 990, 0.16, 'sine', 0.08);
    }

    playWarning() {
      this._playTone(320, 220, 0.18, 'square', 0.06);
    }

    playCrash() {
      if (!this.initialized || !this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(32, now + 0.35);

      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.37);
    }

    _playTone(startFreq, endFreq, durationSec, type, volume) {
      if (!this.initialized || !this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + durationSec);

      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + durationSec + 0.02);
    }
  }

  global.SoundManager = SoundManager;
})(window);
