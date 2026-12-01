#!/usr/bin/env python3
"""Pack skills/<name>/ into skills/<name>.skill, the ZIP that claude.ai's "Upload a skill" takes.

Fixed timestamps and sorted entries: packing the same files gives the same bytes,
so the committed .skill only changes when the skill does, and CI can check it is current.

  pnpm skill:pack            pack from the working tree
  pnpm skill:pack --index    pack what is staged (the pre-commit hook uses this, so a
                             partly staged SKILL.md never packs unstaged edits)
"""

import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SKILLS = ROOT / "skills"


def files_from_tree(name: str) -> list[tuple[str, bytes]]:
    folder = SKILLS / name
    return [(p.relative_to(SKILLS).as_posix(), p.read_bytes()) for p in sorted(folder.rglob("*")) if p.is_file()]


def files_from_index(name: str) -> list[tuple[str, bytes]]:
    git = lambda *args: subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True).stdout
    paths = sorted(git("ls-files", "-z", f"skills/{name}/").decode().split("\0")[:-1])
    return [(p.removeprefix("skills/"), git("show", f":{p}")) for p in paths]


def pack(name: str, index: bool) -> Path:
    files = files_from_index(name) if index else files_from_tree(name)
    if f"{name}/SKILL.md" not in {path for path, _ in files}:
        sys.exit(f"skills/{name}/SKILL.md not found")
    target = SKILLS / f"{name}.skill"
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as z:
        for path, data in files:
            info = zipfile.ZipInfo(path, date_time=(1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            z.writestr(info, data)
    return target


if __name__ == "__main__":
    args = sys.argv[1:]
    index = "--index" in args
    for name in [a for a in args if a != "--index"] or ["cookidoo"]:
        print(pack(name, index))
