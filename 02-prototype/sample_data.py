"""Generate fictional weekly inputs in memory. No prewritten AI narratives."""
from io import BytesIO
from openpyxl import Workbook
from openpyxl.styles import Font,PatternFill
from docx import Document

METRICS=[
["Input","Supplier onboarding completion rate","%","higher",.95,.85,.86,.88,.89,.92],
["Input","PO processing time","days","lower",2.5,3.3,3.1,2.8,2.8,2.4],
["Input","Document first-pass validation rate","%","higher",.95,.81,.83,.85,.88,.91],
["Input","Open supplier exceptions","count","lower",20,28,26,24,22,31],
["Output","On-time fulfillment rate","%","higher",.96,.94,.943,.947,.95,.962],
["Output","Order defect rate","%","lower",.02,.025,.024,.023,.021,.019],
["Output","Weekly procurement savings","USD","higher",25000,18000,21000,22000,24000,None],
]
UPDATES=[
("Supplier onboarding and validation","Procurement Operations confirmed automated document validation launched on December 1, 2026. The operations review attributed the improvement in onboarding completion and first-pass validation to the new validation checks. Incomplete tax and banking documents remain the main blocker for pending onboardings."),
("Purchase order processing","The procurement team removed a duplicate manual approval on December 2. A workflow audit confirmed the revised step reduced average PO processing time. Priya Shah, Procurement Operations Lead, will review the updated workflow by December 11."),
("Supplier exceptions and risk","Nine additional open exceptions relate to a supplier master-data synchronization failure, as confirmed by the engineering incident review. Engineering plans to repair the synchronization, but the accountable owner and completion date have not been confirmed. The issue could delay supplier activation if it persists."),
("Fulfillment and quality","The fulfillment team confirmed that carrier schedule adjustments reduced late shipments. Quality Operations attributed the decline in defects to corrected packaging specifications. The teams have not established any causal link between onboarding improvements and fulfillment outcomes."),
("Corrective actions and data gaps","Priya Shah will introduce mandatory tax and banking document checks by December 15. Finance has not finalized current-week procurement savings, and the publication date is unknown."),
]
def get_sample_files() -> list[tuple[str,bytes]]:
    wb=Workbook();ws=wb.active;ws.title="Weekly Metrics"
    ws.append(["Type","Metric","Unit","Direction","Goal","2026-11-08","2026-11-15","2026-11-22","2026-11-29","2026-12-06"])
    for row in METRICS:ws.append(row)
    for cell in ws[1]:
        cell.font=Font(color="FFFFFF",bold=True);cell.fill=PatternFill("solid",fgColor="173C70")
    ws.freeze_panes="F2";ws.column_dimensions["B"].width=42
    for rownum,row in enumerate(METRICS,2):
        if row[2]=="%":
            for col in range(5,11):ws.cell(rownum,col).number_format="0.0%"
    readme=wb.create_sheet("Read Me")
    readme.append(["Program","Supplier Operations Modernization"])
    readme.append(["Week ending","2026-12-06"])
    readme.append(["Intentional gap","Weekly procurement savings is missing and must not become zero."])
    x=BytesIO();wb.save(x)
    doc=Document();doc.add_heading("Fictional Weekly Program Updates",0)
    for title,detail in UPDATES:doc.add_heading(title,2);doc.add_paragraph(detail)
    y=BytesIO();doc.save(y)
    return [("Weekly_Program_Metrics.xlsx",x.getvalue()),("Weekly_Program_Updates.docx",y.getvalue())]
