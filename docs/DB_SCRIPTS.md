# Database Helper Scripts (Antigravity Edition)

Two pure-Python scripts under `.agents/hooks/` (and `~/.gemini/config/plugins/fluent/hooks/` when installed as a global Antigravity plugin) manage all six learner databases safely on Windows, macOS, and Linux:

| Script | Purpose |
|---|---|
| `read-db.py` | Load all 6 databases + computed fields (`due_reviews_count`, `next_session_id`, `data_dir`, `results_dir`) in one call |
| `update-db.py` | Apply a session report to all 6 databases atomically (`--file`, `argv[1]`, or `stdin`) |
| `ensure_data_dir.py` | Create and print `data_dir`, `results_dir`, and `backups_dir` (`--json`) |
| `backup-snapshot.py` | Cross-platform Python snapshot utility replacing legacy Bash `precompact-backup.sh` |

> **Windows Note**: Always run scripts with `python` (Python 3.8+), not `python3` (which triggers the Windows Store execution alias stub on Windows 11).

## 1. Reading Databases (`read-db.py`)

```cmd
cd C:\Users\domod\.gemini\antigravity\scratch\fluent
python ".agents/hooks/read-db.py"
```

Outputs a single UTF-8 JSON object:

```json
{
  "databases": {
    "learner_profile": {},
    "progress_db": {},
    "mistakes_db": {},
    "mastery_db": {},
    "spaced_repetition": {},
    "session_log": {}
  },
  "computed": {
    "today": "2026-11-28",
    "due_reviews_count": 3,
    "due_review_items": ["vocab_call_it_a_day"],
    "next_session_id": "session-005",
    "streak_active": true,
    "days_since_last_session": 1,
    "data_dir": "C:\\Users\\domod\\.gemini\\fluent-data",
    "results_dir": "C:\\Users\\domod\\.gemini\\fluent-data\\results",
    "backups_dir": "C:\\Users\\domod\\.gemini\\fluent-data\\.backups"
  }
}
```

Exit codes: `0` = all 6 files loaded, `1` = one or more files missing (`_warnings` included), `2` = critical error.

## 2. Atomically Updating Databases (`update-db.py`)

On Windows PowerShell / CMD, pass `--file <utf8-json-path>` to avoid Bash heredoc syntax errors (`<<'EOF'`) and console pipe encoding issues with Korean text or emojis:

```cmd
cd C:\Users\domod\.gemini\antigravity\scratch\fluent
python ".agents/hooks/update-db.py" --file ".agents/references/db-updater-payload.example.json"
```

`update-db.py` also accepts raw JSON as `argv[1]` or via `stdin` for full backward compatibility with automated test suites (`tests/test_update_db.py`).

### Safety Guarantees
1. **Pre-Update Backup**: Copies all 6 JSON files to `<data_dir>/.backups/pre-update-<session_id>/` before writing (numbered `-2`, `-3` on retries so the original pre-session state is never overwritten).
2. **Two-Phase Atomic Commit**: Writes `.json.tmp` with `flush()` + `os.fsync()`, then swaps all 6 files via `os.replace()`.
3. **Idempotent Retry**: Re-sending the most recent `session_id` replaces that session cleanly from its pre-update backup rather than double-counting sessions or streaks.
4. **Daily Snapshot Sync**: Refreshes `<data_dir>/.backups/YYYYMMDD/` automatically on every update.
