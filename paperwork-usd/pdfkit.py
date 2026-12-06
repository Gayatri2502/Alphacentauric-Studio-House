"""Tiny layout helper for fillable A4/Letter business forms (reportlab + AcroForm).

Each document is a list of "blocks" rendered top to bottom with automatic page
breaks. Every input is a real PDF form field, so the files can be filled in
Adobe Acrobat Reader, Preview, Chrome or any AcroForm-capable editor, and by
code (pdf-lib, pypdf) using the field names.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Callable

from reportlab.lib import colors
from reportlab.lib.pagesizes import LETTER
from reportlab.lib.utils import simpleSplit
from reportlab.pdfgen import canvas

PAGE_W, PAGE_H = LETTER  # US Letter suits US clients; prints fine on A4 with "fit".
MARGIN = 42
CONTENT_W = PAGE_W - 2 * MARGIN
TOP = PAGE_H - 92
BOTTOM = 54

INK = colors.HexColor("#17171C")
MUTED = colors.HexColor("#5F5F6B")
ACCENT = colors.HexColor("#5B4BDB")
LINE = colors.HexColor("#D9D9E3")
FIELD_BG = colors.HexColor("#F4F3FF")


@dataclass
class Brand:
    name: str  # shown in the header band, e.g. "ALPHACENTAURIC STUDIO" or "" for white-label
    provider_label: str  # how the provider is named in headings, e.g. "Alphacentauric Studio"
    white_label: bool = False


@dataclass
class Doc:
    filename: str
    title: str
    subtitle: str
    number_label: str
    blocks: list[Callable[["Writer"], None]] = field(default_factory=list)


class Writer:
    def __init__(self, path: str | None, doc: Doc, brand: Brand, total_pages: int = 0):
        self.doc = doc
        self.brand = brand
        self.total = total_pages
        self.page = 0
        self.c = canvas.Canvas(path or "/dev/null", pagesize=LETTER)
        self.c.setTitle(f"{doc.title} (USD)")
        self.c.setAuthor(brand.provider_label or "Your business")
        self.c.setSubject(doc.subtitle)
        self.names: set[str] = set()
        self.y = 0.0
        self.new_page()

    # ── page furniture ────────────────────────────────────────────────
    def new_page(self) -> None:
        if self.page:
            self.footer()
            self.c.showPage()
        self.page += 1
        c = self.c
        c.setFillColor(INK)
        c.rect(0, PAGE_H - 64, PAGE_W, 64, stroke=0, fill=1)
        c.setFillColor(colors.white)
        c.setFont("Helvetica-Bold", 8)
        c.drawString(MARGIN, PAGE_H - 24, " ".join(self.brand.name.upper()) if self.brand.name else "")
        c.setFont("Helvetica-Bold", 18)
        c.drawString(MARGIN, PAGE_H - 46, self.doc.title)
        c.setFont("Helvetica", 8.5)
        c.setFillColor(colors.HexColor("#C9C6F5"))
        c.drawString(MARGIN, PAGE_H - 58, self.doc.subtitle)
        if self.page == 1:
            c.setFillColor(colors.white)
            c.setFont("Helvetica-Bold", 7)
            c.drawRightString(PAGE_W - MARGIN, PAGE_H - 24, self.doc.number_label.upper())
            self.field("docno", PAGE_W - MARGIN - 150, PAGE_H - 54, 150, 20, size=10, light=True)
        self.y = TOP

    def footer(self) -> None:
        c = self.c
        c.setStrokeColor(LINE)
        c.line(MARGIN, 40, PAGE_W - MARGIN, 40)
        c.setFont("Helvetica", 7.5)
        c.setFillColor(MUTED)
        who = self.brand.provider_label or "Template"
        c.drawString(MARGIN, 28, f"{who}  |  {self.doc.title}  |  USD")
        total = self.total or self.page
        c.drawRightString(PAGE_W - MARGIN, 28, f"Page {self.page} of {total}")

    def finish(self) -> int:
        self.footer()
        self.c.save()
        return self.page

    def need(self, height: float) -> None:
        if self.y - height < BOTTOM:
            self.new_page()

    # ── primitives ────────────────────────────────────────────────────
    def field(self, name: str, x: float, y: float, w: float, h: float, *, size: float = 9,
              multiline: bool = False, light: bool = False, tooltip: str | None = None) -> None:
        if name in self.names:
            raise ValueError(f"duplicate field name {name} in {self.doc.filename}")
        self.names.add(name)
        self.c.acroForm.textfield(
            name=name, tooltip=tooltip or name, x=x, y=y, width=w, height=h,
            fontName="Helvetica", fontSize=0 if multiline else size, borderWidth=0.6,
            borderColor=LINE if not light else colors.HexColor("#3A3A46"),
            fillColor=FIELD_BG if not light else colors.HexColor("#2A2A33"),
            textColor=INK if not light else colors.white,
            fieldFlags="multiline" if multiline else "", maxlen=None, forceBorder=True,
        )

    def checkbox(self, name: str, x: float, y: float, tooltip: str) -> None:
        if name in self.names:
            raise ValueError(f"duplicate field name {name}")
        self.names.add(name)
        self.c.acroForm.checkbox(name=name, tooltip=tooltip, x=x, y=y, size=10, buttonStyle="check",
                                 borderColor=MUTED, fillColor=colors.white, forceBorder=True)

    def text(self, value: str, *, size: float = 8.6, bold: bool = False, color=INK, lead: float = 1.32,
             indent: float = 0, width: float | None = None) -> None:
        font = "Helvetica-Bold" if bold else "Helvetica"
        lines = simpleSplit(value, font, size, (width or CONTENT_W) - indent)
        for line in lines:
            self.need(size * lead)
            self.c.setFont(font, size)
            self.c.setFillColor(color)
            self.c.drawString(MARGIN + indent, self.y - size, line)
            self.y -= size * lead

    def gap(self, h: float = 8) -> None:
        self.y -= h


# ── blocks ───────────────────────────────────────────────────────────
def section(title: str):
    def draw(w: Writer) -> None:
        w.need(34)
        w.gap(6)
        w.c.setFillColor(ACCENT)
        w.c.setFont("Helvetica-Bold", 8.5)
        w.c.drawString(MARGIN, w.y - 9, title.upper())
        w.c.setStrokeColor(ACCENT)
        w.c.setLineWidth(0.8)
        w.c.line(MARGIN, w.y - 13, PAGE_W - MARGIN, w.y - 13)
        w.c.setLineWidth(1)
        w.y -= 20
    return draw


def fields(rows: list[list[tuple[str, str] | tuple[str, str, float]]], height: float = 18):
    """Rows of labelled inputs. Each item is (field_name, label[, relative_width])."""
    def draw(w: Writer) -> None:
        for row in rows:
            w.need(height + 14)
            weights = [item[2] if len(item) > 2 else 1.0 for item in row]
            total = sum(weights)
            x = MARGIN
            gutter = 8
            usable = CONTENT_W - gutter * (len(row) - 1)
            for item, weight in zip(row, weights):
                name, label = item[0], item[1]
                width = usable * weight / total
                w.c.setFont("Helvetica", 7)
                w.c.setFillColor(MUTED)
                w.c.drawString(x, w.y - 7, label)
                w.field(name, x, w.y - 10 - height, width, height, tooltip=label)
                x += width + gutter
            w.y -= height + 16
    return draw


def area(name: str, label: str, height: float = 54):
    def draw(w: Writer) -> None:
        w.need(height + 14)
        w.c.setFont("Helvetica", 7)
        w.c.setFillColor(MUTED)
        w.c.drawString(MARGIN, w.y - 7, label)
        w.field(name, MARGIN, w.y - 10 - height, CONTENT_W, height, multiline=True, tooltip=label)
        w.y -= height + 16
    return draw


def table(prefix: str, columns: list[tuple[str, str, float]], rows: int, row_h: float = 17):
    """Line-item table. columns = (suffix, header, relative width). Fields: <suffix><n>."""
    def draw(w: Writer) -> None:
        w.need(row_h * (rows + 1) + 10)
        total = sum(col[2] for col in columns)
        widths = [CONTENT_W * col[2] / total for col in columns]
        x = MARGIN
        w.c.setFillColor(INK)
        w.c.rect(MARGIN, w.y - 15, CONTENT_W, 15, stroke=0, fill=1)
        w.c.setFont("Helvetica-Bold", 7)
        w.c.setFillColor(colors.white)
        for (suffix, header, _), width in zip(columns, widths):
            w.c.drawString(x + 4, w.y - 10.5, header)
            x += width
        w.y -= 17
        for index in range(1, rows + 1):
            x = MARGIN
            for (suffix, _, _), width in zip(columns, widths):
                if suffix == "#":
                    w.c.setFont("Helvetica", 7.5)
                    w.c.setFillColor(MUTED)
                    w.c.drawString(x + 4, w.y - row_h + 5, str(index))
                else:
                    w.field(f"{prefix}{suffix}{index}", x + 1, w.y - row_h, width - 2, row_h - 2, size=8)
                x += width
            w.y -= row_h
        w.gap(6)
    return draw


def totals(items: list[tuple[str, str]], width: float = 230):
    """Right-aligned total lines: (field_name, label)."""
    def draw(w: Writer) -> None:
        w.need(len(items) * 19 + 6)
        for name, label in items:
            bold = name.endswith("total") or name.endswith("due")
            w.c.setFont("Helvetica-Bold" if bold else "Helvetica", 8)
            w.c.setFillColor(INK)
            w.c.drawRightString(PAGE_W - MARGIN - width + 90, w.y - 12, label)
            w.field(name, PAGE_W - MARGIN - width + 100, w.y - 16, width - 100, 16, size=9)
            w.y -= 19
        w.gap(4)
    return draw


def paragraph(value: str, size: float = 8.6, bold: bool = False, color=INK):
    def draw(w: Writer) -> None:
        w.text(value, size=size, bold=bold, color=color)
        w.gap(3)
    return draw


def clauses(items: list[tuple[str, str]], start: int = 1, review: set[int] | None = None):
    """Numbered clauses. Clause numbers in `review` get a [LAWYER REVIEW] marker in the
    internal edition only (the marker is added by the build script, not printed here)."""
    def draw(w: Writer) -> None:
        for offset, (heading, body) in enumerate(items):
            number = start + offset
            w.need(30)
            w.text(f"{number}.  {heading}", size=8.8, bold=True)
            for para in body.split("\n"):
                w.text(para, size=8.2, indent=14)
                w.gap(1.5)
            w.gap(3)
    return draw


def checks(prefix: str, labels: list[str], per_row: int = 4):
    def draw(w: Writer) -> None:
        col = CONTENT_W / per_row
        for start in range(0, len(labels), per_row):
            w.need(16)
            for index, label in enumerate(labels[start:start + per_row]):
                x = MARGIN + index * col
                w.checkbox(f"{prefix}{start + index + 1}", x, w.y - 11, label)
                w.c.setFont("Helvetica", 8)
                w.c.setFillColor(INK)
                w.c.drawString(x + 14, w.y - 9, label)
            w.y -= 16
        w.gap(4)
    return draw


def signatures(parties: list[tuple[str, str]]):
    """Signature blocks: (prefix, heading). Fields <prefix>_name, _desig, _dt (same names as the INR pack)."""
    def draw(w: Writer) -> None:
        w.need(112)
        col_w = (CONTENT_W - 16) / len(parties)
        top = w.y
        for index, (prefix, heading) in enumerate(parties):
            x = MARGIN + index * (col_w + 16)
            y = top
            w.c.setFont("Helvetica-Bold", 7.5)
            w.c.setFillColor(ACCENT)
            w.c.drawString(x, y - 8, heading.upper())
            w.c.setStrokeColor(MUTED)
            w.c.line(x, y - 42, x + col_w, y - 42)
            w.c.setFont("Helvetica", 7)
            w.c.setFillColor(MUTED)
            w.c.drawString(x, y - 51, "Signature (handwritten or e-signature)")
            for row, (suffix, label) in enumerate([("name", "Name"), ("desig", "Title"), ("dt", "Date")]):
                ry = y - 64 - row * 17
                w.c.drawString(x, ry - 9, label)
                w.field(f"{prefix}_{suffix}", x + 34, ry - 13, col_w - 34, 14, size=8)
        w.y = top - 118
    return draw


def build(doc: Doc, brand: Brand, path: str) -> int:
    dry = Writer(None, doc, brand)
    for block in doc.blocks:
        block(dry)
    pages = dry.page
    real = Writer(path, doc, brand, total_pages=pages)
    for block in doc.blocks:
        block(real)
    return real.finish()
