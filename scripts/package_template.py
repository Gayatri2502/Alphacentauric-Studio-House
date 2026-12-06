"""Package the Freelance. tracker as a sellable source-code template.

    python3 scripts/package_template.py   # writes dist-template/freelance-tracker-template-<sha>.zip

What it does:
  * copies only git-tracked files of the tracker (no mimi-social, agent skills,
    paperwork generator, sales catalog or local state);
  * removes owner-specific data: Firebase project ids and web config, the
    owner's account id and any Gmail address, replacing them with placeholders
    or environment variables;
  * adds TEMPLATE_SETUP.md and LICENSE.md for buyers;
  * refuses to write the zip if anything owner-specific is still present.

The live app is not changed: substitutions happen only inside the zip.
"""

from __future__ import annotations

import re
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "dist-template"

EXCLUDE_PREFIXES = (
    "mimi-social/", "agents/", ".agents/", "paperwork-usd/", "scripts/package_template.py", "template-kit/",
    "skills-lock.json", ".firebaserc", "public/templates/Alphacentauric_Catalog",
)

FIREBASE_WEB_CONFIG = """const app = initializeApp({
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
});"""

SUBSTITUTIONS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"const app = initializeApp\(\{.*?\}\);", re.S), FIREBASE_WEB_CONFIG),
    (re.compile(r"const ALPHA_UID='[^']*';"), "const ALPHA_UID=process.env.ALPHA_UID||'REPLACE_WITH_OWNER_UID';"),
    (re.compile(r"const EXPECTED_EMAIL='[^']*';"), "const EXPECTED_EMAIL=process.env.ALPHA_EMAIL||'you@example.com';"),
    (re.compile(r"request\.auth\.uid == '[A-Za-z0-9]{20,}'"), "request.auth.uid == 'REPLACE_WITH_OWNER_UID'"),
    (re.compile(r"[A-Za-z0-9._%+-]+@gmail\.com"), "you@example.com"),
    (re.compile(r"alphacentauric-tracker-2026"), "your-firebase-project-id"),
    (re.compile(r"1:\d+:web:[0-9a-f]+"), "your-firebase-app-id"),
]

# Anything matching these after substitution blocks the build.
TRIPWIRES = [
    re.compile(r"@gmail\.com"),
    re.compile(r"alphacentauric-tracker"),
    re.compile(r"AIza[0-9A-Za-z_-]{20,}"),
    re.compile(r"ALPHA_UID='[A-Za-z0-9]{20,}'"),
    re.compile(r"uid == '[A-Za-z0-9]{20,}'"),
    re.compile(r"Gayatri|Samal", re.I),
]

TEXT_SUFFIXES = {".js", ".jsx", ".ts", ".tsx", ".cjs", ".mjs", ".json", ".md", ".html", ".css", ".rules", ".example", ""}


def tracked_files() -> list[str]:
    out = subprocess.run(["git", "ls-files"], cwd=ROOT, check=True, capture_output=True, text=True).stdout
    return [path for path in out.splitlines() if not path.startswith(EXCLUDE_PREFIXES)]


def main() -> int:
    sha = subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=ROOT, check=True,
                         capture_output=True, text=True).stdout.strip()
    OUT.mkdir(exist_ok=True)
    target = OUT / f"freelance-tracker-template-{sha}.zip"
    problems: list[str] = []
    entries: list[tuple[str, bytes]] = []

    for rel in tracked_files():
        data = (ROOT / rel).read_bytes()
        if Path(rel).suffix in TEXT_SUFFIXES or rel.endswith((".env.example", ".gitignore", ".vercelignore")):
            text = data.decode("utf-8")
            for pattern, replacement in SUBSTITUTIONS:
                text = pattern.sub(replacement, text)
            for wire in TRIPWIRES:
                if wire.search(text):
                    problems.append(f"{rel}: still matches {wire.pattern}")
            data = text.encode("utf-8")
        entries.append((rel, data))

    kit = ROOT / "template-kit"
    entries.append(("TEMPLATE_SETUP.md", (kit / "TEMPLATE_SETUP.md").read_bytes()))
    entries.append(("LICENSE.md", (kit / "LICENSE.md").read_bytes()))
    env_example = (kit / "env.example").read_bytes()
    entries = [(rel, env_example if rel == ".env.example" else data) for rel, data in entries]

    if problems:
        print("Refusing to package, owner data left:", *problems, sep="\n  ")
        return 1
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as bundle:
        for rel, data in entries:
            bundle.writestr(f"freelance-tracker/{rel}", data)
    print(f"wrote {target.relative_to(ROOT)} ({len(entries)} files)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
