@echo off
chcp 65001 >nul
REM ============================================================================
REM [실생활 비유] 프로젝트 폴더 안에서 바로 실행할 수 있는 터미널용 시동 스위치입니다.
REM [1구역] 영어스튜디오 프로젝트 루트 경로로 정확히 이동합니다.
REM ============================================================================
cd /d "C:\Users\domod\.gemini\antigravity\scratch\fluent"

REM [2구역] 서버 기동 후 2초 뒤 기본 웹브라우저로 스튜디오 화면을 자동 오픈합니다.
echo [Fluent Warm Studio v4] 로컬 서버 및 브라우저를 시작합니다...
start "" powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 2; Start-Process 'http://localhost:5173'"
npm run dev
