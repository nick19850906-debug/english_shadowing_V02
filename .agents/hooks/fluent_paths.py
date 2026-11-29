"""
Fluent 경로 해석기 및 훅 중복 실행 방지 모듈 (Antigravity Edition)

[실생활 비유]
어학원의 '행정실 주소록 & 출석 도장 관리부' 역할을 하는 파일입니다.
학생의 성적표(데이터베이스 6종), 수업 일지(results), 안전 금고(백업 폴더)가
컴퓨터 어디에 있는지 어떤 작업 폴더에서든 정확히 찾아주고,
같은 알림 종이 두 번 울리지 않도록 출석 도장을 찍어 중복 실행을 막아줍니다.

[1구역: 기본 도구 불러오기]
- os, sys, json, time, tempfile, pathlib 등 파이썬 기본 내장 도구만 사용합니다(외부 설치 불필요).
"""
from __future__ import annotations

import json
import os
import sys
import tempfile
import time
from functools import lru_cache
from pathlib import Path
from typing import Optional


# [2구역: Windows 한글·이모지 깨짐 방지 설정]
def force_utf8_io() -> None:
    """표준 입출력(stdin/stdout/stderr)을 UTF-8로 강제 설정합니다.

    [실생활 비유]
    한국어·영어 발음기호·이모지(🔥, 🎯)가 Windows 기본 인코딩(CP949/CP1252) 때문에
    외계어로 깨지거나 오류(UnicodeEncodeError)를 내는 일을 사전에 차단하는 통역기 스위치입니다.
    """
    for stream in (sys.stdin, sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8")
        except (AttributeError, ValueError):
            pass


# [3구역: 학습 데이터 폴더(data_dir) 및 플러그인 루트 자동 탐색]
def _resolve_data_dir_uncached(hook_payload: Optional[dict] = None) -> Path:
    """우선순위에 따라 학습자 6종 JSON 데이터베이스가 저장될 폴더를 찾습니다.

    탐색 순서 (먼저 조건에 맞는 곳이 선택됨):
      1순위: 환경변수 $FLUENT_DATA_DIR (다중 학습자 분리 또는 테스트용 강제 지정)
      2순위: 워크스페이스/프로젝트 내부 ./data 폴더 (learner-profile.json이 이미 있을 때 = 클론 모드)
      3순위: Antigravity 기본 글로벌 데이터 금고 (~/.gemini/fluent-data)
      4순위: 기존 Claude Code에서 쓰던 데이터가 있다면 자동 승계 (~/.claude/fluent-data)
    """
    # 1순위: 환경변수 FLUENT_DATA_DIR 확인
    env = os.environ.get("FLUENT_DATA_DIR")
    if env:
        return Path(env).expanduser().resolve()

    # 2순위: Antigravity 훅 페이로드(workspacePaths, cwd) 또는 환경변수, 현재 폴더의 data/ 확인
    candidate_roots: list[Path] = []
    if isinstance(hook_payload, dict):
        for wp in hook_payload.get("workspacePaths") or []:
            if wp:
                candidate_roots.append(Path(wp))
        if hook_payload.get("cwd"):
            candidate_roots.append(Path(hook_payload["cwd"]))

    for env_key in ("ANTIGRAVITY_WORKSPACE_DIR", "CLAUDE_PROJECT_DIR"):
        val = os.environ.get(env_key)
        if val:
            candidate_roots.append(Path(val))

    candidate_roots.append(Path.cwd())

    for root in candidate_roots:
        try:
            candidate = (root / "data").resolve()
            if (candidate / "learner-profile.json").exists():
                return candidate
        except OSError:
            continue

    # 3순위: Antigravity 전용 글로벌 학습 데이터 경로 (~/.gemini/fluent-data)
    agy_default = (Path.home() / ".gemini" / "fluent-data").resolve()
    if (agy_default / "learner-profile.json").exists():
        return agy_default

    # 4순위: 과거 Claude Code 시절 데이터가 남아 있다면 손실 없이 이어서 사용
    claude_legacy = (Path.home() / ".claude" / "fluent-data").resolve()
    if (claude_legacy / "learner-profile.json").exists():
        return claude_legacy

    return agy_default


@lru_cache(maxsize=1)
def data_dir() -> Path:
    """캐시된 기본 데이터 폴더 경로를 반환합니다 (폴더를 직접 생성하지 않음)."""
    return _resolve_data_dir_uncached(None)


def resolve_data_dir(hook_payload: Optional[dict] = None) -> Path:
    """훅 입력값(workspacePaths 등)이 있을 때 데이터 폴더 경로를 해석합니다."""
    if hook_payload:
        return _resolve_data_dir_uncached(hook_payload)
    return data_dir()


def ensure_data_dir(hook_payload: Optional[dict] = None) -> Path:
    """데이터 폴더 경로를 찾고, 폴더가 없으면 새로 만들어서 반환합니다."""
    d = resolve_data_dir(hook_payload)
    d.mkdir(parents=True, exist_ok=True)
    return d


# [4구역: 수업 결과 일지(results) 및 백업 금고(.backups) 경로 해석]
def results_dir(hook_payload: Optional[dict] = None) -> Path:
    """세션별 마크다운 학습 리포트(fluent-vocab-session-001.md 등) 저장 위치를 반환합니다.

    클론 모드(저장소 내 ./data 사용 중)이고 옆에 ./results 폴더가 있으면 그곳을 쓰고,
    글로벌 플러그인 모드에서는 ~/.gemini/fluent-data/results 폴더에 깔끔하게 모아둡니다.
    """
    d = resolve_data_dir(hook_payload)
    if d.name == "data" and (d.parent / "results").exists():
        return (d.parent / "results").resolve()
    return (d / "results").resolve()


def ensure_results_dir(hook_payload: Optional[dict] = None) -> Path:
    """수업 결과 리포트 폴더를 찾고, 없으면 생성해서 반환합니다."""
    r = results_dir(hook_payload)
    r.mkdir(parents=True, exist_ok=True)
    return r


@lru_cache(maxsize=1)
def plugin_root() -> Path:
    """플러그인 또는 .agents 커스터마이징 루트 폴더 경로를 반환합니다."""
    for key in ("PLUGIN_ROOT", "ANTIGRAVITY_PLUGIN_ROOT", "CLAUDE_PLUGIN_ROOT", "CLAUDE_PROJECT_DIR"):
        env = os.environ.get(key)
        if env:
            return Path(env).resolve()
    # 현재 파일 위치(<root>/hooks/fluent_paths.py)의 한 단계 상위 폴더(<root>) 반환
    return Path(__file__).resolve().parents[1]


def backups_dir(hook_payload: Optional[dict] = None) -> Path:
    """백업 전용 금고 경로(<data_dir>/.backups)를 반환합니다."""
    return resolve_data_dir(hook_payload) / ".backups"


def ensure_backups_dir(hook_payload: Optional[dict] = None) -> Path:
    """백업 금고 폴더를 찾고, 없으면 생성해서 반환합니다."""
    b = backups_dir(hook_payload)
    b.mkdir(parents=True, exist_ok=True)
    return b


# [5구역: 워크스페이스 훅 + 글로벌 플러그인 훅 동시 활성화 시 중복 실행 방지기]
def is_duplicate_hook_event(payload: dict, hook_tag: str, ttl_seconds: float = 15.0) -> bool:
    """동일한 대화 턴/스텝에서 같은 훅이 중복 호출되었는지 판별합니다.

    [실생활 비유]
    교실 문 앞(.agents/hooks.json)과 학교 정문(plugins/fluent/hooks.json)에 똑같은 안내원이 서 있을 때,
    첫 번째 안내원이 이미 인사했다면 두 번째 안내원은 조용히 지나가게 해주는 '출입 확인증'입니다.
    """
    if not isinstance(payload, dict):
        return False
    conv_id = payload.get("conversationId")
    if not conv_id:
        # 단위 테스트나 수동 CLI 실행 시에는 conversationId가 없으므로 중복 차단하지 않음
        return False

    event_name = payload.get("hookEventName", "")
    tool_id = (payload.get("toolCall") or {}).get("id", "")
    step_idx = payload.get("stepIdx", "")
    inv_num = payload.get("invocationNum", "")
    exec_num = payload.get("executionNum", "")

    key = f"{conv_id}|{event_name}|{hook_tag}|{tool_id}|{step_idx}|{inv_num}|{exec_num}"
    stamp_file = Path(tempfile.gettempdir()) / "fluent-agy-hook-dedup.json"
    now = time.time()

    try:
        if stamp_file.exists():
            records = json.loads(stamp_file.read_text(encoding="utf-8"))
            if not isinstance(records, dict):
                records = {}
        else:
            records = {}
    except Exception:
        records = {}

    # 오래된 기록 정리 (TTL 경과분 삭제)
    records = {k: ts for k, ts in records.items() if isinstance(ts, (int, float)) and (now - ts) < ttl_seconds}

    if key in records:
        return True

    records[key] = now
    # 최근 50개만 유지하여 파일 크기 비대화 방지
    if len(records) > 50:
        oldest_keys = sorted(records, key=records.get)[: len(records) - 50]
        for ok in oldest_keys:
            records.pop(ok, None)

    try:
        stamp_file.write_text(json.dumps(records), encoding="utf-8")
    except OSError:
        pass

    return False
