/**
 * Netlify Functions 서버리스 Gemini API 보안 프록시 (netlify/functions/gemini-proxy.ts)
 * - 표준 AWS Lambda v1 `handler` 포맷으로 패키지 추가 없이 100% 호환됩니다.
 */
const HEADERS: Record<string, string> = {
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export const handler = async (event: {
  httpMethod?: string;
  body?: string | null;
}) => {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: HEADERS, body: '' };
  }

  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers: HEADERS,
      body: JSON.stringify({ error: 'Method Not Allowed' }),
    };
  }

  const serverKey = (
    process.env.GEMINI_API_KEY ||
    process.env.VITE_GEMINI_API_KEY ||
    ''
  ).trim();

  if (!serverKey) {
    return {
      statusCode: 401,
      headers: HEADERS,
      body: JSON.stringify({ error: 'Server GEMINI_API_KEY is not configured' }),
    };
  }

  try {
    const { model = 'gemini-3-flash-preview', payload } = JSON.parse(event.body || '{}') as {
      model?: string;
      payload?: unknown;
    };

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
