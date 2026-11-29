/**
 * Netlify Functions 서버리스 유튜브 실제 자막·번역 추출기 (netlify/functions/youtube-extract.ts)
 *
 * [실생활 비유]
 * 외부 npm 패키지(@netlify/functions) 의존성 없이 모든 Netlify Node 런타임에서 100% 즉시 인식되는
 * 표준 AWS Lambda v1 `handler` 규격입니다!
 */
import { extractYoutubeVideoData } from '../../src/server/youtubeExtractor';

const CORS_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};

export const handler = async (event: {
  httpMethod?: string;
  queryStringParameters?: Record<string, string | undefined> | null;
  rawUrl?: string;
}) => {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: CORS_HEADERS, body: '' };
  }

  let videoId = (event.queryStringParameters?.videoId || '').trim();
  if (!videoId && event.rawUrl) {
    try {
      videoId = (new URL(event.rawUrl).searchParams.get('videoId') || '').trim();
    } catch {
      // ignore
    }
  }

  if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
    return {
      statusCode: 400,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: 'Invalid YouTube videoId' }),
    };
  }

  try {
    const data = await extractYoutubeVideoData(videoId);
    return {
      statusCode: 200,
      headers: {
        ...CORS_HEADERS,
        'Cache-Control':
          data.segments.length > 0 ? 'public, max-age=3600' : 'no-store, max-age=0',
      },
      body: JSON.stringify(data),
    };
  } catch (err) {
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: String(err) }),
    };
  }
};
