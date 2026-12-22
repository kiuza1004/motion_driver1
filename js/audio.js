(function (global) {
  'use strict';

  const BGM_TRACK_PATHS = {
    menu: 'assets/audio/menu_bgm.mp3',
    city: 'assets/audio/city_bgm.mp3',
    highway: 'assets/audio/highway_bgm.mp3',
    rest: 'assets/audio/rest_bgm.mp3'
  };

  const BGM_COURSE_LABELS = {
    menu: '기본 BGM · 메인 테마',
    city: '기본 BGM · 도심 주행',
    highway: '기본 BGM · 고속도로',
    rest: '기본 BGM · 쉼터·휴게소'
  };

  const ENGINE_PROFILES = {
    gt:        { type: 'sawtooth', baseFreq: 52, spanFreq: 105, baseGain: 0.016, spanGain: 0.024 },
    sedan:     { type: 'triangle', baseFreq: 42, spanFreq: 80,  baseGain: 0.014, spanGain: 0.018 },
    suv:       { type: 'sawtooth', baseFreq: 38, spanFreq: 74,  baseGain: 0.016, spanGain: 0.020 },
    roadster:  { type: 'sawtooth', baseFreq: 58, spanFreq: 118, baseGain: 0.016, spanGain: 0.025 },
    hyper:     { type: 'sawtooth', baseFreq: 68, spanFreq: 152, baseGain: 0.018, spanGain: 0.028 },
    superbike: { type: 'sawtooth', baseFreq: 96, spanFreq: 205, baseGain: 0.016, spanGain: 0.025 },
    cruiser:   { type: 'triangle', baseFreq: 34, spanFreq: 68,  baseGain: 0.020, spanGain: 0.024 },
    sleigh:    { type: 'sine',     baseFreq: 64, spanFreq: 112, baseGain: 0.012, spanGain: 0.018 }
  };

  const MASIL_BASE_URL = 'https://kiuza1004.github.io/masil-music/';
  const MASIL_CATALOG_URL = `${MASIL_BASE_URL}songs.json`;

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
   * MP3 배경음악(코스별 기본 BGM + Masil Music 스트리밍 선택/연속재생) + Web Audio 엔진/효과음 매니저 (비용 0원)
   */
  class SoundManager {
    constructor(callbacks) {
      this.callbacks = callbacks || {};
      this.ctx = null;
      this.engineOsc = null;
      this.engineGain = null;
      this.bgmMasterGain = null;

      this.muted = false;
      this.bgmEnabled = true;
      this.bgmPlaying = false;
      this.activeTrackKey = null;
      this.courseTrackKey = 'city';
      this.bgmTargetVolume = 0.42;

      // 음악 소스 모드 ('auto': 기본 코스 BGM | 'masil': 마실뮤직 선택 곡)
      this.sourceMode = 'auto';
      this.masilSongs = [];
      this.masilStatus = 'idle'; // 'idle' | 'loading' | 'ready' | 'error'
      this.masilIndex = -1;
      this.masilShuffle = false;
      this.masilAudio = null;
      this.masilLoadedSrc = '';
      this.masilErrorCount = 0;

      // HTML5 MP3 오디오 트랙 및 크로스페이드 상태
      this.tracks = {};
      this.trackFailed = {};
      this.fadeTimerId = null;

      // 폴백 신스 BGM 상태
      this.fallbackSynthActive = false;
      this.bgmStep = 0;
      this.bgmTimerId = null;
      this.initialized = false;
      this.engineProfileKey = 'gt';

      this._initMp3Tracks();
      this._initMasilAudio();
    }

    setCallbacks(callbacks) {
      this.callbacks = callbacks || {};
    }

    _notifyState() {
      if (typeof this.callbacks.onStateChange === 'function') {
        this.callbacks.onStateChange(this.getMusicState());
      }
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
          if (this.sourceMode === 'auto' && this.activeTrackKey === key && this.bgmPlaying) {
            this._startFallbackSynth(key);
          }
        });
        this.tracks[key] = audio;
        this.trackFailed[key] = false;
      });
    }

    _initMasilAudio() {
      if (typeof global.Audio !== 'function') return;
      const audio = new global.Audio();
      audio.preload = 'none';
      audio.loop = false;
      audio.volume = 0;

      audio.addEventListener('ended', () => {
        if (this.sourceMode === 'masil' && this.bgmPlaying && this.bgmEnabled) {
          this.nextMasilTrack();
        }
      });

      audio.addEventListener('error', () => {
        if (!this.masilLoadedSrc || this.sourceMode !== 'masil') return;
        this.masilErrorCount += 1;
        if (typeof this.callbacks.onError === 'function') {
          this.callbacks.onError('선택한 마실뮤직 곡을 불러오지 못해 다음 곡으로 전환합니다.');
        }
        if (this.masilSongs.length > 1 && this.masilErrorCount < 2) {
          this.nextMasilTrack();
        } else {
          this.selectDefaultCourseBgm();
        }
      });

      this.masilAudio = audio;
    }

    async loadMasilPlaylist(forceRefresh) {
      if (this.masilStatus === 'ready' && this.masilSongs.length > 0 && !forceRefresh) {
        return this.masilSongs;
      }
      if (typeof global.fetch !== 'function') {
        this.masilStatus = 'error';
        this._notifyState();
        return [];
      }

      this.masilStatus = 'loading';
      this._notifyState();

      try {
        const res = await global.fetch(MASIL_CATALOG_URL, { cache: 'no-cache' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const rawList = Array.isArray(data && data.songs) ? data.songs : [];

        this.masilSongs = rawList
          .filter((s) => s && (s.url || s.file))
          .map((s, idx) => ({
            index: idx,
            id: s.id || `masil_${idx}`,
            title: s.title || s.file || `트랙 ${idx + 1}`,
            url: new URL(s.url || s.file, MASIL_BASE_URL).href,
            bytes: Number(s.bytes) || 0
          }));

        this.masilStatus = this.masilSongs.length > 0 ? 'ready' : 'error';
      } catch (err) {
        this.masilStatus = 'error';
      }

      this._notifyState();
      return this.masilSongs;
    }

    getMasilSongs() {
      return this.masilSongs;
    }

    getMusicState() {
      const song = this.sourceMode === 'masil' && this.masilIndex >= 0
        ? this.masilSongs[this.masilIndex] || null
        : null;
      const trackTitle = !this.bgmEnabled
        ? '음악 중지됨'
        : (song ? song.title : (BGM_COURSE_LABELS[this.courseTrackKey] || '기본 BGM'));

      return {
        bgmEnabled: this.bgmEnabled,
        muted: this.muted,
        bgmPlaying: this.bgmPlaying,
        sourceMode: this.sourceMode,
        masilStatus: this.masilStatus,
        masilIndex: this.masilIndex,
        masilShuffle: this.masilShuffle,
        playlistCount: this.masilSongs.length,
        trackTitle,
        shortTitle: !this.bgmEnabled
          ? '중지됨'
          : (song ? song.title.replace(/\s*\(\d{4}-\d{2}-\d{2}[^)]*\)\s*$/, '').trim() : '기본BGM')
      };
    }

    selectDefaultCourseBgm() {
      this.sourceMode = 'auto';
      this.masilErrorCount = 0;
      const targetKey = this.courseTrackKey || 'city';
      this.bgmEnabled = true;
      this.bgmPlaying = true;
      this.activeTrackKey = targetKey;
      if (this.tracks[targetKey] && !this.trackFailed[targetKey]) {
        this._stopFallbackSynth();
        this._ensureTrackPlaying(targetKey);
      } else {
        this._startFallbackSynth(targetKey);
      }
      this._syncGains();
      this._notifyState();
    }

    selectMasilTrack(index) {
      if (!this.masilSongs.length) return false;
      const safeIdx = ((index % this.masilSongs.length) + this.masilSongs.length) % this.masilSongs.length;
      const song = this.masilSongs[safeIdx];
      if (!song) return false;

      this.init();
      this.sourceMode = 'masil';
      this.masilIndex = safeIdx;
      this.masilErrorCount = 0;
      this.bgmEnabled = true;
      this.bgmPlaying = true;
      this._stopFallbackSynth();

      if (this.masilAudio) {
        if (this.masilLoadedSrc !== song.url) {
          this.masilLoadedSrc = song.url;
          this.masilAudio.src = song.url;
          this.masilAudio.currentTime = 0;
        }
        this._ensureMasilPlaying();
      }
      this._syncGains();
      this._notifyState();
      return true;
    }

    nextMasilTrack() {
      if (!this.masilSongs.length) return null;
      let nextIdx;
      if (this.masilShuffle && this.masilSongs.length > 1) {
        do {
          nextIdx = Math.floor(Math.random() * this.masilSongs.length);
        } while (nextIdx === this.masilIndex);
      } else {
        nextIdx = (this.masilIndex + 1) % this.masilSongs.length;
      }
      this.selectMasilTrack(nextIdx);
      return this.masilSongs[this.masilIndex] || null;
    }

    prevMasilTrack() {
      if (!this.masilSongs.length) return null;
      const prevIdx = this.masilIndex <= 0 ? this.masilSongs.length - 1 : this.masilIndex - 1;
      this.selectMasilTrack(prevIdx);
      return this.masilSongs[this.masilIndex] || null;
    }

    toggleShuffle() {
      this.masilShuffle = !this.masilShuffle;
      this._notifyState();
      return this.masilShuffle;
    }

    _ensureMasilPlaying() {
      if (!this.masilAudio || !this.masilLoadedSrc || this.muted || !this.bgmEnabled) return;
      if (this.masilAudio.paused) {
        const p = this.masilAudio.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {});
        }
      }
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
      if (!this.bgmEnabled) {
        this.stopMusic();
        return false;
      }
      this.startBgm(this.activeTrackKey || this.courseTrackKey || 'city');
      return true;
    }

    stopMusic() {
      this.bgmEnabled = false;
      this.bgmPlaying = false;
      this._stopFallbackSynth();
      Object.values(this.tracks).forEach((audio) => {
        try {
          audio.volume = 0;
          if (!audio.paused) audio.pause();
          if (audio.currentTime > 0) audio.currentTime = 0;
        } catch (err) {
          // 무시
        }
      });
      if (this.masilAudio) {
        try {
          this.masilAudio.volume = 0;
          if (!this.masilAudio.paused) this.masilAudio.pause();
          if (this.masilAudio.currentTime > 0) this.masilAudio.currentTime = 0;
        } catch (err) {
          // 무시
        }
      }
      this._syncGains();
      this._notifyState();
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
      this.courseTrackKey = key;
      if (!this.bgmEnabled) {
        this.bgmPlaying = false;
        if (this.sourceMode === 'auto') {
          this.activeTrackKey = key;
        }
        this._syncGains();
        this._notifyState();
        return;
      }
      this.bgmPlaying = true;
      if (this.sourceMode === 'masil' && this.masilIndex >= 0) {
        this._stopFallbackSynth();
        this._ensureMasilPlaying();
        this._syncGains();
        this._notifyState();
        return;
      }
      this.setBgmTrack(key);
    }

    setBgmTrack(trackKey) {
      const key = BGM_TRACK_PATHS[trackKey] ? trackKey : 'city';
      this.courseTrackKey = key;
      if (this.sourceMode === 'masil' && this.masilIndex >= 0) {
        // 마실뮤직 감상 중에는 코스 구간이 바뀌어도 선택 곡을 끊지 않고 유지
        this._notifyState();
        return;
      }
      if (!this.bgmEnabled || !this.bgmPlaying) {
        this.activeTrackKey = key;
        this._notifyState();
        return;
      }
      if (this.activeTrackKey === key && !this.trackFailed[key] && !this.fallbackSynthActive) {
        this._ensureTrackPlaying(key);
        this._syncGains();
        this._notifyState();
        return;
      }

      this.activeTrackKey = key;
      if (this.tracks[key] && !this.trackFailed[key]) {
        this._stopFallbackSynth();
        this._ensureTrackPlaying(key);
      } else {
        this._startFallbackSynth(key);
      }
      this._syncGains();
      this._notifyState();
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
      this.bgmEnabled = true;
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
        const target =
          shouldPlayAudio &&
          this.sourceMode === 'auto' &&
          key === this.activeTrackKey &&
          !this.trackFailed[key]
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

      if (this.masilAudio) {
        const masilTarget =
          this.bgmPlaying && this.bgmEnabled && !this.muted && this.sourceMode === 'masil' && this.masilIndex >= 0
            ? this.bgmTargetVolume
            : 0;

        if (masilTarget > 0 && this.masilAudio.paused) {
          this._ensureMasilPlaying();
        }

        const mDiff = masilTarget - this.masilAudio.volume;
        if (Math.abs(mDiff) <= step) {
          this.masilAudio.volume = masilTarget;
          if (masilTarget === 0 && !this.masilAudio.paused) {
            this.masilAudio.pause();
          }
        } else {
          this.masilAudio.volume = Math.max(0, Math.min(1, this.masilAudio.volume + Math.sign(mDiff) * step));
          anyMoving = true;
        }
      }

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

    setVehicleProfile(profileKey) {
      this.engineProfileKey = ENGINE_PROFILES[profileKey] ? profileKey : 'gt';
      if (this.initialized && this.engineOsc) {
        this.engineOsc.type = ENGINE_PROFILES[this.engineProfileKey].type;
      }
    }

    updateEngine(speedRatio, isRunning) {
      if (!this.initialized || !this.ctx || !this.engineOsc || !this.engineGain) return;
      const now = this.ctx.currentTime;

      if (this.muted || !isRunning) {
        this.engineGain.gain.setTargetAtTime(0, now, 0.08);
        return;
      }

      const prof = ENGINE_PROFILES[this.engineProfileKey] || ENGINE_PROFILES.gt;
      if (this.engineOsc.type !== prof.type) {
        this.engineOsc.type = prof.type;
      }
      const clamped = Math.max(0, Math.min(1, speedRatio));
      const targetFreq = prof.baseFreq + clamped * prof.spanFreq;
      const targetGain = prof.baseGain + clamped * prof.spanGain;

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
