"""Builds the registry site from powerups/<id>/ into site/.

site/index.json lists every power-up (its card's frontmatter, the zip's size and
sha256, and its logo inline); site/packages/<id>-<version>.zip are the zips. The
zips are deterministic, so the same folder always gives the same sha256.

This checks the folder's shape so a pull request fails early. The app checks
every package again, fully, before anyone can install it.
"""
import hashlib
import io
import json
import pathlib
import re
import sys
import zipfile

import yaml

ROOT = pathlib.Path(__file__).resolve().parent.parent
FILES = {"POWERUP.md", "logo.svg", "panel.html", "panel.css", "page.js"}
OPTIONAL = {"cursor.html"}
FIELDS = ["format", "id", "name", "version", "author", "description", "worksOn", "stores"]
ID = re.compile(r"^[a-z0-9-]{1,40}$")
VERSION = re.compile(r"^[A-Za-z0-9.+-]{1,20}$")
MAX_ZIP = 5 * 1024 * 1024


def card(path):
    text = path.read_text(encoding="utf-8")
    m = re.match(r"\A---\r?\n(.*?)\r?\n---", text, re.S)
    if not m:
        raise ValueError("POWERUP.md must open with --- frontmatter ---")
    front = yaml.safe_load(m.group(1))
    if not isinstance(front, dict) or sorted(front) != sorted(FIELDS):
        raise ValueError(f"the frontmatter must have exactly: {', '.join(FIELDS)}")
    for key in ("id", "name", "version", "author", "description"):
        if not isinstance(front[key], str):
            raise ValueError(f"{key} must be text (quote the version)")
    return front


def package(folder):
    names = {p.name for p in folder.iterdir() if not p.name.startswith(".")}
    missing = FILES - names
    extra = names - FILES - OPTIONAL
    if missing or extra:
        raise ValueError(f"missing {sorted(missing)}, not allowed {sorted(extra)}")
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name in sorted(names):
            info = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            z.writestr(info, (folder / name).read_bytes())
    return buf.getvalue()


def main(out):
    entries = []
    (out / "packages").mkdir(parents=True, exist_ok=True)
    for folder in sorted((ROOT / "powerups").iterdir()):
        if not folder.is_dir():
            continue
        try:
            front = card(folder / "POWERUP.md")
            if front["id"] != folder.name or not ID.match(folder.name):
                raise ValueError("the folder name must be the id (a-z, 0-9 and -)")
            if not VERSION.match(front["version"]):
                raise ValueError("version may only hold letters, digits, . - and +")
            data = package(folder)
            if len(data) > MAX_ZIP:
                raise ValueError("the package is larger than 5 MB")
        except (ValueError, yaml.YAMLError) as e:
            sys.exit(f"powerups/{folder.name}: {e}")
        (out / "packages" / f"{front['id']}-{front['version']}.zip").write_bytes(data)
        entries.append({
            **{k: front[k] for k in FIELDS},
            "size": len(data),
            "sha256": hashlib.sha256(data).hexdigest(),
            "logo": (folder / "logo.svg").read_text(encoding="utf-8").strip(),
        })
    (out / "index.json").write_text(json.dumps({"format": 1, "powerups": entries}, indent=1), encoding="utf-8")
    print(f"{len(entries)} power-ups → {out}")


if __name__ == "__main__":
    main(pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "site")
