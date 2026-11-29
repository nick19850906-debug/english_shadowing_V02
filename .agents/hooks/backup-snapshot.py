#!/usr/bin/env python3
"""
Fluent 수동/사전 안전 스냅샷 백업 유틸리티 (precompact-backup.sh 순수 파이썬 대체본)

[실생활 비유]
기존 Claude Code 버전에서는 Windows 기본 명령 프롬프트(CMD/PowerShell)에서 실행되지 않는
리눅스 전용 Bash 스크립트(precompact-backup.sh)를 썼습니다.
이 파일은 Windows·macOS·Linux 어디서든 파이썬 하나로 즉시 안전 백업본을 만들어 주는
크로스플랫폼 백업 스위치입니다.

사용법:
  python backup-snapshot.py                   -> .backups/precompact/ 에 백업 저장
  python backup-snapshot.py --tag before-edit -> .backups/before-edit/ 에 백업 저장
"""
import shutil
import sys
from pathlib import Path

# [1구역: 경로 해석 모듈 연결]
sys.path.insert(0, str(Path(__file__).resolve().parent))
from fluent_paths import (  # noqa: E402
    data_dir,
    ensure_backups_dir,
    force_utf8_io,
)

force_utf8_io()


# [2구역: 지정된 태그 폴더에 모든 JSON 파일 복사]
def main() -> None:
    tag = "precompact"
    if len(sys.argv) >= 3 and sys.argv[1] == "--tag":
        tag = sys.argv[2]

    d = data_dir()
    if not d.exists():
        print(f"[Fluent] No data directory found at {d} (nothing to back up)")
        sys.exit(0)

    json_files = list(d.glob("*.json"))
    if not json_files:
        print(f"[Fluent] No JSON databases found in {d} (nothing to back up)")
        sys.exit(0)

    target = ensure_backups_dir() / tag
    target.mkdir(parents=True, exist_ok=True)
    for jf in json_files:
        shutil.copy2(jf, target / jf.name)

    print(f"[Fluent] 🔒 Backup saved ({len(json_files)} files) -> {target}")


if __name__ == "__main__":
    main()
