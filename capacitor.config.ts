/**
 * Capacitor 하이브리드 모바일 앱(iOS / Android) 설정 파일
 * - 웹(PWA)으로 즉시 설치 가능하며, 추후 `npx cap add ios` / `npx cap add android` 실행 시
 *   dist 빌드 산출물을 그대로 네이티브 하이브리드 앱으로 패키징할 수 있도록 구성되어 있습니다.
 */
const config = {
  appId: 'com.antigravity.fluentstudio',
  appName: 'Anti-Gravity Fluent Studio',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
