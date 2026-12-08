# Juno PM | Weekly Review Narrative Generator

This is a **course prototype**, not a production service. It reads uploaded Excel/CSV metrics and Word updates, calculates weekly variances in Python, and uses a real OpenAI API call to draft a grounded leadership review. Juno never sends external messages or edits source files. A human PM must review every draft.

## Run locally

Clone the existing repository and run:

```bash
cd juno-pm/02-prototype
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
export OPENAI_API_KEY="your-api-key"  # do not commit
streamlit run app.py
```

On Windows PowerShell, activate `.venv\Scripts\Activate.ps1` and set `$env:OPENAI_API_KEY="..."`.

Choose reporting week ending **December 6, 2026**, then click **Load fictional sample files**. Alternatively, upload your own spreadsheet and updates. The metric sheet schema has columns `Type`, `Metric`, `Unit`, `Direction`, `Goal`, then dated columns like `2026-12-06`. Types are Input and Output; Direction is higher/lower; rate values can be 0.92, 92, or 92%. Use up to 10 files of 5 MB each.

## Tests

```bash
cd 02-prototype
python -m pytest -q tests
```

## Deploy to Streamlit Community Cloud

1. Open Streamlit Community Cloud, choose new app, connect repository `shilpavoleti/juno-pm`.
2. Set main file path to `02-prototype/app.py` and a supported modern Python version.
3. Set `OPENAI_API_KEY = "your-secret-value"` in the **app's Secrets settings**, never in GitHub.
4. Deploy, open the application URL, and add it to `prototype.md`. Streamlit should discover `requirements.txt` next to the entrypoint. If dependency detection fails, review deployment configuration rather than altering unrelated course modules.
5. Use only fictional information in this public course demonstration.

## What works

- Upload in-memory .xlsx, .csv, and .docx files, preserve filenames and source rows/paragraphs.
- Calculate current actual, WoW, strict T4W average (four previous completed weekly periods), and goal variance.
- Express rate changes in basis points. Do not fill missing measurements with zero.
- Flag incomplete time series, missing targets, failed parsing, and conflicting duplicate metrics.
- Feed verified calculations and cited qualitative excerpts into the real OpenAI API, guided by `../01-prompting/skill-file.md`.
- Reject generated responses exceeding 300 words or using unknown citations or missing paragraph citations.
- Edit the draft and export a Word document with yellow-highlighted confirmation items and a source legend.

## Known limitations

- Supports the documented wide-column spreadsheet schema, not arbitrary workbook structures.
- Source citations identify uploaded filenames, sheets, rows, and document sections. The MVP does not create external file URLs.
- Citation validation ensures that references exist; it cannot prove every semantic claim or inferred cause. Human verification is still essential.
- Word exports contain yellow-highlighted text, not native Word review comment objects.
- No authentication, persistence, enterprise connectors, RAG, or autonomous agents.
- Public hosting, real API calls and model usage require separate configuration and may incur costs.
- The sample files are generated in memory using `sample_data.py`; sample data is entirely fictional.

See `prototype.md` for the course debrief. Merging this pull request does **not** deploy the app automatically.
