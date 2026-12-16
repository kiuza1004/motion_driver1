(function (global) {
  'use strict';

  /**
   * 게임 물리, 모션캡쳐 보정, 도로 규격 상수 모음
   */
  const GAME_CONFIG = {
    // 도로 및 차선 규격 (3D 월드 단위: 미터 근사)
    ROAD_WIDTH: 14,
    LANE_COUNT: 4,
    LANE_CENTERS: [-4.9, -1.65, 1.65, 4.9],
    MAX_PLAYER_X: 5.7,

    // 차량 주행 물리 (m/s 기준, 표시 시 km/h 변환)
    MIN_SPEED: 8,
    CRUISE_SPEED: 26,
    MAX_SPEED: 62,
    ACCEL_RATE: 22,
    BRAKE_RATE: 38,
    COAST_DECEL: 7,
    LATERAL_SPEED: 13.5,
    SPEED_TO_KMH: 3.6,

    // 생명 및 무적 시간
    INITIAL_LIVES: 3,
    INVULNERABLE_SEC: 2.0,

    // 장애물 및 코인 생성 주기
    TRAFFIC_MIN_SPAWN_SEC: 0.55,
    TRAFFIC_MAX_SPAWN_SEC: 1.35,
    COIN_SPAWN_SEC: 1.4,
    NEAR_MISS_DIST_X: 2.35,
    NEAR_MISS_BONUS: 150,
    COIN_BONUS: 250,

    // 모션캡쳐 신호 처리 파라미터
    MOTION: {
      MAX_STEER_DEG: 38,       // 최대 조향 각도(도)
      DEADZONE_DEG: 4.5,       // 손 떨림 무시 데드존(도)
      EMA_ALPHA: 0.28,         // 지수이동평균 평활화 계수 (0~1)
      GRIP_FIST_RATIO: 1.38,   // 주먹 판정 임계 비율
      GRIP_OPEN_RATIO: 1.62,   // 손바닥 펼침 판정 임계 비율
      LOST_HAND_GRACE_MS: 450, // 손 이탈 시 감속 전 유예 시간(ms)
      CAMERA_WIDTH: 320,
      CAMERA_HEIGHT: 240
    },

    STORAGE_BEST_KEY: 'motion_driver1_best_score'
  };

  global.GAME_CONFIG = GAME_CONFIG;
})(window);
