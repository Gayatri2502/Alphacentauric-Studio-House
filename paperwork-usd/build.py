"""Build the USD paperwork pack.

    python3 paperwork-usd/build.py            # writes paperwork-usd/dist/

Two editions from the same content:
  dist/alphacentauric/  branded for Alphacentauric Studio's own client work
  dist/product/         unbranded, sold on Gumroad as the "International Client
                        Paperwork Pack (USD)", plus the guide and a zip
"""

from __future__ import annotations

import shutil
import sys
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from documents import ALL  # noqa: E402
from pdfkit import Brand, build  # noqa: E402

EDITIONS = {
    "alphacentauric": Brand(name="Alphacentauric Studio", provider_label="Alphacentauric Studio"),
    "product": Brand(name="", provider_label="", white_label=True),
}


def main() -> None:
    dist = HERE / "dist"
    if dist.exists():
        shutil.rmtree(dist)
    for edition, brand in EDITIONS.items():
        out = dist / edition
        out.mkdir(parents=True)
        for make in ALL:
            doc = make(brand)
            pages = build(doc, brand, str(out / doc.filename))
            print(f"{edition:15} {doc.filename:34} {pages} page(s)")
    product = dist / "product"
    shutil.copy(HERE / "GUIDE.md", product / "00_How_to_use_this_pack.md")
    archive = dist / "International-Client-Paperwork-Pack-USD.zip"
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as bundle:
        for path in sorted(product.iterdir()):
            bundle.write(path, path.name)
    print(f"wrote {archive.relative_to(HERE.parent)}")


if __name__ == "__main__":
    main()
