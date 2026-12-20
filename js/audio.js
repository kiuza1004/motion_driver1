(function (global) {
  'use strict';

  const BGM_TRACK_PATHS = {
    menu: 'assets/audio/menu_bgm.mp3',
    city: 'assets/audio/city_bgm.mp3',
    highway: 'assets/audio/highway_bgm.mp3',
    rest: 'assets/audio/rest_bgm.mp3'
  };

  // MP3 로드 실패 시 폴백용 Web Audio 합성 코드 진행
  const CITY_PROGRESSION = [
    { bass: 130.81, chord: [261.63, 329.63, 392.00, 493.88], melody: [523.25, 0, 659.25, 587.33] },
    { bass: 110.00, chord: [220.00, 261.63, 329.63, 392.00], melody: [493.88, 0, 523.25, 440.00] },
    { bass: 146.83, chord: [293.66, 349.23, 440.00, 523.25], melody: [587.33, 659.25, 523.25, 0] },
    { bass: 98.00,  chord: [246.94, 293.66, 349.23, 392.00], melody: [493.88, 587.33, 523.25, 392.00] }
  ];

  const HIGHWAY_PROGRESSION = [
    { bass: 110.00, chord: [220.00, 261.63, 329.63], melody: [440.00, 523.25, 659.25, 523.25] },
    { bass: 87.31,  chord: [174.61, 220.00, 261.63], melody: [440.00, 523.25, 587.33, 523.25] },
    { bass: 130.81, chord: [261.63, 329.63, 392.00], melody: [523.25, 659.25, 783.99, 659.25] },
    { bass: 98.00,  chord: [196.00, 246.94, 293.66], melody: [493.88, 587.33, 659.25, 587.33] }
  ];

  /**
   * MP3 배경음악(구간별 부드러운 크로스페이드) + Web Audio 엔진음/효과음 통합 매니저 (비용 0원)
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
      this.activeTrackKey = null;
      this.bgmTargetVolume = 0.42;

      // HTML5 MP3 오디오 트랙 및 크로스페이드 상태
      this.tracks = {};
      this.trackFailed = {};
      this.fadeTimerId = null;

      // 폴백 신스 BGM 상태
      this.fallbackSynthActive = false;
      this.bgmStep = 0;
      this.bgmTimerId = null;
      this.initialized = false;

      this._initMp3Tracks();
    }

    _initMp3Tracks() {
      if (typeof global.Audio !== 'function') return;
      const isMobile = Boolean(global.GAME_CONFIG && global.GAME_CONFIG.IS_MOBILE);
      Object.entries(BGM_TRACK_PATHS).forEach(([key, url]) => {
        const audio = new global.Audio(url);
        audio.loop = true;
        // 모바일에서는 재생 시점에만 스트리밍해 초기 대역폭/메모리 절감
        audio.preload = isMobile ? 'none' : 'metadata';
        audio.volume = 0;
        audio.addEventListener('error', () => {
          this.trackFailed[key] = true;
          if (this.activeTrackKey === key && this.bgmPlaying) {
            this._startFallbackSynth(key);
          }
        });
        this.tracks[key] = audio;
        this.trackFailed[key] = false;
      });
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

        // 폴백 BGM 마스터 채널
        this.bgmMasterGain = this.ctx.createGain();
        this.bgmMasterGain.gain.value = 0;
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
      if (this.bgmEnabled && this.bgmPlaying && this.activeTrackKey) {
        this._ensureTrackPlaying(this.activeTrackKey);
      }
      this._syncGains();
      return this.bgmEnabled;
    }

    _syncGains() {
      if (this.initialized && this.ctx) {
        const now = this.ctx.currentTime;
        if (this.muted && this.engineGain) {
          this.engineGain.gain.setTargetAtTime(0, now, 0.05);
        }
        if (this.bgmMasterGain) {
          const synthTarget =
            this.fallbackSynthActive && !this.muted && this.bgmEnabled && this.bgmPlaying ? 0.14 : 0;
          this.bgmMasterGain.gain.setTargetAtTime(synthTarget, now, 0.08);
        }
      }
      this._ensureFadeLoop();
    }

    startBgm(trackKey) {
      this.init();
      const key = BGM_TRACK_PATHS[trackKey] ? trackKey : 'city';
      this.bgmPlaying = true;
      this.setBgmTrack(key);
    }

    setBgmTrack(trackKey) {
      const key = BGM_TRACK_PATHS[trackKey] ? trackKey : 'city';
      if (this.activeTrackKey === key && this.bgmPlaying) {
        this._ensureTrackPlaying(key);
        this._syncGains();
        return;
      }

      this.activeTrackKey = key;
      if (!this.bgmPlaying) return;

      if (this.tracks[key] && !this.trackFailed[key]) {
        this._stopFallbackSynth();
        this._ensureTrackPlaying(key);
      } else {
        this._startFallbackSynth(key);
      }
      this._syncGains();
    }

    _ensureTrackPlaying(key) {
      const audio = this.tracks[key];
      if (!audio || this.trackFailed[key] || this.muted || !this.bgmEnabled) return;
      if (audio.paused) {
        const p = audio.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            // 브라우저 자동재생 정책 차단 시 다음 사용자 클릭에서 재시도
          });
        }
      }
    }

    stopBgm() {
      this.bgmPlaying = false;
      this._stopFallbackSynth();
      this._syncGains();
    }

    resumeBgm(fallbackTrackKey) {
      const targetKey = this.activeTrackKey || fallbackTrackKey || 'city';
      this.startBgm(targetKey);
    }

    _ensureFadeLoop() {
      if (this.fadeTimerId !== null) return;
      this.fadeTimerId = setInterval(() => this._stepFade(), 40);
    }

    _stepFade() {
      const step = 0.032; // 약 0.55초 부드러운 크로스페이드
      let anyMoving = false;
      const shouldPlayAudio = this.bgmPlaying && this.bgmEnabled && !this.muted && !this.fallbackSynthActive;

      Object.entries(this.tracks).forEach(([key, audio]) => {
        const target = shouldPlayAudio && key === this.activeTrackKey && !this.trackFailed[key]
          ? this.bgmTargetVolume
          : 0;

        if (target > 0 && audio.paused) {
          this._ensureTrackPlaying(key);
        }

        const diff = target - audio.volume;
        if (Math.abs(diff) <= step) {
          audio.volume = target;
          if (target === 0 && !audio.paused) {
            audio.pause();
          }
        } else {
          audio.volume = Math.max(0, Math.min(1, audio.volume + Math.sign(diff) * step));
          anyMoving = true;
        }
      });

      if (!anyMoving) {
        clearInterval(this.fadeTimerId);
        this.fadeTimerId = null;
      }
    }

    _startFallbackSynth(mode) {
      this.fallbackSynthActive = true;
      this.fallbackMode = mode === 'highway' ? 'highway' : 'city';
      if (this.bgmTimerId !== null) {
        clearInterval(this.bgmTimerId);
        this.bgmTimerId = null;
      }
      if (!this.initialized) return;
      const stepMs = this.fallbackMode === 'highway' ? 263 : 312;
      this._playFallbackStep();
      this.bgmTimerId = setInterval(() => this._playFallbackStep(), stepMs);
    }

    _stopFallbackSynth() {
      this.fallbackSynthActive = false;
      if (this.bgmTimerId !== null) {
        clearInterval(this.bgmTimerId);
        this.bgmTimerId = null;
      }
    }

    _playFallbackStep() {
      if (!this.initialized || !this.ctx || !this.fallbackSynthActive || !this.bgmPlaying || this.muted || !this.bgmEnabled) {
        return;
      }
      if (this.ctx.state === 'suspended') return;

      const prog = this.fallbackMode === 'highway' ? HIGHWAY_PROGRESSION : CITY_PROGRESSION;
      const bar = prog[Math.floor(this.bgmStep / 8) % prog.length];
      const beatInBar = this.bgmStep % 8;
      const now = this.ctx.currentTime;

      if (beatInBar === 0) {
        bar.chord.forEach((freq) => this._playBgmNote(freq, now, 2.0, 'triangle', 0.14));
      }
      if (beatInBar === 0 || beatInBar === 4) {
        this._playBgmNote(bar.bass, now, 0.45, 'sine', 0.35);
      }
      if (beatInBar % 2 === 0) {
        const melFreq = bar.melody[beatInBar / 2];
        if (melFreq > 0) this._playBgmNote(melFreq, now, 0.32, 'sine', 0.14);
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

    updateEngine(speedRatio, isRunning) {
      if (!this.initialized || !this.ctx || !this.engineOsc || !this.engineGain) return;
      const now = this.ctx.currentTime;

      if (this.muted || !isRunning) {
        this.engineGain.gain.setTargetAtTime(0, now, 0.08);
        return;
      }

      const clamped = Math.max(0, Math.min(1, speedRatio));
      const targetFreq = 46 + clamped * 105;
      const targetGain = 0.016 + clamped * 0.024;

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
