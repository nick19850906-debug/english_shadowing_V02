/**
 * Netlify Functions 서버리스 Gemini API 보안 프록시 (netlify/functions/gemini-proxy.ts)
 *
 * [실생활 비유]
 * 외부 클라우드(Netlify)에 배포했을 때, 소중한 API 비밀번호(GEMINI_API_KEY)를 브라우저 화면에
 * 노출하지 않고 서버 금고 안에서만 안전하게 꺼내 대신 전화해 주는 '보안 교환원'입니다.
 * netlify.toml 의 `/api/gemini -> /.netlify/functions/gemini-proxy` 리다이렉트와 자동 연결됩니다.
 */
export default async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const serverKey = (
    process.env.GEMINI_API_KEY ||
    process.env.VITE_GEMINI_API_KEY ||
    ''
  ).trim();

  if (!serverKey) {
    return new Response(
      JSON.stringify({ error: 'Server GEMINI_API_KEY is not configured' }),
      { status: 401, headers: { 'Content-Type': 'application/json' } }
    );
  }

  try {
    const { model = 'gemini-3-flash-preview', payload } = (await req.json()) as {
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
    return new Response(text, {
      status: upstream.status,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
