r"""
Fluent 영어스튜디오 전용 고해상도 아이콘(.ico & 검수용 .png) 생성 스크립트 (scripts/generate_launcher_icon.py)

[실생활 비유]
바탕화면에 놓일 'Fluent 영어스튜디오.exe' 실행 파일에 따뜻한 코랄·크림 감성의
정품 앱 배지(아이콘)를 입혀주는 '아이콘 공방' 스크립트입니다.
- 맑은 고딕 볼드(C:\Windows\Fonts\malgunbd.ttf)만 사용하여 글자 깨짐을 원천 차단합니다.
"""
import os
from PIL import Image, ImageDraw, ImageFont


# [1구역: 그라데이션 및 둥근 사각형 아이콘 캔버스 생성]
def build_icon_master(size: int = 256) -> Image.Image:
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))

    # 코랄(#F97316) -> 로즈피치(#FB7185) 대각선 그라데이션 배경 생성
    grad = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    g_px = grad.load()
    for y in range(size):
        for x in range(size):
            t = (x * 0.55 + y * 0.45) / max(1, size - 1)
            r = int(249 * (1 - t) + 244 * t)
            g = int(115 * (1 - t) + 63 * t)
            b = int(22 * (1 - t) + 94 * t)
            g_px[x, y] = (r, g, b, 255)

    # 둥근 앱 스쿼클 마스크 적용
    mask = Image.new("L", (size, size), 0)
    m_draw = ImageDraw.Draw(mask)
    pad = 10
    m_draw.rounded_rectangle(
        [pad, pad, size - pad - 1, size - pad - 1],
        radius=58,
        fill=255,
    )
    img.paste(grad, (0, 0), mask)

    draw = ImageDraw.Draw(img)

    # [2구역: 내부 크림색(#FFFBF5) 글래스 카드 및 헤드폰/재생 포인트 장식]
    inner = 34
    draw.rounded_rectangle(
        [inner, inner, size - inner - 1, size - inner - 1],
        radius=40,
        fill=(255, 251, 245, 248),
        outline=(255, 232, 214, 255),
        width=4,
    )

    # 우측 상단 따뜻한 오렌지 재생(Play) 삼각형 배지
    cx, cy, cr = size - 68, 68, 22
    draw.ellipse(
        [cx - cr, cy - cr, cx + cr, cy + cr],
        fill=(249, 115, 22, 255),
    )
    draw.polygon(
        [(cx - 6, cy - 10), (cx - 6, cy + 10), (cx + 11, cy)],
        fill=(255, 251, 245, 255),
    )

    # [3구역: 중앙 타이포그래피 ('F' + 'STUDIO') 렌더링 — 맑은 고딕 볼드 고정]
    font_big = ImageFont.truetype(r"C:\Windows\Fonts\malgunbd.ttf", 104)
    font_sub = ImageFont.truetype(r"C:\Windows\Fonts\malgunbd.ttf", 24)

    # 메인 'F' 글자 (딥 에스프레소 #2C221E)
    f_bbox = draw.textbbox((0, 0), "F", font=font_big)
    f_w = f_bbox[2] - f_bbox[0]
    f_x = (size - f_w) // 2 - 10
    f_y = 40
    draw.text((f_x, f_y), "F", font=font_big, fill=(44, 34, 30, 255))

    # 하단 'FLUENT' 서브 라벨 (코랄 #EA580C)
    sub_text = "FLUENT"
    s_bbox = draw.textbbox((0, 0), sub_text, font=font_sub)
    s_w = s_bbox[2] - s_bbox[0]
    s_x = (size - s_w) // 2
    s_y = size - 78
    draw.text((s_x, s_y), sub_text, font=font_sub, fill=(234, 88, 12, 255))

    return img


def main() -> None:
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    public_dir = os.path.join(root, "public")
    os.makedirs(public_dir, exist_ok=True)

    ico_path = os.path.join(public_dir, "fluent-studio.ico")
    preview_png = os.path.join(public_dir, "fluent-studio-icon-preview.png")

    master = build_icon_master(256)
    master.save(preview_png, format="PNG")
    master.save(
        ico_path,
        format="ICO",
        sizes=[(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)],
    )
    print(f"ICON_OK: {ico_path}")
    print(f"PREVIEW_OK: {preview_png}")


if __name__ == "__main__":
    main()
