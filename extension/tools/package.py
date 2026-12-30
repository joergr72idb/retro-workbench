#!/usr/bin/env python3
"""Packs the extension as a .vsix - VS Code's installer format - without Node, npm or vsce.

    python3 -I extension/tools/package.py           # -> dist/retro-workbench-<version>.vsix
    code --install-extension dist/retro-workbench-<version>.vsix

A .vsix is a zip: [Content_Types].xml, extension.vsixmanifest (the package's description, made
from package.json) and the extension's files under extension/. Only what runs goes in: package.json,
README.md, LICENSE, src/, media/ and templates/ - no tests, no tools. The zip is reproducible: fixed file
order and timestamps, so the same sources give the same bytes.
"""
import json
import os
import re
import sys
import zipfile
from xml.sax.saxutils import escape

EXT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
DIST = os.path.join(EXT, "..", "dist")
FILES = ["package.json", "README.md", "LICENSE"]
FOLDERS = ["src", "media", "templates"]
STAMP = (2026, 1, 1, 0, 0, 0)            # every entry's time: same sources -> same .vsix

TYPES = {".json": "application/json", ".js": "application/javascript", ".md": "text/markdown",
         ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".txt": "text/plain",
         ".py": "text/x-python", ".c": "text/plain", ".h": "text/plain",
         ".vsixmanifest": "text/xml"}


def readme(p, names):
    """The README as VS Code's extension page shows it. That page loads images from https only -
    neither relative paths nor data: URIs (tested with VS Code 1.148, .vsix install) - so local
    images are left out (one on its own line with its caption paragraph); the logo is the page's
    icon anyway. Links outside the package point to the repository (package.json "repository"),
    or lose their link without one."""
    repo = (p.get("repository") or {}).get("url", "").removesuffix(".git")
    packed = set(n.replace(os.sep, "/") for n in names)

    def inside(src):
        rel = os.path.relpath(os.path.normpath(os.path.join(EXT, src)), EXT).replace(os.sep, "/")
        return rel if rel in packed else None

    def repo_url(target):
        path, _, frag = target.partition("#")
        rel = os.path.relpath(os.path.normpath(os.path.join(EXT, path)), os.path.join(EXT, "..")).replace(os.sep, "/")
        return "%s/blob/HEAD/%s%s" % (repo, rel, "#" + frag if frag else "") if repo else None

    local = lambda u: not re.match(r"[a-z][a-z0-9+.-]*:|#", u)
    out, lines, i = [], open(os.path.join(EXT, "README.md"), encoding="utf-8").read().split("\n"), 0
    while i < len(lines):
        line = lines[i]
        m = re.fullmatch(r"\s*!\[[^\]]*\]\(([^)\s]+)\)\s*", line)          # an image on its own line
        if m and local(m.group(1)):
            i += 1
            while i < len(lines) and not lines[i].strip():
                i += 1
            if i < len(lines) and lines[i].lstrip().startswith("*"):       # its caption paragraph
                while i < len(lines) and lines[i].strip():
                    i += 1
            continue
        def img_md(m):
            alt, src = m.group(1), m.group(2)
            if not local(src):
                return m.group(0)
            return ""
        def img_html(m):
            return m.group(0) if not local(m.group(1)) else ""
        def link(m):
            text, target = m.group(1), m.group(2)
            if not local(target) or inside(target.partition("#")[0]):
                return m.group(0)
            url = repo_url(target)
            return "[%s](%s)" % (text, url) if url else text
        line = re.sub(r"!\[([^\]]*)\]\(([^)\s]+)\)", img_md, line)
        line = re.sub(r'<img\b[^>]*\bsrc="([^"]+)"[^>]*>', img_html, line)
        if re.fullmatch(r"\s*<p[^>]*>\s*</p>\s*", line):                  # the logo's empty paragraph
            line = ""
        line = re.sub(r"(?<!!)\[([^\]]+)\]\(([^)\s]+)\)", link, line)
        out.append(line)
        i += 1
    return re.sub(r"\n{3,}", "\n\n", "\n".join(out)).encode("utf-8")   # no gaps where images went


