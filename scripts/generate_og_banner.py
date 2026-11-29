r"""
카카오톡·문자·SNS 링크 공유 미리보기 배너(1200x630 OG Image) 생성기 (scripts/generate_og_banner.py)

[실생활 비유]
다른 지역 지인에게 인터넷 주소(https://...)를 카카오톡으로 보냈을 때,
밋밋한 영문 주소만 뜨지 않고 따뜻한 크림·코랄 디자인의 소개 카드가 예쁘게 뜨도록 만드는 '홍보 간판 제작기'입니다.
- 맑은 고딕(malgun.ttf / malgunbd.ttf)과 textbbox 동적 여백 계산을 사용하여 글자 깨짐·박스 넘침을 완벽히 방지합니다.
"""
import os
from PIL import Image, ImageDraw, ImageFont


def main() -> None:
    w, h = 1200, 630
    img = Image.new("RGB", (w, h), (255, 251, 245))
    px = img.load()

    # [1구역: Warm Studio v4 크림(#FFFBF5) -> 피치(#FFE8D6) 부드러운 배경 그라데이션]
    for y in range(h):
        for x in range(w):
            t = (x * 0.6 + y * 0.4) / (w + h)
            r = 255
            g = int(251 * (1 - t) + 234 * t)
            b = int(245 * (1 - t) + 214 * t)
            px[x, y] = (r, g, b)

    draw = ImageDraw.Draw(img)

    # 우측 상단·좌측 하단 은은한 코랄 포인트 원형 장식
    draw.ellipse([930, -90, 1290, 270], fill=(254, 215, 170))
    draw.ellipse([-100, 430, 240, 770], fill=(254, 226, 226))

    # [2구역: 중앙 화이트 카드 프레임]
    draw.rounded_rectangle(
        [64, 60, w - 64, h - 60],
        radius=42,
        fill=(255, 255, 255),
        outline=(253, 186, 116),
        width=4,
    )

    font_badge = ImageFont.truetype(r"C:\Windows\Fonts\malgunbd.ttf", 22)
    font_title = ImageFont.truetype(r"C:\Windows\Fonts\malgunbd.ttf", 50)
    font_sub = ImageFont.truetype(r"C:\Windows\Fonts\malgun.ttf", 27)
    font_pill = ImageFont.truetype(r"C:\Windows\Fonts\malgunbd.ttf", 21)

    # 좌측 상단 브랜드 배지 (텍스트 실제 폭 기반 자동 크기 계산)
    badge_text = "FLUENT WARM STUDIO v4"
    b_box = draw.textbbox((0, 0), badge_text, font=font_badge)
    b_w = (b_box[2] - b_box[0]) + 48
    draw.rounded_rectangle(
        [120, 115, 120 + b_w, 167],
        radius=26,
        fill=(255, 237, 213),
    )
    draw.text((144, 126), badge_text, font=font_badge, fill=(234, 88, 12))

    # [3구역: 메인 카피 및 3대 핵심 기능 배지]
    draw.text(
        (120, 204),
        "유튜브 링크 하나로 끝내는",
        font=font_title,
        fill=(44, 34, 30),
    )
    draw.text(
        (120, 278),
        "실시간 영어 섀도잉 & AI 회화 스튜디오",
        font=font_title,
        fill=(234, 88, 12),
    )
    draw.text(
        (120, 372),
        "설치 없이 링크만 누르면 PC · 스마트폰 어디서든 바로 시작할 수 있어요",
        font=font_sub,
        fill=(110, 88, 79),
    )

    pills = [
        "[PLAY] 실제 유튜브 자막 싱크",
        "[MIC] 실시간 발음 정밀 채점",
        "[AI] 원어민 롤플레잉 & SM-2",
    ]
    x_cursor = 120
    for label in pills:
        p_box = draw.textbbox((0, 0), label, font=font_pill)
        pill_w = (p_box[2] - p_box[0]) + 44
        draw.rounded_rectangle(
            [x_cursor, 448, x_cursor + pill_w, 504],
            radius=22,
            fill=(247, 239, 229),
            outline=(253, 186, 116),
            width=2,
        )
        draw.text((x_cursor + 22, 462), label, font=font_pill, fill=(44, 34, 30))
        x_cursor += pill_w + 18

    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    out_path = os.path.join(root, "public", "og-share-banner.png")
    img.save(out_path, format="PNG", optimize=True)
    print(f"OG_BANNER_OK: {out_path}")


if __name__ == "__main__":
    main()
