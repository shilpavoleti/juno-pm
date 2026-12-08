"""Deterministic file parsing and variance calculations for Juno PM."""
from __future__ import annotations
from datetime import date, datetime, timedelta
from io import BytesIO
import math
from typing import Any
import pandas as pd
from docx import Document

REQUIRED = {"metric", "type", "unit", "direction", "goal"}

def clean(value: Any) -> str:
    return "" if value is None or pd.isna(value) else str(value).strip()

def as_date(value: Any) -> date | None:
    if isinstance(value, datetime): return value.date()
    if isinstance(value, date): return value
    if value is None or not clean(value): return None
    try:
        d = pd.to_datetime(value, errors="coerce")
        return None if pd.isna(d) else d.date()
    except (ValueError, TypeError, OverflowError): return None

def is_rate(unit: str) -> bool:
    return unit.lower().strip() in {"%", "percent", "percentage", "rate", "ratio", "fraction"}

def number(value: Any, rate: bool = False) -> float | None:
    if value is None or clean(value).lower() in {"", "nan", "none", "n/a", "na", "null", "-"}: return None
    s = clean(value).replace(",", "").replace("$", "")
    pct = s.endswith("%")
    try: v = float(s.removesuffix("%"))
    except ValueError: return None
    if not math.isfinite(v): return None
    return v / 100 if rate and (pct or 1 < abs(v) <= 100) else v

def fmt(value: float | None, unit: str) -> str:
    if value is None: return "unavailable"
    if is_rate(unit): return f"{value * 100:.1f}%".replace(".0%", "%")
    if unit.lower() in {"usd", "dollars", "$"}: return "$" + (f"{value:,.0f}" if value.is_integer() else f"{value:,.2f}")
    v = f"{value:,.1f}" if not value.is_integer() else f"{value:,.0f}"
    return v + (f" {unit}" if unit and unit.lower() not in {"count", "number"} else "")

def delta(current: float | None, previous: float | None, unit: str) -> str:
    if current is None or previous is None: return "unavailable"
    if is_rate(unit): return f"{(current - previous) * 10000:+.0f} bps"
    diff = current - previous
    rel = "" if previous == 0 else f" ({diff / abs(previous) * 100:+.1f}%)"
    if unit.lower() in {"usd", "dollars", "$"}: return ("+" if diff >= 0 else "-") + "$" + f"{abs(diff):,.0f}" + rel
    return f"{diff:+,.1f}{rel}".replace(".0", "")

def read_table(df: pd.DataFrame, filename: str, sheet: str) -> tuple[list[dict], list[str]]:
    if df.empty: return [], []
    cols = {str(c).strip().lower(): c for c in df.columns}
    if not REQUIRED.issubset(cols): return [], []
    weeks = {c: as_date(c) for c in df.columns if str(c).strip().lower() not in REQUIRED}
    weeks = {c: d for c, d in weeks.items() if d is not None}
    if not weeks: return [], [f"{filename} / {sheet}: no dated week columns."]
    rows, issues = [], []
    for index, row in df.iterrows():
        metric = clean(row[cols["metric"]])
        if not metric: continue
        typ, unit = clean(row[cols["type"]]).lower(), clean(row[cols["unit"]])
        direction = clean(row[cols["direction"]]).lower()
        source = f"{filename} | {sheet} | row {int(index) + 2}"
        if typ not in {"input", "output"} or direction not in {"higher", "lower"}:
            issues.append(f"{source}: type or direction invalid."); continue
        values = {d: number(row[c], is_rate(unit)) for c, d in weeks.items()}
        goal = number(row[cols["goal"]], is_rate(unit))
        if is_rate(unit) and any(v is not None and not 0 <= v <= 1 for v in list(values.values()) + [goal]):
            issues.append(f"{source}: invalid rate value."); continue
        rows.append({"metric": metric, "type": typ, "unit": unit, "direction": direction,
                     "goal": goal, "values": values, "source": source})
    return rows, issues

