/**
 * Vite 설정 및 Fluent 영어교육 하네스 로컬 브리지 서버 (vite.config.ts)
 *
 * [실생활 비유]
 * 프론트엔드 스튜디오(교실 화면)와 파이썬 Fluent 하네스(행정실 6종 DB 금고) 사이를
 * 실시간으로 이어주는 '내선 인터폰 교환기'입니다!
 * - GET  /api/fluent/db      -> read-db.py 를 실행해 6종 DB와 오늘 복습 큐를 즉시 반환
 * - POST /api/fluent/setup   -> 학습자 초기 프로필 6종 JSON DB 부트스트랩 생성
 * - POST /api/fluent/session -> update-db.py --file 을 실행해 원자적 2단계 커밋으로 학습 기록 반영
 * - POST /api/gemini         -> 서버 측 환경변수 GEMINI_API_KEY / VITE_GEMINI_API_KEY 프록시 중계
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { extractYoutubeVideoData } from './src/server/youtubeExtractor';

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function fluentHarnessBridgePlugin(env: Record<string, string>): Plugin {
  const rootDir = process.cwd();
  const hooksDir = path.join(rootDir, '.agents', 'hooks');
  const pythonBin = process.env.PYTHON_BIN || 'python';

  const runPythonHook = (scriptName: string, args: string[] = []) => {
    const scriptPath = path.join(hooksDir, scriptName);
    return spawnSync(pythonBin, [scriptPath, ...args], {
      cwd: rootDir,
      encoding: 'utf-8',
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
    });
  };

  const attachMiddleware = (middlewares: {
    use: (fn: (req: IncomingMessage, res: ServerResponse, next: () => void) => void) => void;
  }) => {
    middlewares.use(async (req, res, next) => {
      const url = req.url?.split('?')[0] || '';

      // [1구역: 실제 유튜브 영상 메타데이터 + 타임스탬프 자막 + 한국어 번역 즉시 추출 API]
      if (url === '/api/youtube/extract' && req.method === 'GET') {
        try {
          const parsedUrl = new URL(req.url || '', 'http://localhost');
          const videoId = (parsedUrl.searchParams.get('videoId') || '').trim();
          if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
            return sendJson(res, 400, { error: '유효하지 않은 유튜브 영상 ID입니다.' });
          }
          const extracted = await extractYoutubeVideoData(videoId);
          return sendJson(res, 200, extracted);
        } catch (err) {
          return sendJson(res, 500, { error: String(err) });
        }
      }

      // [2구역: Fluent 6종 DB 실시간 조회 API]
      if (url === '/api/fluent/db' && req.method === 'GET') {
        if (!fs.existsSync(path.join(hooksDir, 'read-db.py'))) {
          return sendJson(res, 404, { connected: false, error: 'read-db.py not found' });
        }
        const proc = runPythonHook('read-db.py');
        if (proc.stdout) {
          try {
            const parsed = JSON.parse(proc.stdout);
            return sendJson(res, 200, {
              connected: true,
              initialized: proc.status === 0,
              ...parsed,
            });
          } catch (err) {
            return sendJson(res, 500, { connected: false, error: String(err) });
          }
        }
        return sendJson(res, 500, { connected: false, error: proc.stderr || 'Failed to run read-db.py' });
      }

      // [2구역: Fluent 초기 온보딩 6종 DB 부트스트랩 API]
      if (url === '/api/fluent/setup' && req.method === 'POST') {
        try {
          const raw = await readBody(req);
          const body = JSON.parse(raw || '{}');
          const ensureProc = runPythonHook('ensure_data_dir.py', ['--json']);
          const dirs = JSON.parse(ensureProc.stdout || '{}');
          const dataDir = dirs.data_dir;
          if (!dataDir) throw new Error('Could not resolve data_dir');

          const today = new Date().toISOString().slice(0, 10);
          const name = body.name || 'Learner';
          const targetLanguage = body.targetLanguage || 'English';
          const nativeLanguage = body.nativeLanguage || 'Korean';
          const currentLevel = body.currentLevel || 'B1';
          const targetLevel = body.targetLevel || 'C1';
          const dailyGoalMinutes = Number(body.dailyGoalMinutes) || 20;
          const motivation = body.motivation || 'speaking_fluency';

          const profilePath = path.join(dataDir, 'learner-profile.json');
          if (fs.existsSync(profilePath) && !body.forceReset) {
            const existing = JSON.parse(fs.readFileSync(profilePath, 'utf-8'));
            existing.learner = {
              ...existing.learner,
              name,
              native_language: nativeLanguage,
              target_language: targetLanguage,
              current_level: currentLevel,
              target_level: targetLevel,
              daily_goal_minutes: dailyGoalMinutes,
              motivation,
            };
            existing.last_updated = today;
            fs.writeFileSync(profilePath, JSON.stringify(existing, null, 2) + '\n', 'utf-8');
          } else {
            const seedFiles: Record<string, unknown> = {
              'learner-profile.json': {
                learner: {
                  name,
                  native_language: nativeLanguage,
                  other_languages: [],
                  target_language: targetLanguage,
                  current_level: currentLevel,
                  target_level: targetLevel,
                  daily_goal_minutes: dailyGoalMinutes,
                  learning_style: 'balanced',
                  motivation,
                },
                profile_created: today,
                last_updated: today,
                current_streak_days: 0,
                total_sessions: 0,
                total_study_minutes: 0,
                skills: {
                  writing: { current_level: 0, confidence: 0, last_practiced: null, total_practice_time: 0 },
                  speaking: { current_level: 0, confidence: 0, last_practiced: null, total_practice_time: 0 },
                  vocabulary: { current_level: 0, confidence: 0, last_practiced: null, total_practice_time: 0 },
                  reading: { current_level: 0, confidence: 0, last_practiced: null, total_practice_time: 0 },
                  listening: { current_level: 0, confidence: 0, last_practiced: null, total_practice_time: 0 },
                },
                focus_areas: body.focusAreas || ['shadowing_linking', 'natural_phrasing'],
                achievements: [
                  {
                    id: 'profile_created',
                    name: 'Getting Started',
                    earned_date: today,
                    description: 'Anti-Gravity Studio × Fluent 프로필 생성 완료',
                  },
                ],
                preferences: {
                  difficulty_preference: 'adaptive',
                  exercise_types_preferred: ['shadowing', 'roleplay', 'spaced_review'],
                  feedback_style: 'immediate_with_explanation',
                  gamification_enabled: true,
                  use_emojis: true,
                },
              },
              'progress-db.json': {
                metadata: { last_updated: today, language: targetLanguage, tracking_started: today },
                overall_stats: {
                  total_sessions: 0,
                  total_exercises: 0,
                  total_correct: 0,
                  total_incorrect: 0,
                  accuracy_rate: 0.0,
                  total_study_minutes: 0,
                  average_session_duration: 0,
                },
                accuracy_trend: [],
                skill_progress: {},
                weekly_summary: [],
              },
              'mistakes-db.json': {
                metadata: { last_updated: today, total_patterns_tracked: 0, language: targetLanguage },
                error_patterns: {},
              },
              'mastery-db.json': {
                metadata: { last_updated: today, language: targetLanguage },
                skills: {
                  writing: { mastery_level: 0, confidence_score: 0, total_practice_time: 0, last_practiced: null, practice_count: 0, avg_accuracy: 0 },
                  speaking: { mastery_level: 0, confidence_score: 0, total_practice_time: 0, last_practiced: null, practice_count: 0, avg_accuracy: 0 },
                  vocabulary: { mastery_level: 0, confidence_score: 0, total_practice_time: 0, last_practiced: null, practice_count: 0, avg_accuracy: 0 },
                  reading: { mastery_level: 0, confidence_score: 0, total_practice_time: 0, last_practiced: null, practice_count: 0, avg_accuracy: 0 },
                  listening: { mastery_level: 0, confidence_score: 0, total_practice_time: 0, last_practiced: null, practice_count: 0, avg_accuracy: 0 },
                },
                patterns: {},
              },
              'spaced-repetition.json': {
                metadata: { algorithm: 'SM-2', last_updated: today, total_items_tracked: 0, language: targetLanguage },
                daily_limits: { review_items_per_day: 20 },
                review_queue: { today: [], tomorrow: [], this_week: [], later: [] },
                items: {},
              },
              'session-log.json': {
                metadata: { language: targetLanguage, learner_name: name, total_sessions: 0 },
                sessions: [],
                milestones: [],
              },
            };

            for (const [fname, content] of Object.entries(seedFiles)) {
              fs.writeFileSync(path.join(dataDir, fname), JSON.stringify(content, null, 2) + '\n', 'utf-8');
            }
          }

          const readAfter = runPythonHook('read-db.py');
          return sendJson(res, 200, {
            connected: true,
            initialized: true,
            ...JSON.parse(readAfter.stdout),
          });
        } catch (err) {
          return sendJson(res, 500, { error: String(err) });
        }
      }

      // [3구역: Fluent 세션 결과 원자적 업데이트 API (update-db.py --file)]
      if (url === '/api/fluent/session' && req.method === 'POST') {
        try {
          const raw = await readBody(req);
          const sessionPayload = JSON.parse(raw || '{}');

          // 프로필이 아직 없으면 기본 프로필을 먼저 자동 초기화해 오류를 방지합니다.
          const checkProc = runPythonHook('read-db.py');
          let currentDb = checkProc.stdout ? JSON.parse(checkProc.stdout) : null;
          if (checkProc.status !== 0) {
            const ensureProc = runPythonHook('ensure_data_dir.py', ['--json']);
            const dataDir = JSON.parse(ensureProc.stdout).data_dir;
            const today = new Date().toISOString().slice(0, 10);
            const quickSeeds: Record<string, unknown> = {
              'learner-profile.json': {
                learner: { name: 'Studio Learner', native_language: 'Korean', target_language: 'English', current_level: 'B1', target_level: 'C1', daily_goal_minutes: 20, motivation: 'speaking_fluency' },
                profile_created: today,
                last_updated: today,
                current_streak_days: 0,
                total_sessions: 0,
                total_study_minutes: 0,
                skills: {},
                focus_areas: [],
                achievements: [],
                preferences: { gamification_enabled: true, use_emojis: true },
              },
              'progress-db.json': { metadata: { last_updated: today, language: 'English', tracking_started: today }, overall_stats: { total_sessions: 0, total_exercises: 0, total_correct: 0, total_incorrect: 0, accuracy_rate: 0, total_study_minutes: 0, average_session_duration: 0 }, accuracy_trend: [], skill_progress: {}, weekly_summary: [] },
              'mistakes-db.json': { metadata: { last_updated: today, total_patterns_tracked: 0, language: 'English' }, error_patterns: {} },
              'mastery-db.json': { metadata: { last_updated: today, language: 'English' }, skills: {}, patterns: {} },
              'spaced-repetition.json': { metadata: { algorithm: 'SM-2', last_updated: today, total_items_tracked: 0, language: 'English' }, daily_limits: { review_items_per_day: 20 }, review_queue: { today: [], tomorrow: [], this_week: [], later: [] }, items: {} },
              'session-log.json': { metadata: { language: 'English', learner_name: 'Studio Learner', total_sessions: 0 }, sessions: [], milestones: [] },
            };
            for (const [fn, val] of Object.entries(quickSeeds)) {
              const target = path.join(dataDir, fn);
              if (!fs.existsSync(target)) {
                fs.writeFileSync(target, JSON.stringify(val, null, 2) + '\n', 'utf-8');
              }
            }
            const reRead = runPythonHook('read-db.py');
            currentDb = JSON.parse(reRead.stdout);
          }

          if (!sessionPayload.session_id && currentDb?.computed?.next_session_id) {
            sessionPayload.session_id = currentDb.computed.next_session_id;
          }
          if (!sessionPayload.date) {
            sessionPayload.date = new Date().toISOString().slice(0, 10);
          }

          const tmpFile = path.join(os.tmpdir(), `fluent-studio-${Date.now()}.json`);
          fs.writeFileSync(tmpFile, JSON.stringify(sessionPayload, null, 2), 'utf-8');
          const upd = runPythonHook('update-db.py', ['--file', tmpFile]);
          try {
            fs.unlinkSync(tmpFile);
          } catch {
            // ignore
          }

          if (upd.status !== 0) {
            return sendJson(res, 400, { ok: false, error: upd.stderr || upd.stdout });
          }

          const updatedRead = runPythonHook('read-db.py');
          return sendJson(res, 200, {
            ok: true,
            summaryLog: upd.stdout,
            connected: true,
            initialized: true,
            ...JSON.parse(updatedRead.stdout),
          });
        } catch (err) {
          return sendJson(res, 500, { ok: false, error: String(err) });
        }
      }

      // [4구역: 서버 사이드 Gemini API 보안 프록시 (/api/gemini)]
      if (url === '/api/gemini' && req.method === 'GET') {
        const configured = Boolean((env.GEMINI_API_KEY || env.VITE_GEMINI_API_KEY || '').trim());
        return sendJson(res, 200, { configured });
      }
      if (url === '/api/gemini' && req.method === 'POST') {
        try {
          const raw = await readBody(req);
          const { model = 'gemini-3-flash-preview', payload, apiKey: clientKey } = JSON.parse(raw || '{}');
          const serverKey = (clientKey || env.GEMINI_API_KEY || env.VITE_GEMINI_API_KEY || '').trim();
          if (!serverKey) {
            return sendJson(res, 401, { error: 'Missing Gemini API key' });
          }
          const upstream = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(serverKey)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload),
            }
          );
          const data = await upstream.json();
          return sendJson(res, upstream.status, data);
        } catch (err) {
          return sendJson(res, 500, { error: String(err) });
        }
      }

      next();
    });
  };

  return {
    name: 'vite-plugin-fluent-harness-bridge',
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [react(), fluentHarnessBridgePlugin(env)],
    server: {
      port: 5173,
      open: false,
    },
  };
});
