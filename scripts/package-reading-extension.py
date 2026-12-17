"""Build a reproducible, versioned unpacked extension ZIP without replacing earlier releases."""
import io
import json
import re
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

APPS = Path(__file__).resolve().parents[1] / "apps"
SRC = APPS / "browser-reading-extension"
DOWNLOADS = APPS / "docs/public/downloads"


def main():
    manifest = json.loads((SRC / "manifest.json").read_text(encoding="utf-8"))
    version = manifest["version"]
    if not re.fullmatch(r"\d+\.\d+\.\d+", version):
        raise ValueError("Expected a three-part Chrome version")
    files = {
        "manifest.json", "README.md", "options.js", "options.css",
        "connection.js", "content.js", manifest["options_page"],
        manifest["action"]["default_popup"], "popup.js", "popup.css",
        "practice.js", "practice-sites.js",
        manifest["background"]["service_worker"],
        *manifest["icons"].values(), *manifest["action"]["default_icon"].values(),
    }
    archive = io.BytesIO()
    with ZipFile(archive, "w") as output:
        for name in sorted(files):
            path = (SRC / name).resolve()
            if not path.is_relative_to(SRC) or name != path.relative_to(SRC).as_posix():
                raise ValueError("Unexpected file path in extension manifest")
            info = ZipInfo(name)
            info.external_attr = 0o100644 << 16
            info.create_system = 3
            output.writestr(info, path.read_bytes(), compress_type=ZIP_DEFLATED)

    dest = DOWNLOADS / f"english-world-reading-extension-{version}.zip"
    if dest.exists():
        with ZipFile(dest) as existing:
            if sorted(existing.namelist()) != sorted(files) or any(
                existing.read(name) != (SRC / name).read_bytes() for name in files
            ):
                raise SystemExit(f"{dest.name} already exists and differs. Bump the version first.")
    else:
        DOWNLOADS.mkdir(parents=True, exist_ok=True)
        with dest.open("xb") as target:
            target.write(archive.getvalue())
    print(dest)


if __name__ == "__main__":
    main()
