@echo off
chcp 65001 >nul
REM ============================================================================
REM [실생활 비유]
REM 내 컴퓨터에만 있던 Fluent 영어스튜디오를 전 세계 누구나 접속할 수 있는
REM 무료 클라우드 매장(https://...netlify.app)에 원클릭으로 입점시켜 주는 '자동 배포 스위치'입니다!
REM ============================================================================

REM [1구역: 프로젝트 폴더로 자동 이동]
cd /d "C:\Users\domod\.gemini\antigravity\scratch\fluent"

echo ============================================================================
echo  [Fluent 영어스튜디오] 외부 공유용 무료 인터넷 주소(https://...) 배포 마법사
echo ============================================================================
echo.
echo [초보자 30초 안내]
echo  1. 처음 실행 시 웹브라우저가 열리면 Google/GitHub/이메일로 무료 로그인 후 [Authorize] 클릭!
echo  2. 터미널에 질문이 나오면 화살표 아래키로 [Create ^& configure a new project] 선택 후 Enter!
echo  3. Team은 그냥 Enter, Site name은 원하는 영어 이름(비워두고 Enter 치면 자동 생성!) 입력!
echo.

REM [2구역: Netlify 로그인 상태 확인 및 미로그인 시 브라우저 인증 창 자동 오픈]
call npx --yes netlify-cli status >nul 2>&1
if errorlevel 1 (
    echo [1/2] Netlify 무료 계정 연결을 위해 브라우저 인증 창을 엽니다...
    call npx --yes netlify-cli login
    if errorlevel 1 (
        echo [오류] 로그인이 완료되지 않았습니다. 창을 다시 실행해 주세요.
        pause
        exit /b 1
    )
)

REM [3구역: 프로덕션 빌드(dist) + 유튜브 실제 자막 서버리스 함수(netlify/functions) 통합 배포!]
echo [2/2] 화면과 유튜브 자막 추출 서버를 인터넷에 업로드합니다...
call npx --yes netlify-cli deploy --build --prod

echo.
echo ============================================================================
echo  [배포 완료!] 위에 초록색으로 표시된 Production URL (https://....netlify.app)을
echo  복사해서 다른 지역 사람들에게 카카오톡·문자로 보내주면 바로 접속해 사용할 수 있습니다!
echo ============================================================================
pause
