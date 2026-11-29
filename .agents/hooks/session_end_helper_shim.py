"""
session-end.py 의 일일 백업 함수를 안전하게 호출하기 위한 경량 브리지 모듈입니다.

[실생활 비유]
파이썬 파일 이름에 하이픈(-)이 들어간 'session-end.py'를 다른 파이썬 파일(answer-leak-guard.py)에서
오류 없이 깔끔하게 불러 쓸 수 있게 연결해 주는 '연결 플러그'입니다.
"""
import importlib.util
from pathlib import Path
from typing import Optional


def safe_daily_snapshot(hook_payload: Optional[dict] = None) -> list[str]:
    """session-end.py 의 create_daily_snapshot()을 안전하게 실행합니다."""
    try:
        mod_path = Path(__file__).resolve().parent / "session-end.py"
        spec = importlib.util.spec_from_file_location("fluent_session_end", mod_path)
        if spec and spec.loader:
            mod = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(mod)
            return mod.create_daily_snapshot(hook_payload)
    except Exception:
        pass
    return []
