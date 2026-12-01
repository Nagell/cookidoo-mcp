#!/usr/bin/env python3
"""Pack skills/<name>/ into skills/<name>.skill, the ZIP that claude.ai's "Upload a skill" takes.

Fixed timestamps and sorted entries: packing the same files gives the same bytes,
so the committed .skill only changes when the skill does. Run: pnpm skill:pack
"""

import sys
import zipfile
from pathlib import Path

SKILLS = Path(__file__).resolve().parent.parent / "skills"


def pack(name: str) -> Path:
    folder = SKILLS / name
    if not (folder / "SKILL.md").is_file():
        sys.exit(f"{folder}/SKILL.md not found")
    target = SKILLS / f"{name}.skill"
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as z:
        for path in sorted(p for p in folder.rglob("*") if p.is_file()):
            info = zipfile.ZipInfo(path.relative_to(SKILLS).as_posix(), date_time=(1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            z.writestr(info, path.read_bytes())
    return target


if __name__ == "__main__":
    for name in sys.argv[1:] or ["cookidoo"]:
        print(pack(name))
