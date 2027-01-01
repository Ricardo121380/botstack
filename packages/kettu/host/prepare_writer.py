"""Stage the single-writer adaptation without changing the source or any project."""
from pathlib import Path
import sys


def transform(source):
    def edit(before, after):
        nonlocal source
        if source.count(before) != 1:
            raise ValueError('Check episode writer version')
        source = source.replace(before, after)

    edit('    for ev in events:\n        kind = ev.get("kind")', '''    if any("decisionRepair" in e for e in events):
        import runpy
        history = Path(__file__).resolve().parents[1] / "kettu/history.py"
        events = runpy.run_path(str(history))["replay_history"](events)
    for ev in events:
        kind = ev.get("kind")''')
    edit('def append_event(project:', '''def append_event(project, ev_payload, expected_rev, policy_path):
    import fcntl
    plan = project / "plan"
    plan.mkdir(parents=True, exist_ok=True)
    with (plan / ".episode-writer.lock").open("a+") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        return _append_event(project, ev_payload, expected_rev, policy_path)


def _append_event(project:''')
    edit('    header = ""\n    if not dec_path.is_file():', '''    if ev.get("kind") == "decision":
        state = project_state(events, ph)
        used = set(state["revokedDecisionIds"]) | {r["id"] for r in state["activeDecisions"]}
        if ev["decisionId"] in used or any("," in x for x in ev.get("supersedes") or []):
            raise ValueError("Duplicate decision ID or comma list. Repeat --supersedes once per ID.")
    # Validate the resulting projection before appending any bytes.
    projected = project_state([*events, ev], ph)
    header = ""
    if not dec_path.is_file():''')
    edit('    events.append(ev)\n    state = project_state(events, ph)', '    state = projected')
    edit('    lines.append("")\n    lines.append("```json <!-- episode-event -->")', '''    elif kind == "checkpoint" and ev.get("reason") == "policy_migration":
        lines.append("- **策略迁移检查点**：仅更新策略与历史决策投影，原有门禁签字和交付不变。")
    lines.append("")
    lines.append("```json <!-- episode-event -->")''')
    compile(source, 'episode_state.py', 'exec')
    return source


if __name__ == '__main__':
    source, target = map(Path, sys.argv[1:])
    data = transform(source.read_text())
    with target.open('x') as out:
        out.write(data)
