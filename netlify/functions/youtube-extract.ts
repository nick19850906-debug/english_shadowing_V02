/**
 * Netlify Functions 서버리스 유튜브 실제 자막·번역 추출기 (netlify/functions/youtube-extract.ts)
 *
 * [실생활 비유]
 * 다른 지역 사용자가 스마트폰이나 PC에서 아무 유튜브 링크나 붙여넣었을 때,
 * 브라우저 보안(CORS) 장벽 없이 클라우드 서버가 대신 실제 대사·타임스탬프·한국어 번역을 뽑아 전달해 주는 '무인 자막 창구'입니다.
 */
import { extractYoutubeVideoData } from '../../src/server/youtubeExtractor';

const CORS_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};

export default async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const url = new URL(req.url);
  const videoId = (url.searchParams.get('videoId') || '').trim();

  if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
    return new Response(JSON.stringify({ error: 'Invalid YouTube videoId' }), {
      status: 400,
      headers: CORS_HEADERS,
    });
  }

  try {
    const data = await extractYoutubeVideoData(videoId);
    return new Response(JSON.stringify(data), {
      status: 200,
      headers: {
        ...CORS_HEADERS,
        'Cache-Control': 'public, max-age=3600',
      },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: CORS_HEADERS,
    });
  }
};
