import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import './polish.css';

// 하이브리드 앱(PWA) 서비스 워커 등록 (프로덕션 빌드 환경에서 오프라인 셸 활성화)
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // 로컬/샌드박스 환경에서의 등록 실패는 무시
    });
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