def parse_files(files: list[tuple[str, bytes]]) -> tuple[list[dict], list[dict], list[str]]:
    metrics, notes, issues = [], [], []
    if len(files) > 10: return [], [], ["Upload no more than 10 files."]
    for filename, data in files:
        if len(data) > 5 * 1024 * 1024:
            issues.append(f"{filename}: exceeds 5 MB; skipped."); continue
        ext = filename.lower().rsplit(".", 1)[-1]
        try:
            if ext == "xlsx":
                found = False
                for sheet, df in pd.read_excel(BytesIO(data), sheet_name=None, dtype=object).items():
                    rows, errors = read_table(df, filename, str(sheet))
                    found = found or bool(rows)
                    metrics.extend(rows); issues.extend(errors)
                if not found: issues.append(f"{filename}: no metric table matching the template.")
            elif ext == "csv":
                try: df = pd.read_csv(BytesIO(data), dtype=object, encoding="utf-8-sig")
                except UnicodeDecodeError: df = pd.read_csv(BytesIO(data), dtype=object, encoding="cp1252")
                rows, errors = read_table(df, filename, "CSV")
                metrics.extend(rows); issues.extend(errors)
                if not rows: issues.append(f"{filename}: no metric table matching the template.")
            elif ext == "docx":
                doc = Document(BytesIO(data))
                section = "Document"
                for i, p in enumerate(doc.paragraphs, 1):
                    val = p.text.strip()
                    if not val: continue
                    if p.style.name.lower().startswith("heading"):
                        section = val; continue
                    notes.append({"text": val, "source": f"{filename} | {section} | paragraph {i}"})
                for ti, table in enumerate(doc.tables, 1):
                    for ri, row in enumerate(table.rows, 1):
                        val = " | ".join(c.text.strip() for c in row.cells if c.text.strip())
                        if val: notes.append({"text": val, "source": f"{filename} | table {ti} row {ri}"})
            else: issues.append(f"{filename}: unsupported format; use xlsx, csv or docx.")
        except Exception as exc:
            issues.append(f"{filename}: parse failed: {type(exc).__name__}: {str(exc)[:120]}")
    return metrics, notes, issues

def analyze(metrics: list[dict], week_end: date) -> tuple[list[dict], list[str]]:
    seen, out, issues = {}, [], []
    for row in metrics:
        key = (row["type"], row["metric"].strip().lower())
        if key in seen:
            issues.append(f"Need to Confirm: duplicate/conflicting metric {row['metric']}; source authority unknown.")
            seen[key] = None
        else: seen[key] = row
    for row in metrics:
        key = (row["type"], row["metric"].strip().lower())
        if seen.get(key) is not row: continue
        values = row["values"]
        current, prev = values.get(week_end), values.get(week_end - timedelta(days=7))
        history = [values.get(week_end - timedelta(days=7*i)) for i in range(1,5)]
        average = sum(history)/4 if all(v is not None for v in history) else None
        goal = row["goal"]
        if current is None: issues.append(f"Need to Confirm: current-week value missing for {row['metric']} ({row['source']}).")
        if prev is None: issues.append(f"Need to Confirm: prior-week value missing for {row['metric']} ({row['source']}).")
        if average is None: issues.append(f"Need to Confirm: four completed weeks missing for {row['metric']} T4W ({row['source']}).")
        if goal is None: issues.append(f"Need to Confirm: goal missing for {row['metric']} ({row['source']}).")
        status = "missing" if current is None or goal is None else (
            "meets goal" if (current >= goal if row["direction"] == "higher" else current <= goal) else "misses goal")
        out.append({**{k:v for k,v in row.items() if k != "values"}, "current":current, "previous":prev, "t4w":average,
                    "actual_text":fmt(current,row["unit"]), "goal_text":fmt(goal,row["unit"]),
                    "wow_text":delta(current,prev,row["unit"]), "t4w_text":delta(current,average,row["unit"]),
                    "goal_variance_text":delta(current,goal,row["unit"]), "status":status})
    return out, issues
