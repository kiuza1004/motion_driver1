(function (global) {
  'use strict';

  const isMobileDevice =
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') ||
    (global.matchMedia && global.matchMedia('(pointer: coarse)').matches && global.innerWidth <= 960);

  /**
   * 게임 물리, 모션캡쳐 보정, 도로 규격 상수 모음
   */
  const GAME_CONFIG = {
    APP_VERSION: 'v2.5.0',
    BUILD_LABEL: '럭셔리카 5종·오토바이 2종 차고 선택 · 주행 중심 신호 주기 · 마실뮤직',
    IS_MOBILE: Boolean(isMobileDevice),

    // 고속도로 규격 및 물리 (4.8km 장거리 곡선·쉼터·휴게소 코스)
    ROAD_WIDTH: 22,
    LANE_COUNT: 4,
    LANE_CENTERS: [-7.8, -2.6, 2.6, 7.8],
    MAX_PLAYER_X: 9.4,
    HIGHWAY_COURSE_LENGTH: 4800,
    MIN_SPEED: 6,
    CRUISE_SPEED: 24,
    MAX_SPEED: 58,
    LAUNCH_SPEED_KMH: 30,
    LAUNCH_ACCEL_RATE: 14.5,
    ACCEL_RATE: 8.5,
    BRAKE_RATE: 28.0,
    COAST_DECEL: 3.0,
    PEDAL_RAMP_UP: 3.6,
    BRAKE_RAMP_UP: 16.0,
    PEDAL_RAMP_DOWN: 3.0,
    ACCEL_SMOOTH_RATE: 5.5,
    BRAKE_SMOOTH_RATE: 20.0,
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
      MAX_STEER_DEG: 38,        // 양손 모드 최대 조향 각도(도)
      DEADZONE_DEG: 4.5,        // 양손 모드 손 떨림 무시 데드존(도)
      ONE_HAND_MAX_OFFSET: 0.20,// 한손 모드 기준점 대비 최대 좌우 이동 비율
      ONE_HAND_DEADZONE: 0.028, // 한손 모드 좌우 이동 데드존 비율
      ONE_HAND_MAX_TILT_DEG: 30,// 한손 모드 최대 손목 기울기 각도(도)
      ONE_HAND_TILT_DEADZONE: 5.5, // 한손 모드 손목 기울기 데드존(도)
      EMA_ALPHA: 0.26,          // 조향 지수이동평균 평활화 계수 (0~1)
      PEDAL_EMA_ALPHA: 0.28,    // 가속 페달 반응성 균형 계수 (출발 응답 + 부드러움)
      BRAKE_EMA_ALPHA: 0.68,    // 브레이크 전용 초고속 반응 계수 (손 펼침 즉시 제동)
      GRIP_FIST_RATIO: 1.34,    // 주먹 판정 임계 비율
      GRIP_OPEN_RATIO: 1.48,    // 손바닥 펼침 판정 임계 비율 (기울어진 손도 안정 감지)
      LOST_HAND_GRACE_MS: 420,  // 손 이탈 시 감속 전 유예 시간(ms)
      CAMERA_WIDTH: isMobileDevice ? 192 : 256,
      CAMERA_HEIGHT: isMobileDevice ? 144 : 192,
      INFERENCE_INTERVAL_MS: isMobileDevice ? 95 : 52
    },

    STORAGE_BEST_KEY: 'motion_driver1_best_score',
    STORAGE_CITY_BEST_KEY: 'motion_driver1_city_best_score',
    STORAGE_VEHICLE_KEY: 'motion_driver1_vehicle',

    // 일반 도심 사거리 정밀 주행 파라미터 (무한 순환 격자 + 넓은 30m 왕복 4차선 대로)
    CITY: {
      GRID_COUNT: 8,            // 8x8 심리스 순환 격자 (반경 432m 타일 스트리밍으로 벽 없이 무한 주행)
      BLOCK_SIZE: 108,          // 사거리 중심 간 거리 (m)
      ROAD_WIDTH: 30,           // 여유롭게 확장된 왕복 4차선 대로 폭 (m)
      LANE_WIDTH: 7.5,          // 넓은 1개 차선 폭 (m, 1차선 3.75m / 2차선 10.95m)
      SIDEWALK_WIDTH: 6.0,      // 넓은 보행자 인도 폭 (m)
      CURB_HEIGHT: 0.22,        // 인도 경계석 높이 (m)

      // 정밀 주행 차량 물리 (m/s, 1 m/s = 3.6 km/h - 30km/h 빠른 출발 + 이후 부드러운 가속)
      MAX_SPEED: 16.2,          // 약 58 km/h (도심 주행 속도)
      AUTO_CRUISE_SPEED: 9.8,   // 자동 서행 순항 속도 (약 35 km/h)
      REVERSE_MAX_SPEED: -3.6,  // 후진 최고 속도 (약 -13 km/h)
      LAUNCH_SPEED_KMH: 30,     // 1단 빠른 출발 구간 상한 (계기판 30 km/h)
      LAUNCH_ACCEL_RATE: 7.4,   // 0~30 km/h 빠른 출발 가속도 (약 1.2초 도달)
      ACCEL_RATE: 2.9,          // 30 km/h 이후 원래의 부드러운 가속도
      BRAKE_RATE: 13.5,         // 손 활짝 폄 시 즉각·확실한 정차 제동력
      COAST_DRAG: 1.15,         // 페달 뗄 때 자연스러운 탄력 감속
      PEDAL_RAMP_UP: 3.6,       // 출발 시 빠른 페달 응답
      BRAKE_RAMP_UP: 16.0,      // 브레이크 페달 즉각 응답 속도
      PEDAL_RAMP_DOWN: 3.0,     // 페달 해제 복귀 속도
      ACCEL_SMOOTH_RATE: 6.0,   // 가속 필터 계수 (출발 응답 + 부드러움)
      BRAKE_SMOOTH_RATE: 20.0,  // 제동 시 즉각 반응 필터 계수
      WHEELBASE: 2.8,           // 축거 (m)
      MAX_WHEEL_ANGLE_RAD: 0.64,// 최대 앞바퀴 조향각 (~36.7도, 90도 회전 최적화)
      STEER_RESPONSE_SPEED: 5.2,// 앞바퀴 조향 추종 속도
      STEER_CURVE_POWER: 1.4,   // 미세 조향 비선형 곡선 (작은 기울기 정밀 제어)

      // ADAS 주행 보조 (차선 이탈 방지 & 동일 차선 회전 보조)
      LKA_STEER_THRESHOLD: 0.16,// 핸들을 이 이하로 움직이면 차선 유지 작동
      TURN_INTENT_THRESHOLD: 0.22, // 회전 의도 감지 최소 조향 입력
      TURN_OVERRIDE_THRESHOLD: 0.86, // 과도한 핸들 조작 시 보조 해제 임계치

      // 한국형 4구 신호등 주기 (초) - 주행 중심의 빠른 신호 전환 (분리신호 & 직좌 동시신호)
      STRAIGHT_SEC: 4.5,        // 분리신호: 직진 단독 시간
      LEFT_SEC: 4.2,            // 분리신호: 좌회전 전용 시간
      SIMUL_SEC: 6.8,           // 직좌 동시신호: 직진+좌회전 동시 시간
      YELLOW_SEC: 1.4,          // 황색 전환 시간
      ALL_RED_SEC: 0.5,         // 전적색 안전 간격 (보행자 완전 대피 확인)

      // 점수 및 판정
      INITIAL_LIVES: 5,
      INVULNERABLE_SEC: 1.8,
      STOP_BONUS: 200,
      TURN_BONUS: 300,
      SIGNAL_PENALTY: 150,
      CURB_PENALTY: 50
    }
  };

  global.GAME_CONFIG = GAME_CONFIG;
})(window);
