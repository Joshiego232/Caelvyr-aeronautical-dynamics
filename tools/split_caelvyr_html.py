#!/usr/bin/env python3
"""Split the patched Caelvyr simulator HTML into ordered HTML, CSS and JS files."""
from __future__ import annotations

import argparse
import re
import shutil
from pathlib import Path

STYLE_RE = re.compile(
    r"(?P<open><style\b(?P<attrs>[^>]*)>)(?P<body>.*?)(?P<close></style\s*>)",
    re.IGNORECASE | re.DOTALL,
)
SCRIPT_RE = re.compile(
    r"(?P<open><script\b(?P<attrs>[^>]*)>)(?P<body>.*?)(?P<close></script\s*>)",
    re.IGNORECASE | re.DOTALL,
)
PREMIUM_CSS_MARKER = "/* CAELVYR 1.1.0 premium aeronautical flight-deck interface */"
PREMIUM_JS_MARKER = "/* CAELVYR 1.1.0 premium flight systems"

CSS_FILES = {
    1: "base-hud.css",
    2: "livery-and-controls.css",
    3: "caelvyr-theme.css",
}
JS_FILES = {
    1: "vendor/three-r128.js",
    2: "vendor/gltf-loader-r128.js",
    3: "engine/simulator-runtime.js",
}


def attr_value(attrs: str, name: str) -> str:
    match = re.search(
        r"\b" + re.escape(name) + r"""\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))""",
        attrs,
        re.IGNORECASE,
    )
    return next((value for value in match.groups() if value is not None), "") if match else ""


def is_executable_script(attrs: str) -> bool:
    if re.search(r"\bsrc\s*=", attrs, re.IGNORECASE):
        return False
    script_type = attr_value(attrs, "type").strip().lower()
    return (
        not script_type
        or script_type == "module"
        or script_type.startswith("text/javascript")
        or script_type.startswith("application/javascript")
        or script_type in ("text/ecmascript", "application/ecmascript", "text/babel")
    )


def safe_link_attrs(attrs: str) -> str:
    kept = []
    for name in ("media", "title", "id", "disabled"):
        match = re.search(
            r"\b" + name + r"""(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?""",
            attrs,
            re.IGNORECASE,
        )
        if match:
            kept.append(match.group(0))
    return (" " + " ".join(kept)) if kept else ""


def safe_script_attrs(attrs: str) -> str:
    # Async/defer have different timing for external files than inline scripts.
    cleaned = re.sub(
        r"""\s+(?:async|defer)(?:\s*=\s*(?:'[^']*'|"[^"]*"|[^\s>]+))?""",
        "",
        attrs,
        flags=re.IGNORECASE,
    )
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return (" " + cleaned) if cleaned else ""


def copy_assets(source_dir: Path, output_dir: Path) -> None:
    for item in source_dir.iterdir():
        if item.name == "index.html":
            continue
        destination = output_dir / item.name
        if item.is_dir():
            shutil.copytree(item, destination, dirs_exist_ok=True)
        elif item.is_file():
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(item, destination)


