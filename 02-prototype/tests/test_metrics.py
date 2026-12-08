from datetime import date, timedelta
from io import BytesIO
import pandas as pd
from metrics import analyze, parse_files

WEEK = date(2026, 12, 6)

def make_file(current=.92, previous=.89, goal=.95, metric="Supplier onboarding completion rate", unit="%", direction="higher"):
    df=pd.DataFrame({"Type":["Input"],"Metric":[metric],"Unit":[unit],"Direction":[direction],
        "Goal":[goal],"2026-11-08":[.85],"2026-11-15":[.86],"2026-11-22":[.88],
        "2026-11-29":[previous],"2026-12-06":[current]})
    buf=BytesIO();df.to_excel(buf,index=False)
    return "metrics.xlsx",buf.getvalue()

def test_basis_point_variances():
    rows,notes,errors=parse_files([make_file()])
    assert not errors
    output,warnings=analyze(rows,WEEK)
    assert not warnings
    r=output[0]
    assert r["actual_text"]=="92%"
    assert r["wow_text"]=="+300 bps"
    assert r["t4w_text"]=="+500 bps"
    assert r["goal_variance_text"]=="-300 bps"
    assert r["status"]=="misses goal"
    assert r["source"]=="metrics.xlsx | Sheet1 | row 2"

def test_missing_values_not_zero():
    rows,_,_=parse_files([make_file(current=None)])
    output,warnings=analyze(rows,WEEK)
    assert output[0]["current"] is None
    assert output[0]["wow_text"]=="unavailable"
    assert any("current-week" in s for s in warnings)

def test_missing_t4w_not_averaged_from_three_weeks():
    rows,_,_=parse_files([make_file()])
    del rows[0]["values"][WEEK-timedelta(days=21)]
    output,warnings=analyze(rows,WEEK)
    assert output[0]["t4w"] is None
    assert any("T4W" in s for s in warnings)

def test_duplicate_metric_excluded():
    name,payload=make_file()
    rows,_,_=parse_files([(name,payload),("second.xlsx",payload)])
    output,warnings=analyze(rows,WEEK)
    assert output==[]
    assert any("duplicate" in s.lower() for s in warnings)

def test_lower_is_better():
    rows,_,_=parse_files([make_file(current=2.4,previous=2.8,goal=2.5,
        metric="PO time",unit="days",direction="lower")])
    output,_=analyze(rows,WEEK)
    assert output[0]["status"]=="meets goal"

def test_malformed_word_file_reports_error():
    rows,notes,issues=parse_files([("bad.docx",b"not a docx")])
    assert not rows and not notes
    assert "parse failed" in issues[0]

def test_fictional_samples_parse_and_flag_missing_savings():
    from sample_data import get_sample_files
    rows,notes,errors=parse_files(get_sample_files())
    report,issues=analyze(rows,WEEK)
    assert not errors
    assert len(rows)==7 and len(notes)>=5
    assert report[0]["wow_text"]=="+300 bps"
    assert report[-1]["current"] is None
    assert any("savings" in item.lower() for item in issues)
