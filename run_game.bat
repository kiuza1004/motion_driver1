@echo off
chcp 65001 > nul
cd /d "%~dp0"
echo Motion Driver 1 로컬 서버를 시작합니다...
python server.py
pause
