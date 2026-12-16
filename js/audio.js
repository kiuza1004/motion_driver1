(function (global) {
  'use strict';

  /**
   * 외부 오디오 파일 없이 Web Audio API로 효과음/엔진음을 생성하는 매니저 (비용 0원)
   */
  class SoundManager {
    constructor() {
      this.ctx = null;
      this.engineOsc = null;
      this.engineGain = null;
      this.muted = false;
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
        this.engineOsc = this.ctx.createOscillator();
        this.engineGain = this.ctx.createGain();
        const filter = this.ctx.createBiquadFilter();

        this.engineOsc.type = 'sawtooth';
        this.engineOsc.frequency.value = 55;
        filter.type = 'lowpass';
        filter.frequency.value = 240;

        this.engineGain.gain.value = 0.0;

        this.engineOsc.connect(filter);
        filter.connect(this.engineGain);
        this.engineGain.connect(this.ctx.destination);
        this.engineOsc.start();

        this.initialized = true;
      } catch (err) {
        this.initialized = false;
      }
    }

    setMuted(muted) {
      this.muted = Boolean(muted);
      if (this.muted && this.engineGain && this.ctx) {
        this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      }
    }

    toggleMute() {
      this.setMuted(!this.muted);
      return this.muted;
    }

    updateEngine(speedRatio, isRunning) {
      if (!this.initialized || !this.ctx || !this.engineOsc || !this.engineGain) return;
      const now = this.ctx.currentTime;

      if (this.muted || !isRunning) {
        this.engineGain.gain.setTargetAtTime(0, now, 0.08);
        return;
      }

      const clamped = Math.max(0, Math.min(1, speedRatio));
      const targetFreq = 48 + clamped * 115;
      const targetGain = 0.025 + clamped * 0.035;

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
