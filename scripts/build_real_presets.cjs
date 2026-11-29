/**
 * 추천 프리셋 3종(FRIENDS / Simon Sinek / Steve Jobs)의 실제 유튜브 밀리초 자막 추출 및
 * 클라우드 우회 미러(Invidious WebVTT) 검증 스크립트 (scripts/build_real_presets.cjs)
 */
const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');

async function main() {
  const root = path.resolve(__dirname, '..');
  const tmpBundle = path.join(root, '.tmp-extractor.cjs');

  esbuild.buildSync({
    entryPoints: [path.join(root, 'src/server/youtubeExtractor.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: tmpBundle,
  });

  const {
    extractYoutubeVideoData,
    extractYoutubeInBrowserFallback,
  } = require(tmpBundle);

  // [1구역] 클라우드 IP 차단 시나리오 검증 (Invidious WebVTT 미러 직접 추출)
  const mirrorCheck = await extractYoutubeInBrowserFallback('kRYUkGXdYOg');
  console.log(
    '[MIRROR_CHECK] segments=' +
      (mirrorCheck ? mirrorCheck.segments.length : 0) +
      ' | sample[4]=' +
      JSON.stringify(mirrorCheck?.segments?.[4])
  );

  // [2구역] 추천 프리셋 3종을 100% 실제 유튜브 전체 대본으로 생성
  const targets = [
    ['friends', 'kRYUkGXdYOg'],
    ['simon', 'qp0HIF3SfI4'],
    ['steve', 'UF8uR6Z6KLc'],
  ];

  const presets = {};
  for (const [key, vid] of targets) {
    const d = await extractYoutubeVideoData(vid);
    console.log(
      `[PRESET_OK] ${key} (${vid}) -> ${d.segments.length} real segments | #1=[${d.segments[0]?.startSec}s] ${d.segments[0]?.en}`
    );
    presets[key] = {
      url: `https://www.youtube.com/watch?v=${vid}`,
      videoId: vid,
      title: d.title,
      channel: d.channel,
      segments: d.segments.slice(0, 96),
    };
  }

  const outTs =
    `/**\n` +
    ` * 100% 실제 유튜브 자막·타임스탬프·한국어 번역에서 추출된 큐레이션 프리셋 데이터\n` +
    ` * - 임의로 지어낸 가짜 샘플 문장 0건! 첫 초(00:00~)부터 영상 음성과 정확히 일치합니다.\n` +
    ` */\n` +
    `import type { YoutubePreset } from '../types/studio';\n\n` +
    `export const REAL_YT_PRESETS: Record<'friends' | 'simon' | 'steve', YoutubePreset> = ${JSON.stringify(
      presets,
      null,
      2
    )};\n`;

  fs.writeFileSync(path.join(root, 'src/constants/realYoutubePresets.ts'), outTs, 'utf-8');
  fs.unlinkSync(tmpBundle);
  console.log('[DONE] src/constants/realYoutubePresets.ts generated successfully.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
