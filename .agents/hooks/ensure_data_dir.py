#!/usr/bin/env python3
"""
Fluent 데이터 폴더 준비 및 경로 출력기 (Antigravity Edition)

[실생활 비유]
새 학기 첫날 학생의 사물함(데이터 폴더)과 공책 보관함(results 폴더)이 없으면
즉시 만들어주고 사물함 주소를 알려주는 준비 도우미 스크립트입니다.

사용법:
  python ensure_data_dir.py          -> 데이터 폴더 절대경로 1줄 출력
  python ensure_data_dir.py --json   -> data_dir, results_dir, backups_dir JSON 출력
"""
import json
import sys
from pathlib import Path

# [1구역: 같은 폴더의 경로 해석 모듈 불러오기]
sys.path.insert(0, str(Path(__file__).resolve().parent))
from fluent_paths import (  # noqa: E402
    ensure_backups_dir,
    ensure_data_dir,
    ensure_results_dir,
    force_utf8_io,
)

force_utf8_io()


# [2구역: 폴더 생성 및 경로 출력]
def main() -> None:
    d = ensure_data_dir()
    r = ensure_results_dir()
    b = ensure_backups_dir()
    if "--json" in sys.argv:
        print(
            json.dumps(
                {
                    "data_dir": str(d),
                    "results_dir": str(r),
                    "backups_dir": str(b),
                },
                indent=2,
                ensure_ascii=False,
            )
        )
    else:
        print(d)


if __name__ == "__main__":
    main()
