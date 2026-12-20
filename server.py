"""Motion Driver 1 로컬 HTTP 실행 서버 (표준 라이브러리 전용, 비용 0원)"""

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import socket
import sys
import webbrowser


DEFAULT_PORT = 8080


class GameHTTPRequestHandler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js": "application/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".glb": "model/gltf-binary",
        ".mp3": "audio/mpeg",
    }


def find_available_port(start_port: int) -> int:
    for port in range(start_port, start_port + 20):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            if sock.connect_ex(("127.0.0.1", port)) != 0:
                return port
    return start_port


def main() -> None:
    root_dir = Path(__file__).resolve().parent
    port = find_available_port(DEFAULT_PORT)
    handler = partial(GameHTTPRequestHandler, directory=str(root_dir))

    server = ThreadingHTTPServer(("127.0.0.1", port), handler)
    url = f"http://localhost:{port}"
    print(f"Motion Driver 1 실행 중: {url}")
    print("종료하려면 Ctrl+C를 누르세요.")

    try:
        webbrowser.open(url)
    except Exception:
        pass

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n서버를 종료합니다.")
    finally:
        server.server_close()


if __name__ == "__main__":
    sys.exit(main())
