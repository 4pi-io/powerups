#!/usr/bin/env python3
"""Checks a 4Pi power-up folder the way the 4Pi app checks a package, then zips it.

Usage: python3 check_powerup.py FOLDER [OUT.zip]

Runs the same rules as the app's installer: the allowed files and their sizes, the
POWERUP.md card, the panel markup, panel.css and logo.svg. If any rule fails it says
why and exits with 1. If all pass and OUT.zip is given, it writes the zip.
"""
import os
import re
import sys
import zipfile

try:
    import yaml
except ImportError:
    sys.exit("Needs PyYAML: python3 -m pip install pyyaml")

KB = 1024
FILES = {  # name: (required, limit in bytes)
    "POWERUP.md": (True, 32 * KB),
    "panel.html": (True, 64 * KB),
    "panel.css": (True, 64 * KB),
    "page.js": (True, 1024 * KB),
    "logo.svg": (True, 64 * KB),
    "cursor.html": (False, 64 * KB),
}
MAX_ZIP = 5 * 1024 * KB
MAX_ABOUT = 8000
FIELDS = ["format", "id", "name", "version", "author", "description", "worksOn", "stores"]
TAGS = set("div span p b i em strong small ul ol li h1 h2 h3 h4 button label input select "
           "option hr br section header footer table thead tbody tr td th svg use template".split())
ATTRS = set("class title role type value min max step placeholder checked disabled selected alt "
            "tabindex href data-control data-bind data-list data-row data-field data-value "
            "data-tooltip data-platform".split())
INPUT_TYPES = set("text search number range checkbox radio button".split())
SVG_TAGS = set("svg g path rect circle ellipse line polyline polygon title defs linearGradient "
               "radialGradient stop".split())
SVG_ATTRS = set("xmlns viewBox width height fill fill-opacity fill-rule clip-rule stroke "
                "stroke-width stroke-linecap stroke-linejoin stroke-dasharray stroke-opacity "
                "opacity d x y x1 y1 x2 y2 cx cy r rx ry fx fy points transform id offset "
                "stop-color stop-opacity gradientUnits gradientTransform".split())
CSS_BANNED = ["url(", "attr(", "image-set(", "src(", "@import", "@font-face", "@namespace",
              "expression", "javascript:", "behavior", "-moz-binding", "\\", "<", ":host",
              "::part", "::slotted"]
PLATFORM = {"keep", "keep-all", "discard", "discard-all"}
ID = re.compile(r"^[a-z0-9-]{1,40}$")


def fail(msg):
    sys.exit(f"✗ {msg}")


def has_control(s, allow=""):
    return any((ord(c) < 32 or 127 <= ord(c) < 160) and c not in allow for c in s)


def bounded(what, v, n):
    if not isinstance(v, str) or not v.strip() or len(v) > n or has_control(v):
        fail(f"POWERUP.md: {what} must be text of 1 to {n} characters")


def check_card(raw):
    m = re.match(r"^---\r?\n(.*?)\r?\n---\r?\n?(.*)$", raw, re.S)
    if not m:
        fail("POWERUP.md must open with --- frontmatter ---")
    front = yaml.safe_load(m.group(1)) or {}
    if not isinstance(front, dict):
        fail("POWERUP.md: the frontmatter must be fields")
    extra = set(front) - set(FIELDS)
    if extra:
        fail(f"POWERUP.md: unknown field {sorted(extra)[0]}")
    for f in FIELDS:
        if f not in front:
            fail(f"POWERUP.md: {f} is missing")
    if front["format"] != 1:
        fail("POWERUP.md: format must be 1")
    if not isinstance(front["id"], str) or not ID.match(front["id"]):
        fail("POWERUP.md: id must be 1 to 40 of a-z, 0-9 and -")
    bounded("name", front["name"], 40)
    bounded("version", front["version"], 20)
    bounded("author", front["author"], 60)
    bounded("description", front["description"], 400)
    w = front["worksOn"]
    if not isinstance(w, list) or not 1 <= len(w) <= 50:
        fail('POWERUP.md: worksOn must list 1 to 50 apps, or "*"')
    if any(x != "*" and not (isinstance(x, str) and ID.match(x)) for x in w):
        fail("POWERUP.md: worksOn holds something that is not an app id")
    s = front["stores"]
    if not isinstance(s, list) or len(s) > 3 or any(x not in ("text", "image", "video") for x in s):
        fail("POWERUP.md: stores may only list text, image and video")
    about = m.group(2).strip()
    if len(about) > MAX_ABOUT:
        fail(f"POWERUP.md: the body is longer than {MAX_ABOUT} characters")
    if has_control(about, "\n\r\t"):
        fail("POWERUP.md: the body has control characters")
    return front


