"""Editable Word export with human review flags."""
from io import BytesIO
from docx import Document
from docx.enum.text import WD_COLOR_INDEX

LABEL = "Draft | Pending Human PM Review"

def create_docx(program: str, week_end: str, narrative: str, confirmations: list[str], sources: dict[str,str]) -> bytes:
    doc=Document()
    doc.add_heading("Weekly Performance Narrative",0)
    doc.add_paragraph(f"Program: {program} | Week ending: {week_end}")
    doc.add_paragraph(LABEL)
    for paragraph in narrative.split("\n\n"):
        if paragraph.strip(): doc.add_paragraph(paragraph.strip())
    if confirmations:
        doc.add_heading("Need to Confirm",2)
        for item in confirmations:
            p=doc.add_paragraph(style="List Bullet")
            run=p.add_run("Need to Confirm: "+item.removeprefix("Need to Confirm:").strip())
            run.font.highlight_color=WD_COLOR_INDEX.YELLOW
    doc.add_heading("Source references",2)
    for key,location in sources.items():doc.add_paragraph(f"[{key}] {location}")
    stream=BytesIO();doc.save(stream);return stream.getvalue()
