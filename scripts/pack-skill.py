#!/usr/bin/env python3
"""Pack skills/<name>/ into skills/<name>.skill, the ZIP that claude.ai's "Upload a skill" takes.

What goes in: exactly the files git tracks under skills/<name>/, so untracked or ignored
files (.DS_Store, drafts, caches) never ship and both modes below pack the same set.
A new file has to be `git add`ed before it is packed.

  pnpm skill:pack            tracked files as they are on disk
  pnpm skill:pack --index    tracked files as they are staged (the pre-commit hook uses this,
                             so a partly staged file never packs unstaged edits)

Packing fails when an inline Markdown link in the skill, [text](path) or ![alt](path), points to a
file that is not in the package. Reference-style links and HTML tags are not checked.
Fixed timestamps and sorted entries: the same files give the same bytes, so CI can check
that the committed .skill is current.
"""

import posixpath
import re
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SKILLS = ROOT / "skills"
LINK = re.compile(r"\]\(\s*<?([^)\s>#]+)")


def git(*args: str) -> bytes:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True).stdout


def tracked(name: str) -> list[tuple[str, str]]:
    # (mode, path) of every file in the index under skills/<name>/
    out = git("ls-files", "-s", "-z", "--", f"skills/{name}/").decode().split("\0")[:-1]
    return [(line.split()[0], line.split("\t", 1)[1]) for line in out]


def collect(name: str, index: bool) -> list[tuple[str, int, bytes]]:
    files = []
    for mode, path in sorted(tracked(name), key=lambda f: f[1]):
        if mode == "120000":
            sys.exit(f"{path} is a symlink; put the real file in the skill folder")
        if index:
            data = git("show", f":{path}")
        else:
            disk = ROOT / path
            if not disk.is_file():
                sys.exit(f"{path} is tracked but missing on disk; restore it or git rm it")
            data = disk.read_bytes()
        files.append((path.removeprefix("skills/"), 0o755 if mode == "100755" else 0o644, data))
    return files


def check_links(files: list[tuple[str, int, bytes]]) -> None:
    packed = {path for path, _, _ in files}
    broken = []
    for path, _, data in files:
        if not path.endswith(".md"):
            continue
        for target in LINK.findall(data.decode("utf-8", "replace")):
            if re.match(r"^[a-z][a-z0-9+.-]*:", target, re.I):  # https:, mailto:, …
                continue
            resolved = posixpath.normpath(posixpath.join(posixpath.dirname(path), target))
            if resolved not in packed and not any(p.startswith(resolved + "/") for p in packed):
                broken.append(f"{path} links to {target}, which is not in the package")
    if broken:
        sys.exit("\n".join(broken) + "\n(new file? git add it first)")


def pack(name: str, index: bool) -> Path:
    files = collect(name, index)
    if f"{name}/SKILL.md" not in {path for path, _, _ in files}:
        sys.exit(f"skills/{name}/SKILL.md is not tracked by git")
    check_links(files)
    target = SKILLS / f"{name}.skill"
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as z:
        for path, mode, data in files:
            info = zipfile.ZipInfo(path, date_time=(1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = mode << 16
            info.create_system = 3  # Unix, so the bytes do not depend on the OS that packs them
            z.writestr(info, data)
    return target


if __name__ == "__main__":
    args = sys.argv[1:]
    index = "--index" in args
    for name in [a for a in args if a != "--index"] or ["cookidoo"]:
        print(pack(name, index))
