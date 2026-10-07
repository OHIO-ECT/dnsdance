"""Shipped file scan.

Enforces the house rules that a linter will not: no em dash, no en dash, no
ellipsis anywhere, no external http references, ASCII safe text inside the SVG,
and balanced braces in the JavaScript.

  .venv/bin/python tests/scan.py
"""

import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

SKIP_DIRS = {".git", ".venv", "venv", "__pycache__", "shots", "node_modules"}
SCAN_EXT = {".py", ".js", ".css", ".html", ".md", ".conf", ".service", ".txt"}

# iz.css is a copy of the shared Izzy stylesheet. It is not ours to reformat,
# so the dash rule does not apply to it. iz-about.js is the standard ECT About
# box, copied byte for byte from OHIO-ECT/nightshift, and is never edited here.
VENDORED = {"static/iz.css", "docs/docs.css", "static/src/iz-about.js"}

BANNED = {
    "em dash": "—",
    "en dash": "–",
    "ellipsis": "…",
    "smart quote": "“",
    "smart apostrophe": "’",
}

# Hosts a hyperlink may point at. Loading a resource from any of these is still
# refused; this list only governs where a link may go.
LINK_HOSTS = ("ohio.edu", "github.com/OHIO-ECT")

# Arrows and box drawing do not survive a PNG export or a PDF page.
SVG_UNSAFE = re.compile(r"[←-⇿─-╿■-◿]")


def files():
    for base, dirs, names in os.walk(ROOT):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        for n in names:
            if os.path.splitext(n)[1] in SCAN_EXT:
                yield os.path.join(base, n)


def rel(path):
    return os.path.relpath(path, ROOT).replace(os.sep, "/")


def strip_code_noise(text):
    """Blank out comments and string bodies before looking for ES5 syntax.

    Without this the word "let" in an English sentence inside a comment reads
    as a let declaration, and every comment in the codebase becomes a
    violation.
    """
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    text = re.sub(r"(^|[^:])//[^\n]*", r"\1", text)
    text = re.sub(r"'(?:\\.|[^'\\])*'", "''", text)
    text = re.sub(r'"(?:\\.|[^"\\])*"', '""', text)
    return text


def main():
    problems = []

    for path in files():
        r = rel(path)
        # This file defines the banned characters, so it necessarily contains
        # them. Checking it against itself can only ever fail.
        if r == "tests/scan.py":
            continue
        try:
            text = open(path, encoding="utf-8").read()
        except UnicodeDecodeError:
            problems.append("%s: not valid UTF-8" % r)
            continue

        if r not in VENDORED:
            for label, ch in BANNED.items():
                if ch in text:
                    line = text[:text.index(ch)].count("\n") + 1
                    problems.append("%s:%d: %s" % (r, line, label))
            if "..." in text:
                for i, ln in enumerate(text.splitlines(), 1):
                    if "..." in ln:
                        problems.append("%s:%d: three period ellipsis" % (r, i))
                        break

        # Nothing is LOADED from another host: no CDN, no external stylesheet,
        # no remote image. That is what keeps the page self contained.
        for m in re.finditer(r'src\s*=\s*["\']([^"\']+)', text):
            url = m.group(1)
            if url.startswith("http://") or url.startswith("https://"):
                problems.append("%s: loads a resource from another host, %s"
                                % (r, url))

        # A hyperlink loads nothing, so it is allowed, but only to places we
        # actually own. Anything else in a link is almost certainly a mistake.
        for m in re.finditer(r'href\s*=\s*["\']([^"\']+)', text):
            url = m.group(1)
            if url.startswith("http://"):
                problems.append("%s: insecure link %s" % (r, url))
            elif url.startswith("https://") and not any(
                    host in url for host in LINK_HOSTS):
                problems.append("%s: link to an unexpected host, %s" % (r, url))

        if r.endswith(".js"):
            if text.count("{") != text.count("}"):
                problems.append("%s: unbalanced braces" % r)
            if text.count("(") != text.count(")"):
                problems.append("%s: unbalanced parentheses" % r)
            # ES5 only in the shipped browser code.
            if r.startswith("static/src/"):
                code = strip_code_noise(text)
                for pat, why in ((r"=>", "arrow function"),
                                 (r"`", "template literal"),
                                 (r"\bclass\s+\w+\s*\{", "class"),
                                 (r"\bconst\s+\w+\s*=", "const"),
                                 (r"\blet\s+\w+\s*[=;]", "let")):
                    m = re.search(pat, code)
                    if m:
                        line = code[:m.start()].count("\n") + 1
                        problems.append("%s:~%d: %s, ES5 only here"
                                        % (r, line, why))

        if r.endswith("render.js"):
            m = SVG_UNSAFE.search(text)
            if m:
                problems.append("%s: character %r is not safe in the SVG"
                                % (r, m.group(0)))

    if problems:
        print("SCAN FAILED (%d)" % len(problems))
        for p in problems:
            print("  " + p)
        return 1
    print("scan clean")
    return 0


if __name__ == "__main__":
    sys.exit(main())
