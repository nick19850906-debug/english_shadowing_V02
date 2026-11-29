/**
 * 설정 모달, 하이브리드 앱 설치 & 데이터 백업/복원 모달, 토스트 알림 (src/components/Modals.tsx)
 */
import React, { useState } from 'react';
import { hasConfiguredEnvKey } from '../services/geminiService';

export interface ToastItem {
  id: number;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
}

export const ToastContainer: React.FC<{ toasts: ToastItem[] }> = ({ toasts }) => {
  const styles = {
    info: 'bg-white text-espresso border-orange-200',
    success: 'bg-emerald-50 text-emerald-900 border-emerald-200',
    warning: 'bg-amber-50 text-amber-950 border-amber-300',
    error: 'bg-rose-50 text-rose-900 border-rose-200',
  };

  return (
    <div className="fixed bottom-20 sm:bottom-5 right-4 sm:right-6 z-50 flex flex-col gap-2 max-w-sm pointer-events-none">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto px-4 py-3 rounded-2xl border shadow-warm text-xs font-bold animate-fade-in ${styles[t.type]}`}
        >
          {t.message}
        </div>
      ))}
    </div>
  );
};

interface SettingsModalProps {
  open: boolean;
  initialKey: string;
  onClose: () => void;
  onSaveKey: (key: string) => void;
  onClearLocalData: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  initialKey,
  onClose,
  onSaveKey,
  onClearLocalData,
}) => {
  const [keyVal, setKeyVal] = useState(initialKey);
  if (!open) return null;

  const envConfigured = hasConfiguredEnvKey();

  return (
    <div className="fixed inset-0 z-50 bg-espresso/40 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="studio-card bg-white rounded-3xl max-w-md w-full p-6 space-y-4 animate-fade-in">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-extrabold text-espresso">⚙️ 스튜디오 & API 설정</h3>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-oat hover:bg-peach text-espresso font-bold"
          >
            ✕
          </button>
        </div>

        <div className="space-y-3 text-xs text-cocoa">
          <div className="rounded-2xl bg-cream border border-orange-200 p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <label className="block font-extrabold text-espresso">
                🔑 Gemini API 키 연결 상태
              </label>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                  envConfigured || keyVal.trim()
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {envConfigured
                  ? '✅ .env 환경변수 활성'
                  : keyVal.trim()
                  ? '✅ 사용자 키 입력됨'
                  : '서버 프록시 / 로컬 폴백'}
              </span>
            </div>
            <p className="leading-relaxed">
              권장 방식은 프로젝트 루트의 <code className="font-mono">.env</code> 파일에{' '}
              <code className="font-mono">VITE_GEMINI_API_KEY</code> (또는 Netlify 배포 시{' '}
              <code className="font-mono">GEMINI_API_KEY</code>)를 설정하는 것입니다. 임시 테스트용 개인 키를 아래에 직접 입력할 수도 있습니다.
            </p>
            <input
              type="password"
              value={keyVal}
              onChange={(e) => setKeyVal(e.target.value)}
              placeholder="AIza... (비워두면 .env 또는 /api/gemini 프록시 사용)"
              className="w-full px-3 py-2 rounded-xl bg-white border border-orange-200 text-xs text-espresso focus:outline-none focus:ring-2 focus:ring-orange-300"
            />
          </div>

          <div className="rounded-2xl bg-oat/70 p-3.5 space-y-1">
            <p className="font-extrabold text-espresso">🎙️ 듀얼 하이브리드 STT 안내</p>
            <p>
              • <b>Gemini WAV 정밀</b>: 실제 목소리를 16kHz 모노 WAV로 인코딩해 억양·연음을 평가하고 내 목소리 A/B 비교 재생을 지원합니다.
            </p>
            <p>
              • <b>브라우저 실시간</b>: 크롬/엣지에서 0초 딜레이로 동작하며, 오류 시 WAV 모드로 자동 폴백합니다.
            </p>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClearLocalData}
            className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition"
          >
            학습 기록 초기화
          </button>
          <button
            type="button"
            onClick={() => onSaveKey(keyVal)}
            className="px-5 py-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 text-white text-xs font-extrabold shadow-sm transition"
          >
            저장하기
          </button>
        </div>
      </div>
    </div>
  );
};

interface BackupModalProps {
  open: boolean;
  canInstallPwa: boolean;
  onTriggerInstallPwa: () => void;
  onExportJson: () => void;
  onImportJson: (file: File) => void;
  onClose: () => void;
}

export const BackupModal: React.FC<BackupModalProps> = ({
  open,
  canInstallPwa,
  onTriggerInstallPwa,
  onExportJson,
  onImportJson,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-espresso/45 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="studio-card bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 animate-fade-in max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-extrabold text-espresso">
              📲 하이브리드 앱 설치 & 데이터 백업
            </h3>
            <p className="text-[11px] text-cocoa font-medium mt-0.5">
              PC·모바일 홈 화면에 독립 앱(PWA)으로 설치하거나 학습 데이터를 JSON으로 백업하세요
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-oat hover:bg-peach text-espresso font-bold"
          >
            ✕
          </button>
        </div>

        <div className="rounded-2xl bg-cream border border-orange-200 p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-espresso">
              1️⃣ 데스크톱 · 스마트폰 하이브리드 앱(PWA) 설치
            </span>
            <span className="px-2 py-0.5 rounded-full bg-orange-100 text-orange-800 text-[10px] font-bold">
              Standalone App
            </span>
          </div>
          <p className="text-xs text-cocoa leading-relaxed">
            크롬/엣지 주소창 우측 설치 아이콘 또는 iOS Safari &apos;공유 → 홈 화면에 추가&apos;를 누르면 네이티브 앱처럼 전체화면으로 실행됩니다. Capacitor 설정(<code className="font-mono">capacitor.config.ts</code>)도 포함되어 있어 스토어용 하이브리드 패키징이 가능합니다.
          </p>
          {canInstallPwa && (
            <button
              type="button"
              onClick={onTriggerInstallPwa}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 text-white text-xs font-extrabold shadow-sm transition"
            >
              📲 지금 홈 화면에 앱 설치하기
            </button>
          )}
        </div>

        <div className="rounded-2xl bg-oat/70 border border-orange-200/70 p-4 space-y-2.5">
          <span className="block text-xs font-extrabold text-espresso">
            2️⃣ 내 커스텀 덱 · 복습함 데이터 JSON 백업/복원
          </span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onExportJson}
              className="flex-1 py-2.5 px-3 rounded-xl bg-white hover:bg-orange-50 border border-orange-200 text-xs font-bold text-espresso transition"
            >
              ⬇️ 데이터 JSON 내보내기
            </button>
            <label className="flex-1 py-2.5 px-3 rounded-xl bg-white hover:bg-orange-50 border border-orange-200 text-xs font-bold text-cocoa text-center cursor-pointer transition">
              ⬆️ JSON 불러오기
              <input
                type="file"
                accept="application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) onImportJson(file);
                }}
              />
            </label>
          </div>
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-oat hover:bg-peach text-espresso text-xs font-extrabold transition"
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
};