def files():
    out = list(FILES)
    for d in FOLDERS:
        for root, dirs, names in os.walk(os.path.join(EXT, d)):
            dirs.sort()
            dirs[:] = [n for n in dirs if n != "__pycache__"]
            out += [os.path.relpath(os.path.join(root, n), EXT) for n in sorted(names)]
    return out


def manifest(p):
    """extension.vsixmanifest, as vsce writes it (the fields VS Code reads when it installs)."""
    q = lambda s: escape(str(s), {'"': "&quot;"})
    props = {
        "Microsoft.VisualStudio.Code.Engine": p["engines"]["vscode"],
        "Microsoft.VisualStudio.Code.ExtensionDependencies": ",".join(p.get("extensionDependencies", [])),
        "Microsoft.VisualStudio.Code.ExtensionPack": ",".join(p.get("extensionPack", [])),
        "Microsoft.VisualStudio.Code.ExtensionKind": "workspace",
        "Microsoft.VisualStudio.Code.LocalizedLanguages": "",
        "Microsoft.VisualStudio.Services.GitHubFlavoredMarkdown": "true",
    }
    return f"""<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011" xmlns:d="http://schemas.microsoft.com/developer/vsx-schema-design/2011">
  <Metadata>
    <Identity Language="en-US" Id="{q(p["name"])}" Version="{q(p["version"])}" Publisher="{q(p["publisher"])}" />
    <DisplayName>{escape(p["displayName"])}</DisplayName>
    <Description xml:space="preserve">{escape(p["description"])}</Description>
    <Tags>{escape(",".join(p.get("keywords", [])))}</Tags>
    <Categories>{escape(",".join(p.get("categories", [])))}</Categories>
    <GalleryFlags>Public</GalleryFlags>
    <Properties>
{chr(10).join(f'      <Property Id="{k}" Value="{q(v)}" />' for k, v in props.items())}
    </Properties>
    <License>extension/LICENSE</License>
  </Metadata>
  <Installation>
    <InstallationTarget Id="Microsoft.VisualStudio.Code" />
  </Installation>
  <Dependencies />
  <Assets>
    <Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Content.Details" Path="extension/README.md" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Content.License" Path="extension/LICENSE" Addressable="true" />
  </Assets>
</PackageManifest>
"""


def content_types(names):
    exts = sorted(({os.path.splitext(n)[1] for n in names} | {".vsixmanifest"}) - {""})
    unknown = [e for e in exts if e not in TYPES]
    if unknown:
        sys.exit("package.py: no content type for %s - add it to TYPES" % ", ".join(unknown))
    lines = ['<Default Extension="%s" ContentType="%s" />' % (e, TYPES[e]) for e in exts]
    lines += ['<Override PartName="/extension/%s" ContentType="text/plain" />' % n
              for n in names if not os.path.splitext(n)[1]]          # LICENSE
    return ('<?xml version="1.0" encoding="utf-8"?>\n'
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n  '
            + "\n  ".join(lines) + "\n</Types>\n")


def add(z, name, data):
    info = zipfile.ZipInfo(name, STAMP)
    info.compress_type = zipfile.ZIP_DEFLATED
    info.external_attr = 0o644 << 16
    z.writestr(info, data)


def main():
    p = json.load(open(os.path.join(EXT, "package.json")))
    for key in ("name", "publisher", "version", "displayName", "description", "engines"):
        if key not in p:
            sys.exit("package.py: package.json has no %r" % key)
    names = files()
    for n in names:
        if not os.path.isfile(os.path.join(EXT, n)):
            sys.exit("package.py: missing %s" % n)
    os.makedirs(DIST, exist_ok=True)
    out = os.path.normpath(os.path.join(DIST, "%s-%s.vsix" % (p["name"], p["version"])))
    with zipfile.ZipFile(out, "w") as z:
        add(z, "[Content_Types].xml", content_types(names))
        add(z, "extension.vsixmanifest", manifest(p))
        for n in names:
            data = readme(p, names) if n == "README.md" else open(os.path.join(EXT, n), "rb").read()
            add(z, "extension/" + n.replace(os.sep, "/"), data)
    print("%s (%d files, %d bytes)" % (out, len(names), os.path.getsize(out)))
    print("install: code --install-extension %s" % out)


if __name__ == "__main__":
    main()
