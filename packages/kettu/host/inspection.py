"""Read-only W9 checks for the deployed project. No historical host required."""
import hashlib
import json
from pathlib import Path
import re
import runpy

BASE = Path(__file__).resolve().parent
WORKSPACE = BASE.parents[2]
SUPPORT = Path.home() / "Library/Application Support"
KETTU = SUPPORT / "Kettu"
STORE = SUPPORT / "BotStack/memory"


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def read(path):
    require(path.is_file() and not path.is_symlink(), "Missing or linked file: " + path.name)
    return json.loads(path.read_text())


def roles():
    result = read(STORE / "roles.json")
    require(len(result) == 7 and len({r["key"] for r in result.values()}) == 7,
            "Expected seven distinct BotStack roles")
    for bot, role in result.items():
        require(re.fullmatch(r"bot-[a-zA-Z0-9_-]+", bot), "Bad Bot ID")
        live = read(KETTU / "bots" / bot / "bot.json")
        require(live["id"] == bot and live["name"] == role["name"], "Changed Bot identity")
        tools = live["ownTools"]
        servers = [t["name"] for t in tools if t["kind"] == "mcp" and t["name"].startswith("botstack_")]
        skills = {t["name"] for t in tools if t["kind"] == "skill"}
        require(servers == ["botstack_" + role["profile"]] and set(role["skills"]) <= skills,
                "Check MCP and Skills for " + role["key"])
    return result


def role_files():
    return {r["key"]: KETTU / "bots" / bot / "ROLE.md" for bot, r in roles().items()}


def coverage():
    expected = read(STORE / "migration-index.json")
    bindings = roles()
    require(set(expected) == set(bindings), "Migration baseline mismatch")
    details = {}
    for bot, role in bindings.items():
        folder = KETTU / "memory/bots" / bot
        index = folder / "MEMORY.md"
        refs = re.findall(r"\]\(([^)]+)\)", index.read_text())
        require(refs and expected[bot], "Empty memory index")
        seen = set()
        for ref in refs:
            target = folder / ref
            require(target.is_file() and not target.is_symlink() and target.parent == folder,
                    "Broken memory reference for " + role["key"])
            seen.update(hashlib.sha256(line.strip().encode()).hexdigest()
                        for line in target.read_text().splitlines() if line.strip())
        missing = set(expected[bot]) - seen
        details[bot] = dict(links=len(refs), lines=len(expected[bot]), missing=len(missing),
                            indexBytes=index.stat().st_size)
    return details


def mirrors():
    rows = coverage()
    missing = sum(r['missing'] for r in rows.values())
    require(not missing, f"缺少 {missing} 行迁移基线，请核对变动")
    links = sum(r['links'] for r in rows.values())
    lines = sum(r['lines'] for r in rows.values())
    return f"Kettu 角色 {len(rows)}，索引链接 {links}，已核对 {lines} 行迁移基线"


def automations():
    checks = runpy.run_path(str(BASE / "preflight.py"))["CHECKS"]
    script = (BASE / "plugin/sh.kettu/main.js").read_text()
    site = json.loads(re.search(r"^const site = (.+)$", script, re.M)[1])
    active = read(BASE / "active.json")
    current = {r["id"]: r for r in read(KETTU / "state/routines.json")["routines"]}
    jobs = site["jobs"]
    require(set(site["ids"]) == set(roles()) and Path(site["project"]).resolve() == WORKSPACE,
            "Plugin scope mismatch")
    require(len(jobs) == len({j["id"] for j in jobs}) == len(active) == 7
            and set(active) == {j["check"] for j in jobs} == set(checks) - {"out_publish"},
            "Unexpected precheck enrollment")
    for job in jobs:
        name = job["check"]
        routine = current[job["id"]]
        require(not routine["enabled"] and routine["botId"] == job["bot"] in site["ids"]
                and Path(routine["projectPath"]).resolve() == WORKSPACE
                and routine["trigger"]["schedule"]["expression"] == checks[name]
                and "preflight.py consume " + name in routine["prompt"],
                "Routine mismatch: " + name)
        check = BASE.parent / "scripts" / ("precheck_" + name + ".sh")
        require(not check.is_symlink()
                and hashlib.sha256(check.read_bytes()).hexdigest() == active[name]["sha256"],
                "Script drift: " + name)
        if name == "hygiene":
            require("HYGIENE" in routine["prompt"] and "doctor.py" in routine["prompt"],
                    "W9 doctor missing")
    return "Kettu 7 项预检，归属、项目、时间、脚本摘要和回执入口一致"
