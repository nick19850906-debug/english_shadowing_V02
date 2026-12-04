/**
 * Tailwind CSS 디자인 토큰 설정 (tailwind.config.js)
 *
 * [실생활 비유]
 * 성인 친화 Calm Editorial v5 스튜디오의 '인테리어 페인트 색상표와 조명 그림자 규격집'입니다.
 * - linen(#FAF7F2): 눈부심 없는 따뜻한 린넨 종이 배경
 * - sand(#F2ECE3): 차분한 모래빛 보조 패널·칩 배경
 * - clay(#D96B38) / clay-deep(#BE5627): 따뜻한 테라코타 클레이 포인트 버튼
 * - sage(#3D7A68): 안정감 있는 세이지 그린(성취·교정·리포트)
 * - ink(#221D1A) / muted(#665A52): 고대비 깊은 잉크 본문과 차분한 보조 텍스트
 */
/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter"', '"Noto Sans KR"', 'system-ui', '-apple-system', 'sans-serif'],
      },
      colors: {
        // [1구역: Calm Editorial v5 핵심 팔레트]
        linen: '#FAF7F2',
        sand: '#F2ECE3',
        clay: '#D96B38',
        'clay-deep': '#BE5627',
        sage: '#3D7A68',
        ink: '#221D1A',
        muted: '#665A52',
        // [2구역: 기존 컴포넌트 호환용 레거시 토큰 별칭]
        cream: '#FAF7F2',
        oat: '#F2ECE3',
        peach: '#F7E7DA',
        espresso: '#221D1A',
        cocoa: '#665A52',
        coral: '#D96B38',
      },
      boxShadow: {
        // [3구역: Calm Editorial v5 부드러운 에디토리얼 그림자]
        soft: '0 14px 38px -14px rgba(42, 30, 20, 0.09)',
        'soft-lg': '0 22px 50px -16px rgba(42, 30, 20, 0.14)',
        glow: '0 12px 30px -6px rgba(217, 107, 56, 0.34)',
        warm: '0 14px 38px -14px rgba(42, 30, 20, 0.09)',
        'warm-lg': '0 22px 50px -16px rgba(42, 30, 20, 0.14)',
      },
    },
  },
  plugins: [],
};