TAG_RE = re.compile(r"<(/?)([A-Za-z0-9]*)")
ATTR_RE = re.compile(r"\s*([A-Za-z0-9-]+)(?:=(\"[^\"]*\"|'[^']*'))?")


def scan(src, check):
    i = 0
    while True:
        i = src.find("<", i)
        if i < 0:
            return
        m = TAG_RE.match(src, i)
        closing, tag = m.group(1) == "/", m.group(2)
        i = m.end()
        attrs = []
        while True:
            while i < len(src) and src[i].isspace():
                i += 1
            if i >= len(src):
                fail("a tag is not closed")
            if src[i] == ">":
                i += 1
                break
            if src.startswith("/>", i):
                i += 2
                break
            if closing:
                fail("a closing tag may not hold attributes")
            a = ATTR_RE.match(src, i)
            if not a or not a.group(1):
                fail(f"<{tag}>: an attribute could not be read")
            name, val = a.group(1), a.group(2)
            if val is None and src[a.end(1):a.end(1) + 1] == "=":
                fail(f"<{tag}>: {name} must be quoted")
            val = (val or "  ")[1:-1]
            if "<" in val or ">" in val:
                fail(f"<{tag}>: {name} holds < or >")
            attrs.append((name, val))
            i = a.end()
        check(tag, closing, attrs)


def check_markup(what, src):
    def check(tag, closing, attrs):
        if tag not in TAGS:
            fail(f"{what}: <{tag}> is not allowed")
        for n, v in attrs:
            if n not in ATTRS and not n.startswith("aria-"):
                fail(f"{what}: attribute {n} is not allowed")
            if n == "href" and not (tag == "use" and re.match(r"^#icon-[a-z0-9-]+$", v)):
                fail(f"{what}: href may only name an icon (#icon-...) on <use>")
            if n == "data-platform" and v not in PLATFORM:
                fail(f"{what}: data-platform must be one of {', '.join(sorted(PLATFORM))}")
            if n == "type" and v not in INPUT_TYPES:
                fail(f"{what}: type {v} is not allowed")
        if tag == "template" and not closing and not any(n == "data-row" for n, _ in attrs):
            fail(f"{what}: <template> must be a data-row")
    scan(src, check)


def check_css(src):
    low = src.lower()
    for bad in CSS_BANNED:
        if bad in low:
            fail(f"panel.css may not use {bad}")


def check_logo(src):
    src = src.strip()
    if not src.startswith("<svg") or not src.endswith("</svg>"):
        fail("logo.svg must be one <svg> element")
    roots = [0]

    def check(tag, closing, attrs):
        if tag not in SVG_TAGS:
            fail(f"logo.svg: <{tag}> is not allowed")
        if tag == "svg" and not closing:
            roots[0] += 1
            vb = dict(attrs).get("viewBox", "").split()
            try:
                ok = len(vb) == 4 and float(vb[2]) > 0 and float(vb[2]) == float(vb[3])
            except ValueError:
                ok = False
            if not ok:
                fail("logo.svg: <svg> needs a square viewBox, such as 0 0 24 24")
        for n, v in attrs:
            if n not in SVG_ATTRS:
                fail(f"logo.svg: attribute {n} is not allowed")
            if n == "xmlns":
                ok = v == "http://www.w3.org/2000/svg"
            elif "url(" in v:
                ok = re.match(r"^url\(#[A-Za-z0-9_-]+\)$", v) is not None
            else:
                ok = not any(c in v for c in ":&\\")
            if not ok:
                fail(f'logo.svg: {n}="{v}" is not allowed')
    scan(src, check)
    if roots[0] != 1:
        fail("logo.svg must hold exactly one <svg>")


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    folder = sys.argv[1]
    out = sys.argv[2] if len(sys.argv) > 2 else None
    texts = {}
    for name, (required, limit) in FILES.items():
        p = os.path.join(folder, name)
        if not os.path.isfile(p):
            if required:
                fail(f"{name} is missing")
            continue
        data = open(p, "rb").read()
        if len(data) > limit:
            fail(f"{name} is {len(data):,} bytes; the limit is {limit:,}")
        try:
            texts[name] = data.decode("utf-8")
        except UnicodeDecodeError:
            fail(f"{name} is not UTF-8")
    card = check_card(texts["POWERUP.md"])
    check_markup("panel.html", texts["panel.html"])
    if "cursor.html" in texts:
        check_markup("cursor.html", texts["cursor.html"])
    check_css(texts["panel.css"])
    check_logo(texts["logo.svg"])
    if out:
        with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
            for name in FILES:
                if name in texts:
                    z.write(os.path.join(folder, name), name)
        if os.path.getsize(out) > MAX_ZIP:
            os.remove(out)
            fail("the zip is larger than 5 MB")
    print(f"✓ {card['name']} {card['version']} passes" + (f", zipped to {out}" if out else ""))


if __name__ == "__main__":
    main()
