/**
 * Netlify Functions 서버리스 Gemini API 보안 프록시 (netlify/functions/gemini-proxy.ts)
 *
 * [실생활 비유]
 * Netlify 환경변수(GEMINI_API_KEY 또는 VITE_GEMINI_API_KEY)를 서버 금고에만 보관하고,
 * 브라우저 요청(텍스트/오디오 평가, HD TTS, 반실사 AI 초상화 생성)을 안전하게 대신 전달하는 '보안 중계실'입니다.
 * - 표준 AWS Lambda v1 `handler` 규격으로 외부 패키지 의존성 없이 100% 즉시 동작합니다.
 * - GET  /api/gemini -> 서버 키 설정 여부만 { configured: true/false } 형태로 안전하게 반환
 * - POST /api/gemini -> 허용된 Gemini 모델(:generateContent)로 페이로드 중계
 */
const HEADERS: Record<string, string> = {
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

// 안전한 Gemini 모델명 패턴 검사 (경로 조작 방지 + 텍스트/오디오/TTS/반실사 이미지 모델 모두 허용)
const SAFE_MODEL_RE = /^gemini-[a-z0-9._-]+$/i;

export const handler = async (event: {
  httpMethod?: string;
  body?: string | null;
}) => {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: HEADERS, body: '' };
  }

  const serverKey = (
    process.env.GEMINI_API_KEY ||
    process.env.VITE_GEMINI_API_KEY ||
    ''
  ).trim();

  // [1구역: 설정 모달 상태 확인용 헬스체크 (키 값은 절대 노출하지 않음)]
  if (event.httpMethod === 'GET') {
    return {
      statusCode: 200,
      headers: { ...HEADERS, 'Cache-Control': 'no-store' },
      body: JSON.stringify({ configured: Boolean(serverKey) }),
    };
  }

  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers: HEADERS,
      body: JSON.stringify({ error: 'Method Not Allowed' }),
    };
  }

  if (!serverKey) {
    return {
      statusCode: 401,
      headers: HEADERS,
      body: JSON.stringify({
        error: 'Server GEMINI_API_KEY (or VITE_GEMINI_API_KEY) is not configured in Netlify',
      }),
    };
  }

  try {
    const { model = 'gemini-3-flash-preview', payload } = JSON.parse(event.body || '{}') as {
      model?: string;
      payload?: unknown;
    };

    if (!SAFE_MODEL_RE.test(model)) {
      return {
        statusCode: 400,
        headers: HEADERS,
        body: JSON.stringify({ error: 'Unsupported Gemini model name' }),
      };
    }

    const upstream = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(serverKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    );

    const text = await upstream.text();
    return {
      statusCode: upstream.status,
      headers: HEADERS,
      body: text,
    };
  } catch (err) {
    return {
      statusCode: 500,
      headers: HEADERS,
      body: JSON.stringify({ error: String(err) }),
    };
  }
};
