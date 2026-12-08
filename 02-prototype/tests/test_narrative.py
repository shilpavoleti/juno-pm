from io import BytesIO
from docx import Document
from narrative import prepare_evidence, validate_edited_narrative, word_count
from export_doc import create_docx

def test_evidence_source_ids():
    input_rows=[{"source":"metrics.xlsx | row 2","type":"input","metric":"Onboarding",
        "direction":"higher","actual_text":"92%","wow_text":"+300 bps",
        "t4w_text":"+500 bps","goal_text":"95%","goal_variance_text":"-300 bps",
        "status":"misses goal"}]
    notes=[{"text":"Validation launched December 1.","source":"updates.docx | paragraph 2"}]
    result=prepare_evidence(input_rows,notes,"",[])
    assert result["sources"]["S1"].startswith("metrics.xlsx")
    assert result["sources"]["S2"].startswith("updates.docx")
    assert not validate_edited_narrative("Onboarding reached 92% [S1].",result["sources"])
    assert validate_edited_narrative("Unsupported value [S9].",result["sources"])

def test_word_limit_and_missing_citation():
    assert word_count("one two three")==3
    assert validate_edited_narrative("No citation here.",{"S1":"file"})
    assert any("300" in issue for issue in
        validate_edited_narrative("word "*301+"[S1]",{"S1":"file"}))

def test_word_export_includes_highlighted_review_items():
    content=create_docx("Test","2026-12-06","Onboarding reached 92% [S1].",
        ["Owner missing"],{"S1":"metrics.xlsx | row 2"})
    doc=Document(BytesIO(content))
    whole=" ".join(p.text for p in doc.paragraphs)
    assert "Pending Human PM Review" in whole
    assert "Owner missing" in whole
    assert "metrics.xlsx" in whole
