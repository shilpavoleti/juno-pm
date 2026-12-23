# Prototype · Juno

> Module 2 · Prototype the Idea Worth Building. The working build that tests your idea, made with your build tool of choice.

## Prototype link

[Open Juno PM Weekly Review](https://juno-pm-weekly-review.singinghorn18.chatgpt.site)

The existing hosted prototype is public. Version 3 is saved for review but not deployed to the public URL. This repository contains the revised local implementation.

To run a local copy, use Node.js 24 and run the following from the repository root.

```sh
cd 02-prototype/app
npm ci
npm run dev -- --port 3000
```

## What it demonstrates

Select a program and week, preview the source files, generate a cited executive-ready draft with program health, a KPI table, drivers, risks, action tracking and explicit confirmation items, then edit, copy, or download it. The **Load fictional sample** button uses the supplied Excel and Word files for RocketShip Supplier Onboarding and Procurement, week ending December 6, 2026.

## Debrief

The sample calculates current actuals, week-over-week change, trailing four-week variance, and goal variance for six metrics. It flags missing procurement savings, the unconfirmed owner and date for the synchronization repair, and the unverified link between onboarding and fulfillment. The app extracts recognized statements from Word prose and flags ambiguous text for PM review. It accepts Excel (.xlsx, .xls), CSV, and Word (.docx), and processes uploaded files in the browser.

## Version 3 — Executive-ready WBR

The application remains a deterministic, browser-local prototype (no LLM API calls). Proposed health rules are displayed in the review; source-derived tables remain read-only and the narrative is editable. The 299-word limit applies to executive summary, business drivers and risks, excluding tables, sources and confirmation items. The draft stays marked Pending Human PM Review.

Sample validation of the hosted preview: six verified KPIs; five improved week over week, three missed goals; health At Risk; 152 narrative words. Missing procurement savings, repair owner/date and unverified causal links are explicitly flagged. This is a prototype test, not evidence of production launch readiness.
