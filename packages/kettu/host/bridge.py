"""One environment and one writer lock for the panel, MCP and automatic sync."""
import fcntl
import json
import os
from pathlib import Path
import sys
import time

BASE = Path(__file__).resolve().parent
PROJECT = BASE.parents[2]
STORE = Path.home() / "Library/Application Support/BotStack/memory"
NODE = "/opt/homebrew/bin/node"
PROFILES = {"coordination", "writing", "verification", "publishing", "evidence", "research"}


def launch():
    os.umask(0o077)
    if not STORE.is_dir() or STORE.is_symlink() or not (STORE / "registry.json").is_file():
        raise SystemExit("Independent BotStack registry missing")
    os.environ.update(BOTSTACK_WORKSPACE=str(PROJECT), BOTSTACK_POLICY_PATH=str(BASE.parent / "shared/policy.json"),
                      BOTSTACK_MEMORY_DIR=str(STORE))
    os.chdir(PROJECT)
    runtime = BASE / "runtime-0.2.0"
    if sys.argv[1:] == ["coverage"]:
        import runpy
        rows = runpy.run_path(str(BASE / "inspection.py"))["coverage"]()
        print(json.dumps(rows))
        return
    if sys.argv[1:] == ["panel"]:
        target = [str(runtime / "panel.mjs")]
    elif sys.argv[1:2] == ["sync"]:
        target = [str(runtime / "sync.mjs"), *sys.argv[2:]]
    elif len(sys.argv) == 3 and sys.argv[1] == "mcp" and sys.argv[2] in PROFILES:
        target = [str(runtime / "src/mcp.ts"), "--profile=" + sys.argv[2]]
        os.execv(NODE, [NODE, *target])
    else:
        raise SystemExit("Invalid operation")
    # Keep the descriptor open across exec, including when a host cancels an operation.
    fd = os.open(STORE / ".writer.lock", os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    deadline = time.monotonic() + (30 if sys.argv[1] == "sync" else 3)
    while True:
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            break
        except BlockingIOError:
            if time.monotonic() >= deadline:
                print(json.dumps({"ok": False, "error": "BUSY"}))
                sys.exit(1)
            time.sleep(0.08)
    os.set_inheritable(fd, True)
    os.execv(NODE, [NODE, *target])


if __name__ == "__main__":
    launch()
