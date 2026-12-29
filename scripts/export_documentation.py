"""Export the reviewed Markdown and actual source appendices to a template-styled DOCX.

Requires python-docx (documentation tooling only; not an application dependency).
The original template is read-only. Usage: python scripts/export_documentation.py [template.docx]
"""
from pathlib import Path
import json
import re
import sys

from docx import Document
from docx.shared import Inches, Pt

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_TEMPLATE = Path.home() / "Downloads/software-documentation-and-user-manual-template.docx"
template = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_TEMPLATE
doc = Document(str(template)) if template.is_file() else Document()
for child in list(doc._element.body):
    if not child.tag.endswith("}sectPr"):
        doc._element.body.remove(child)
doc.core_properties.title = "ProcureFlow Enterprise — Software Documentation and End-User Manual"
doc.core_properties.subject = "CS490 architecture, verification, operating guide and release gates"
doc.core_properties.author = "ProcureFlow project team"


def text(value):
    return value.replace("**", "").replace("`", "")


def render_markdown(content):
    lines = content.splitlines()
    index = 0
    code = False
    while index < len(lines):
        line = lines[index]
        if line.startswith("```"):
            code = not code
        elif code:
            paragraph = doc.add_paragraph()
            paragraph.paragraph_format.space_after = Pt(0)
            run = paragraph.add_run(line)
            run.font.name = "Consolas"
            run.font.size = Pt(8)
        elif line.startswith("|"):
            rows = []
            while index < len(lines) and lines[index].startswith("|"):
                cells = [text(cell.strip()) for cell in lines[index].strip().strip("|").split("|")]
                if not all(re.fullmatch(r"[:\- ]+", cell) for cell in cells):
                    rows.append(cells)
                index += 1
            if rows:
                columns = max(len(row) for row in rows)
                table = doc.add_table(rows=1, cols=columns)
                table.style = "Table Grid"
                for number, row in enumerate(rows):
                    cells = table.rows[0].cells if number == 0 else table.add_row().cells
                    for position, cell in enumerate(row):
                        cells[position].text = cell
                        if number == 0:
                            for run in cells[position].paragraphs[0].runs:
                                run.bold = True
                doc.add_paragraph()
            continue
        elif line.startswith("#"):
            depth = len(line) - len(line.lstrip("#"))
            doc.add_heading(text(line[depth:].strip()), level=min(depth, 4))
        elif line.strip():
            if line.startswith("- "):
                doc.add_paragraph(text(line[2:]), style="List Bullet")
            else:
                doc.add_paragraph(text(line))
        index += 1


render_markdown((ROOT / "docs/SOFTWARE-DOCUMENTATION-AND-USER-MANUAL.md").read_text(encoding="utf-8"))
for title, filename in [
    ("Complete Prisma schema", "prisma/schema.prisma"),
    ("Environment example — no real secrets", ".env.example"),
    ("Credential token implementation", "src/lib/session-token.ts"),
    ("Prisma singleton implementation", "src/lib/prisma.ts"),
    ("Acceptance specifications", "docs/acceptance.feature"),
    ("Release checklist", "docs/RELEASE-CHECKLIST.md"),
    ("Vercel and Neon deployment runbook", "docs/DEPLOY-VERCEL.md"),
    ("Current verification summary", "docs/verification/SUMMARY.md"),
]:
    doc.add_page_break()
    doc.add_heading(title, level=1)
    content = (ROOT / filename).read_text(encoding="utf-8")
    render_markdown(content if filename.endswith(".md") else f"```\n{content}\n```")

doc.add_page_break()
doc.add_heading("Resolved direct package catalog", level=1)
manifest = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
lock = json.loads((ROOT / "package-lock.json").read_text(encoding="utf-8"))
table = doc.add_table(rows=1, cols=3)
table.style = "Table Grid"
for cell, label in zip(table.rows[0].cells, ["Package", "Resolved version", "Scope"]):
    cell.text = label
for scope in ("dependencies", "devDependencies"):
    for name in sorted(manifest.get(scope, {})):
        cells = table.add_row().cells
        cells[0].text = name
        cells[1].text = lock.get("packages", {}).get(f"node_modules/{name}", {}).get("version", "Not resolved")
        cells[2].text = scope

evidence = ROOT / "docs/verification/http-smoke.json"
if evidence.is_file():
    report = json.loads(evidence.read_text(encoding="utf-8"))
    doc.add_heading("Recorded HTTP verification", level=1)
    doc.add_paragraph(f"Timestamp: {report['timestamp']}. Checks: {len(report['checks'])}. Passed: {sum(item['pass'] for item in report['checks'])}.")
screenshots = ROOT / "docs/verification/screenshots"
if screenshots.is_dir():
    for screenshot in sorted(screenshots.glob("*.png")):
        doc.add_page_break()
        doc.add_heading(f"Interface capture: {screenshot.stem.replace('-', ' ')}", level=1)
        doc.add_paragraph("Actual Chromium capture using isolated fixture data; not a live production screenshot. The original PNG is retained in docs/verification/screenshots.")
        picture = doc.add_picture(str(screenshot), width=Inches(6))
        if picture.height > Inches(7.5):
            ratio = Inches(7.5) / picture.height
            picture.width = int(picture.width * ratio)
            picture.height = int(picture.height * ratio)
output = ROOT / "docs/ProcureFlow-Software-Documentation-and-User-Manual.docx"
doc.save(str(output))
print(f"Saved {output} ({output.stat().st_size:,} bytes)")
