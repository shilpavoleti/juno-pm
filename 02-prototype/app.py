"""Streamlit course prototype for Juno PM weekly narrative generation."""
from datetime import date, timedelta
import html
import os
import pandas as pd
import streamlit as st
from metrics import analyze, parse_files
from narrative import LABEL, generate_narrative, prepare_evidence, validate_edited_narrative, word_count
from export_doc import create_docx
from sample_data import get_sample_files

st.set_page_config(page_title="Juno PM | Weekly Reviews", page_icon="📋", layout="wide")
st.markdown("""<style>
.stApp {background:#fff;color:#14243b}
h1,h2,h3 {color:#122e57!important}
div.stButton>button[kind="primary"] {background:#173c70;color:white;border-color:#173c70}
.juno-banner {background:#edf3fa;padding:14px 18px;border-left:5px solid #173c70;border-radius:8px;margin-bottom:14px}
.juno-warning {background:#fff5cb;border-left:4px solid #d5a000;padding:9px 14px;border-radius:6px;margin:6px 0}
</style>""",unsafe_allow_html=True)

st.title("Juno PM")
st.caption("Weekly Review Narrative Generator · AI Product Management course prototype")
st.markdown('<div class="juno-banner">Upload weekly metrics and program updates. Juno calculates variances, drafts a source-backed leadership narrative, and flags items for human review.</div>',unsafe_allow_html=True)

left,right=st.columns([2,1])
with left: program=st.text_input("Program name",value="Supplier Operations Modernization",max_chars=120)
with right:
    today=date.today()
    default_end=today-timedelta(days=(today.weekday()+1)%7)
    week_end=st.date_input("Reporting week ending",value=default_end)

st.subheader("1 · Data sources")
uploads=st.file_uploader("Upload Excel, CSV and Word files",type=["xlsx","csv","docx"],
    accept_multiple_files=True,help="Up to 10 files (5 MB each). Use the included Excel schema.")
extra=st.text_area("Additional program updates (optional)",height=90,
    placeholder="Paste confirmed updates, action items, owners and dates. They will be cited as user-pasted updates.")

sample_left,sample_right=st.columns([1,3])
with sample_left:
    if st.button("Load fictional sample files"): st.session_state.use_sample=True
with sample_right:
    if st.button("Clear sample mode"): st.session_state.use_sample=False

sample_files=get_sample_files()
with st.expander("Download sample files and see the required metrics format"):
    for name,body in sample_files:
        mime=("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            if name.endswith(".xlsx") else
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document")
        st.download_button(f"Download {name}",data=body,file_name=name,mime=mime)
    st.caption("Metric columns: Type, Metric, Unit, Direction, Goal, and dated weekly columns (YYYY-MM-DD). Rates use fractions or percent values.")

files=[(f.name,f.getvalue()) for f in uploads] if uploads else []
if not files and st.session_state.get("use_sample",False):
    files=sample_files
    st.info("Using fictional sample files. For the sample, choose the reporting week ending December 6, 2026.")
metric_rows, notes, parse_issues=parse_files(files)
rows, metric_issues=analyze(metric_rows,week_end) if metric_rows else ([],[])
issues=parse_issues+metric_issues
for note in notes:
    if any(p in note["text"].lower() for p in ("not confirmed","unknown","not finalized")):
        issues.append(f"Need to Confirm: unresolved information in {note['source']}. Review the original text.")
if files and not metric_rows:
    issues.append("Need to Confirm: no compatible metric table was detected. Download the sample to see the schema.")
if len(notes)>40:
    issues.append("Need to Confirm: some qualitative excerpts may exceed the AI context limit.")

if files:
    st.caption("Loaded files: "+", ".join(html.escape(n) for n,_ in files))
if rows:
    with st.expander("Preview verified metric calculations",expanded=True):
        data=[{"Type":r["type"].title(),"Metric":r["metric"],"Actual":r["actual_text"],
            "WoW":r["wow_text"],"vs T4W":r["t4w_text"],"Goal":r["goal_text"],
            "vs Goal":r["goal_variance_text"],"Status":r["status"],"Source":r["source"]} for r in rows]
        st.dataframe(pd.DataFrame(data),use_container_width=True,hide_index=True)
if notes:
    with st.expander(f"Preview qualitative evidence ({len(notes)} excerpts)"):
        for item in notes[:30]:
            st.markdown("**"+html.escape(item["source"])+"**: "+html.escape(item["text"][:500]))

st.subheader("2 · Review data quality")
if issues:
    for item in issues:
        msg=item.replace("Need to Confirm:","").strip()
        st.markdown('<div class="juno-warning"><strong>Need to Confirm:</strong> '+html.escape(msg)+'</div>',unsafe_allow_html=True)
else: st.success("No issues detected by deterministic checks.")

api_key=os.getenv("OPENAI_API_KEY")
try:
    if not api_key: api_key=st.secrets.get("OPENAI_API_KEY")
except (FileNotFoundError, KeyError, AttributeError):
    pass
if not api_key:
    st.info("Add OPENAI_API_KEY to Streamlit secrets or your local environment to generate a real AI narrative. The sample data preview works without a key.")

st.subheader("3 · Generate leadership narrative")
evidence=prepare_evidence(rows,notes,extra,issues)
signature=(program,week_end.isoformat(),tuple((name,len(data)) for name,data in files),extra)
if st.button("Generate weekly narrative",type="primary",disabled=not bool(rows or notes or extra.strip()) or not program.strip()):
    with st.spinner("Generating a grounded narrative with OpenAI..."):
        try:
            draft,flags=generate_narrative(evidence,program.strip(),week_end.isoformat(),api_key=api_key)
            st.session_state.narrative_editor=draft
            st.session_state.ai_flags=flags
            st.session_state.generation_signature=signature
        except Exception as exc:
            st.error(f"Generation failed: {exc}")

if "narrative_editor" in st.session_state:
    if st.session_state.get("generation_signature")!=signature:
        st.warning("Inputs changed since the last generation. Regenerate before exporting.")
    st.caption(LABEL)
    draft=st.text_area("Edit generated narrative",key="narrative_editor",height=260)
    st.caption(f"{word_count(draft)} / 300 words")
    validation=validate_edited_narrative(draft,evidence["sources"])
    for item in validation:
        st.warning("Need to Confirm: "+item)
    flags=issues+st.session_state.get("ai_flags",[])
    if flags:
        with st.expander(f"Need to Confirm ({len(flags)})",expanded=True):
            for item in flags:
                st.markdown('<div class="juno-warning">'+html.escape(item)+'</div>',unsafe_allow_html=True)
    with st.expander("Source citation legend"):
        for key,source in evidence["sources"].items():
            st.markdown("**["+key+"]** "+html.escape(source))
    can_export=not validation and st.session_state.get("generation_signature")==signature
    doc=create_docx(program,week_end.isoformat(),draft,flags,evidence["sources"]) if can_export else b""
    st.download_button("Download editable Word document",data=doc,
        file_name=f"Week {week_end.isocalendar().week}_Weekly Performance Narrative.docx",
        mime="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        disabled=not can_export)
    st.caption("This is a draft. A PM must verify facts, source attribution and causation before sharing.")
else: st.caption("The editable AI draft, citation legend and export button will appear here.")