def split_html(input_html: Path, output_dir: Path, assets_dir: Path) -> dict[str, int]:
    if not input_html.is_file():
        raise SystemExit(f"Simulator HTML was not found: {input_html}")
    if output_dir.exists():
        shutil.rmtree(output_dir)
    output_dir.mkdir(parents=True)
    copy_assets(assets_dir, output_dir)

    html = input_html.read_text(encoding="utf-8")
    css_dir = output_dir / "caelvyr" / "styles"
    js_dir = output_dir / "caelvyr" / "scripts"
    feature_css_dir = css_dir / "features"
    feature_js_dir = js_dir / "features"
    for directory in (css_dir, js_dir, feature_css_dir, feature_js_dir):
        directory.mkdir(parents=True, exist_ok=True)

    counts = {
        "stylesheets": 0,
        "scripts": 0,
        "feature_stylesheets": 0,
        "feature_scripts": 0,
    }

    def replace_style(match: re.Match[str]) -> str:
        body = match.group("body")
        attrs = match.group("attrs") or ""
        counts["stylesheets"] += 1
        relative_name = CSS_FILES.get(
            counts["stylesheets"],
            f"extras/inline-{counts['stylesheets']:03d}.css",
        )
        css_path = css_dir / relative_name
        css_path.parent.mkdir(parents=True, exist_ok=True)
        base = body.strip()
        extra_link = ""
        if PREMIUM_CSS_MARKER in body:
            index = body.index(PREMIUM_CSS_MARKER)
            feature = body[index:].strip()
            base = body[:index].strip()
            feature_name = "premium-flight-deck.css"
            (feature_css_dir / feature_name).write_text(feature + "\n", encoding="utf-8")
            counts["feature_stylesheets"] += 1
            extra_link = f'\n<link rel="stylesheet" href="caelvyr/styles/features/{feature_name}">'
        css_path.write_text(base + ("\n" if base else ""), encoding="utf-8")
        link = f'<link rel="stylesheet" href="caelvyr/styles/{relative_name}"{safe_link_attrs(attrs)}>'
        return link + extra_link

    html = STYLE_RE.sub(replace_style, html)

    def replace_script(match: re.Match[str]) -> str:
        attrs = match.group("attrs") or ""
        body = match.group("body")
        if not is_executable_script(attrs) or not body.strip():
            return match.group(0)

        counts["scripts"] += 1
        relative_name = JS_FILES.get(
            counts["scripts"],
            f"extras/inline-{counts['scripts']:03d}.js",
        )
        js_path = js_dir / relative_name
        js_path.parent.mkdir(parents=True, exist_ok=True)
        feature_script = ""
        if PREMIUM_JS_MARKER in body:
            index = body.index(PREMIUM_JS_MARKER)
            feature = body[index:].strip()
            body = body[:index]
            feature_name = "premium-flight-systems.js"
            (feature_js_dir / feature_name).write_text(feature + "\n", encoding="utf-8")
            counts["feature_scripts"] += 1
            feature_script = f'\n<script src="caelvyr/scripts/features/{feature_name}"></script>'

        js_path.write_text(body.strip() + "\n", encoding="utf-8")
        tag = f'<script src="caelvyr/scripts/{relative_name}"{safe_script_attrs(attrs)}></script>'
        return tag + feature_script

    html = SCRIPT_RE.sub(replace_script, html)
    if counts["scripts"] == 0:
        print("No inline executable scripts found; existing external script files were retained.")
        for tag in re.findall(r"<script\\b[^>]*>", input_html.read_text(encoding="utf-8"), re.IGNORECASE):
            print("  retained script tag:", tag[:240])

    (output_dir / "index.html").write_text(html, encoding="utf-8")
    manifest = [
        "# Caelvyr multi-file renderer source",
        "",
        "This renderer is generated from the patched Android simulator assets.",
        "",
        "## Extracted source",
        f"- Inline stylesheets: {counts['stylesheets']}",
        f"- Inline scripts: {counts['scripts']}",
        f"- Dedicated feature stylesheets: {counts['feature_stylesheets']}",
        f"- Dedicated feature scripts: {counts['feature_scripts']}",
        "",
        "The existing simulator uses classic scripts to preserve its global symbols and initialization order. Inline CSS and JavaScript are now external files; the V1.1.0 premium scenery and flight-deck additions are kept as separate feature files.",
        "",
        "## Source layout",
        "- index.html: renderer document and ordered file references.",
        "- caelvyr/styles/base-hud.css: original HUD and base simulator styling.",
        "- caelvyr/styles/livery-and-controls.css: livery picker and control-specific styling.",
        "- caelvyr/styles/caelvyr-theme.css: Caelvyr shell and menu theme styling.",
        "- caelvyr/styles/features/premium-flight-deck.css: V1.1.0 premium flight-deck theme.",
        "- caelvyr/scripts/vendor/three-r128.js: embedded Three.js r128 engine library.",
        "- caelvyr/scripts/vendor/gltf-loader-r128.js: glTF model loader.",
        "- caelvyr/scripts/engine/simulator-runtime.js: existing simulator runtime and flight systems.",
        "- caelvyr/scripts/features/premium-flight-systems.js: V1.1.0 hangar, terrain and Ultra shader additions.",
        "- Other files and directories: original simulator assets, copied with their relative paths.",
    ]
    (output_dir / "SPLIT-MANIFEST.md").write_text("\n".join(manifest) + "\n", encoding="utf-8")
    return counts


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--assets", type=Path)
    args = parser.parse_args()
    counts = split_html(args.input, args.output, args.assets or args.input.parent)
    print("Caelvyr multi-file renderer created:")
    for key, value in counts.items():
        print(f"  {key}: {value}")
    print(f"  output: {args.output}")


if __name__ == "__main__":
    main()
