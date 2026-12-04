/**
 * Calm Editorial v5 통합 설정 모달 & 토스트 알림 (src/components/Modals.tsx)
 *
 * [실생활 비유]
 * 메인 화면을 군더더기 없이 쾌적하게 유지하기 위해, 튜터 변경·반실사 초상화 재생성·
 * HD/초고속 음성 전환·STT/VAD 엔진·글자 크기·학습 기록 백업/복원·API 키 설정을
 * 한곳에 정갈하게 통합한 '스튜디오 제어실 서랍'입니다.
 */
import React, { useEffect, useState } from 'react';
import { TUTORS } from '../constants/studioData';
import { checkGeminiProxyConfigured, hasConfiguredEnvKey } from '../services/geminiService';
import type { TutorPortraitMap } from '../services/tutorPortraitService';
import type { SttEngineMode, TtsMode, TutorId } from '../types/studio';
import type { FontScaleMode } from './HeaderNav';
import { TutorAvatar } from './TutorAvatar';

export interface ToastItem {
  id: number;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
}

export const ToastContainer: React.FC<{ toasts: ToastItem[] }> = ({ toasts }) => {
  const styles: Record<ToastItem['type'], string> = {
    info: 'bg-white text-ink border-stone-200',
    success: 'bg-emerald-50 text-emerald-950 border-emerald-200',
    warning: 'bg-amber-50 text-amber-950 border-amber-300',
    error: 'bg-rose-50 text-rose-950 border-rose-200',
  };

  return (
    <div className="fixed bottom-6 right-5 z-50 flex flex-col gap-2.5 max-w-sm pointer-events-none">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto px-5 py-3.5 rounded-2xl border shadow-soft text-sm font-bold anim-enter ${styles[t.type]}`}
        >
          {t.message}
        </div>
      ))}
    </div>
  );
};

interface SettingsModalProps {
  open: boolean;
  tutorId: TutorId;
  tutorPortraits: TutorPortraitMap;
  portraitLoading: Partial<Record<TutorId, boolean>>;
  isRefreshingPortraits: boolean;
  ttsMode: TtsMode;
  sttMode: SttEngineMode;
  vadTimeoutMs: number;
  fontScale: FontScaleMode;
  initialKey: string;
  canInstallPwa: boolean;
  onSelectTutor: (id: TutorId) => void;
  onRefreshPortraits: () => Promise<void>;
  onToggleTtsMode: () => void;
  onChangeSttMode: (mode: SttEngineMode) => void;
  onChangeVadTimeout: (ms: number) => void;
  onChangeFontScale: (scale: FontScaleMode) => void;
  onTriggerInstallPwa: () => Promise<void>;
  onExportJson: () => void;
  onImportJson: (file: File) => Promise<void>;
  onSaveKey: (key: string) => void;
  onClearLocalData: () => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  tutorId,
  tutorPortraits,
  portraitLoading,
  isRefreshingPortraits,
  ttsMode,
  sttMode,
  vadTimeoutMs,
  fontScale,
  initialKey,
  canInstallPwa,
  onSelectTutor,
  onRefreshPortraits,
  onToggleTtsMode,
  onChangeSttMode,
  onChangeVadTimeout,
  onChangeFontScale,
  onTriggerInstallPwa,
  onExportJson,
  onImportJson,
  onSaveKey,
  onClearLocalData,
  onClose,
}) => {
  const [keyVal, setKeyVal] = useState(initialKey);
  const [proxyReady, setProxyReady] = useState<boolean | null>(null);

  useEffect(() => {
    setKeyVal(initialKey);
  }, [initialKey, open]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    void checkGeminiProxyConfigured().then((ok) => {
      if (active) setProxyReady(ok);
    });
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => {
      active = false;
      window.removeEventListener('keydown', onEsc);
    };
  }, [open, onClose]);

  if (!open) return null;

  const envConfigured = hasConfiguredEnvKey();
  const hasUserKey = Boolean(keyVal.trim());

  const connectionStatus = hasUserKey
    ? { label: '✅ 개인 API 키 연결됨', cls: 'bg-emerald-50 text-sage border-emerald-200' }
    : envConfigured
    ? { label: '✅ VITE 환경변수 활성', cls: 'bg-emerald-50 text-sage border-emerald-200' }
    : proxyReady
    ? { label: '✅ Netlify 프록시 활성', cls: 'bg-emerald-50 text-sage border-emerald-200' }
    : { label: '로컬 폴백 / 키 선택 입력', cls: 'bg-amber-50 text-amber-900 border-amber-200' };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-ink/45 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="bg-white rounded-[32px] border border-stone-200/90 shadow-soft-lg w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 sm:p-7 space-y-6 anim-enter">
        {/* [1구역: 모달 헤더] */}
        <div className="flex items-center justify-between pb-3 border-b border-stone-200/80">
          <div>
            <h3 id="settings-modal-title" className="text-lg sm:text-xl font-extrabold text-ink">
              스튜디오 설정
            </h3>
            <p className="text-xs text-muted mt-0.5">
              반실사 튜터 프로필, 음성 엔진 및 학습 기록 관리
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-xl bg-sand/80 hover:bg-sand text-ink font-bold inline-flex items-center justify-center transition"
            aria-label="닫기"
          >
            ✕
          </button>
        </div>

        {/* [2구역: 반실사 AI 튜터 선택 & 실시간 재생성] */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-extrabold text-ink">AI 튜터 선택</p>
            <button
              type="button"
              disabled={isRefreshingPortraits}
              onClick={() => void onRefreshPortraits()}
              className="btn-lift px-3 py-1.5 rounded-xl bg-orange-50 hover:bg-orange-100 disabled:opacity-55 border border-orange-200/80 text-xs font-bold text-clay"
            >
              {isRefreshingPortraits ? '✨ 반실사 그리는 중...' : '✨ 반실사 프로필 새로 그리기'}
            </button>
          </div>

          <div className="grid grid-cols-3 gap-3">
            {(['maya', 'liam', 'victoria'] as TutorId[]).map((id) => {
              const t = TUTORS[id];
              const active = tutorId === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectTutor(id)}
                  className={`tutor-frame p-3 rounded-2xl text-center transition flex flex-col items-center ${
                    active
                      ? 'border-2 border-clay bg-orange-50/70 shadow-sm'
                      : 'border border-stone-200 bg-linen hover:bg-sand/60'
                  }`}
                >
                  <div className="w-16 h-16 rounded-2xl overflow-hidden border-2 border-white shadow-sm mb-2 bg-sand">
                    <TutorAvatar
                      tutorId={id}
                      portraitUrl={tutorPortraits[id]}
                      isLoading={Boolean(portraitLoading[id])}
                    />
                  </div>
                  <div className="text-sm font-extrabold text-ink">{t.shortName}</div>
                  <div className="text-xs text-muted">{t.styleBadge}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* [3구역: 음성 · 인식 엔진 & 화면 글자 크기] */}
        <div className="rounded-2xl bg-linen border border-stone-200/80 p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-ink">원어민 음성 품질</p>
              <p className="text-xs text-muted">HD 원어민 음성 또는 초고속 브라우저 음성</p>
            </div>
            <button
              type="button"
              onClick={onToggleTtsMode}
              className="btn-lift px-3.5 py-2 rounded-xl bg-white hover:bg-sand border border-stone-200 text-sm font-bold text-ink shadow-sm whitespace-nowrap"
            >
              {ttsMode === 'hd' ? '🔊 HD 음성' : '⚡ 초고속 음성'}
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 pt-3 border-t border-stone-200/70">
            <div>
              <p className="text-sm font-bold text-ink">음성 인식 방식</p>
              <p className="text-xs text-muted">정밀 억양 분석(WAV) 또는 실시간 변환</p>
            </div>
            <div className="flex bg-sand p-1 rounded-xl">
              <button
                type="button"
                onClick={() => onChangeSttMode('wav')}
                className={
                  sttMode === 'wav'
                    ? 'px-3 py-1.5 rounded-lg text-xs font-extrabold bg-white text-clay shadow-sm'
                    : 'px-3 py-1.5 rounded-lg text-xs font-bold text-muted hover:text-ink'
                }
              >
                정밀 WAV
              </button>
              <button
                type="button"
                onClick={() => onChangeSttMode('webspeech')}
                className={
                  sttMode === 'webspeech'
                    ? 'px-3 py-1.5 rounded-lg text-xs font-extrabold bg-white text-clay shadow-sm'
                    : 'px-3 py-1.5 rounded-lg text-xs font-bold text-muted hover:text-ink'
                }
              >
                실시간
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-3 border-t border-stone-200/70">
            <div>
              <p className="text-sm font-bold text-ink">말 멈춤 자동 종료</p>
              <p className="text-xs text-muted">말씀이 끝나면 자동으로 분석 시작</p>
            </div>
            <select
              value={vadTimeoutMs}
              onChange={(e) => onChangeVadTimeout(Number(e.target.value))}
              className="px-3 py-2 rounded-xl bg-white border border-stone-200 text-sm font-bold text-ink"
            >
              <option value={1800}>1.8초</option>
              <option value={2200}>2.2초 (추천)</option>
              <option value={3200}>3.2초 (여유롭게)</option>
              <option value={0}>수동 종료</option>
            </select>
          </div>

          <div className="flex items-center justify-between gap-3 pt-3 border-t border-stone-200/70">
            <div>
              <p className="text-sm font-bold text-ink">화면 글자 크기</p>
              <p className="text-xs text-muted">눈이 편안한 크기로 자유롭게 조절</p>
            </div>
            <div className="flex bg-sand p-1 rounded-xl">
              {(
                [
                  { id: 'normal', label: '기본' },
                  { id: 'large', label: '크게' },
                  { id: 'xlarge', label: '특대' },
                ] as Array<{ id: FontScaleMode; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeFontScale(opt.id)}
                  className={
                    fontScale === opt.id
                      ? 'px-3 py-1.5 rounded-lg text-xs font-extrabold bg-white text-clay shadow-sm'
                      : 'px-3 py-1.5 rounded-lg text-xs font-bold text-muted hover:text-ink'
                  }
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* [4구역: 학습 기록 백업·복원 및 앱 설치] */}
        <div className="rounded-2xl bg-orange-50/60 border border-orange-200/70 p-4 space-y-3">
          <div>
            <p className="text-sm font-extrabold text-ink">📦 학습 기록 백업 &amp; 기기 연동</p>
            <p className="text-xs text-muted mt-0.5">
              복습함·맞춤 문장 덱을 JSON 파일로 백업하거나 다른 기기에서 복원할 수 있어요.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onExportJson}
              className="btn-lift flex-1 py-2.5 rounded-xl bg-white hover:bg-sand border border-stone-200 text-xs font-bold text-ink"
            >
              ⬇️ 학습 기록 백업
            </button>
            <label className="btn-lift flex-1 py-2.5 rounded-xl bg-white hover:bg-sand border border-stone-200 text-xs font-bold text-muted hover:text-ink text-center cursor-pointer">
              ⬆️ 백업 불러오기
              <input
                type="file"
                accept="application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void onImportJson(file);
                }}
              />
            </label>
          </div>
          {canInstallPwa && (
            <button
              type="button"
              onClick={() => void onTriggerInstallPwa()}
              className="btn-lift w-full py-2.5 px-4 rounded-xl bg-ink hover:bg-stone-800 text-white text-xs font-bold"
            >
              📲 홈 화면에 스튜디오 앱 설치하기
            </button>
          )}
        </div>

        {/* [5구역: 개인 Gemini API 키 (선택)] */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="api-key-input" className="block text-sm font-bold text-ink">
              🔑 개인 Gemini API 키 (선택)
            </label>
            <span
              className={`px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${connectionStatus.cls}`}
            >
              {connectionStatus.label}
            </span>
          </div>
          <input
            id="api-key-input"
            type="password"
            value={keyVal}
            onChange={(e) => setKeyVal(e.target.value)}
            placeholder="비워두면 Netlify 프록시(/api/gemini) 또는 환경변수 자동 연결"
            className="w-full px-4 py-3 rounded-xl bg-linen border border-stone-200 text-sm text-ink placeholder-muted/65 focus:outline-none focus:ring-2 focus:ring-clay/40"
          />
        </div>

        {/* [6구역: 하단 초기화 및 저장 버튼] */}
        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            onClick={onClearLocalData}
            className="px-4 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-sm font-bold transition"
          >
            기록 초기화
          </button>
          <button
            type="button"
            onClick={() => onSaveKey(keyVal)}
            className="btn-lift px-6 py-2.5 rounded-xl bg-clay hover:bg-clay-deep text-white text-sm font-extrabold shadow-glow"
          >
            저장 후 닫기
          </button>
        </div>
      </div>
    </div>
  );
};
