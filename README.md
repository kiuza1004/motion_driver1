# Motion Driver 1

일반 웹캠과 오픈소스 라이브러리(**MediaPipe Hands**, **Three.js r147**)만으로 실행되는 3D 모션캡쳐 드라이브 웹앱입니다. (비용 0원, 별도 빌드 불필요)

## 실행 방법

웹캠 권한(`getUserMedia`)은 보안상 `http://localhost` 환경에서 안정적으로 동작합니다.

1. `run_game.bat`을 더블클릭하거나 터미널에서 아래 명령어를 실행합니다.
   ```powershell
   python server.py
   ```
2. 브라우저에서 `http://localhost:8080`이 열리면 **드라이브 시작**을 누르고 카메라 권한을 허용합니다.

## 조작 방법

- **조향 (핸들)**: 카메라 앞에 양손을 들고 가상 핸들을 잡듯 좌우로 기울입니다.
- **가속**: 양손(또는 한 손)을 주먹 쥡니다. (`자동 가속` 모드 선택 시 손 기울기만으로 주행)
- **브레이크**: 양손 손바닥을 활짝 폅니다.
- **비상/키보드 조작**: 웹캠이 없거나 수동 조작이 필요할 때 `WASD` 또는 방향키(`←/→/↑/↓`), 일시정지 `Esc` / `P`를 사용할 수 있습니다.

## 폴더 구조

```text
motion_driver1/
├── index.html       # 메인 화면 및 HUD
├── css/style.css    # 레이싱 UI 스타일
├── js/
│   ├── config.js    # 물리/모션 보정 파라미터
│   ├── motion.js    # MediaPipe Hands 양손 추적 및 EMA 필터
│   ├── audio.js     # Web Audio API 엔진음·효과음
│   ├── game.js      # Three.js 3D 고속도로 주행 엔진
│   └── main.js      # 앱 상태 및 입력 통합 컨트롤러
├── server.py        # Python 표준 라이브러리 로컬 HTTP 서버
└── run_game.bat     # Windows 원클릭 실행 스크립트
```
