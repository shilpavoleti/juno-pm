# AI PRD · Juno

Module 3 · Product requirements and verification plan

## Problem & user

RocketShip PMs need a weekly business review that explains what changed, why it matters and who is taking action. Juno aims to reduce preparation time while keeping claims traceable to program data.

**Live prototype.** Version 3 processes uploaded spreadsheets, Word files and pasted updates in the browser using deterministic rules. The PM edits the narrative and can copy or download a text draft.

**Planned AI capabilities.** The harness below specifies future model calls, self-correction, memory, connectors and verification controls. The live prototype makes no LLM calls.

## WBR output requirements

Include program and week, pending PM review label, executive summary with program health, KPI table, business drivers, risks and blockers, actions with owners and dates, explicit confirmation items and a source key. Show actual, week-over-week change, variance from the four preceding weeks’ average, goal, attainment and source for each KPI. Keep calculated tables read-only. Require regeneration after source changes before export.

Count the executive summary, drivers and risks, including inline citations. Exclude headings, tables, the source list and confirmation items. The course limit is 300 words. Version 3 blocks copy and download above 299 narrative words.

Apply these proposed Version 3 rules in order to the KPIs with valid current actuals. Flag unavailable actuals separately.

1. **Need to Confirm** if no KPI is available or any included KPI lacks a verified goal or direction.
2. **Off Track** if more than half of included KPIs miss their goals or a risk is flagged as severe. Version 3 uses keywords (critical, severe, stopped, halted, outage). The PM checks context.
3. **At Risk** if any goal is missed or a risk is reported.
4. **On Track** otherwise.

## The harness

| Surface | Specification |
|---|---|
| 01 Context | Juno requires read-only access to the following sources, restricted to the assigned program: - Amazon S3: Weekly business metrics,… |
| 02 Tools | Juno will have access to a restricted set of functions required to generate and validate WBR narratives. |
| 03 Loop | Juno will follow a bounded, single-agent workflow with a maximum of three execution cycles per WBR generation request: one initial… |
| 04 Memory | Juno will maintain four levels of memory to support reporting continuity while preventing unauthorized information sharing across users and… |
| 05 Permissions | read auto · draft auto · write confirm · send blocked |
| 06 Verification | Juno must validate every generated narrative before presenting it to the product manager. |

## 01 Context · Data Requirements

**Required sources, and exclusions**

Juno requires read-only access to the following sources, restricted to the assigned program:
- Amazon S3: Weekly business metrics, historical performance, approved targets and program-level datasets.
- Asana: Program milestones, delivery status, risks, blockers, dependencies and action items.
- Slack: Relevant program channel updates, escalations and stakeholder discussions.
- Microsoft Outlook: Program-specific stakeholder updates, decisions and escalations.
- SharePoint: Program objectives, PRDs, approved WBR templates, previous WBR narratives and relevant company strategy documents.
- User-uploaded files: Supporting spreadsheets, CSV files, Markdown documents and business updates.
Juno must exclude unrelated programs, personal communications, unauthorized documents, public internet sources and information outside the assigned reporting scope. It must not directly query the production reporting database, given RocketShip's engineering constraints.

For the initial release, Juno will consume user-uploaded snapshots from these sources rather than establish live integrations. This reduces engineering complexity, security risks and infrastructure dependencies.

**How fresh must it be**

Juno retrieves the latest available authorized data at the beginning of every narrative generation request.
- Business metrics: Must reflect the specified reporting period and be refreshed within 24 hours of narrative generation.
- Program updates, risks and blockers: Must reflect the latest available status within 24 hours.
- Program objectives, targets and roadmap: Must use the latest approved version.
- Historical metrics and approved WBRs: Must correspond to the correct historical reporting periods.
- WBR templates and writing guidelines: Must use the latest approved version.
Changes to source information should be reflected in the next narrative generation request once the updated data is available to Juno. Continuous monitoring or real-time synchronization is not required.

If a source is unavailable, outdated or incomplete, Juno must identify the affected source, display its last available update timestamp where known, and flag the affected narrative sections as "Need to Confirm." It may generate a partial draft using available verified information but must not silently substitute historical data or fabricate missing information. If essential business metrics are unavailable, Juno must stop and request updated inputs.

## 02 Tools · System Capabilities

**The verb list**

Juno will have access to a restricted set of functions required to generate and validate WBR narratives.
Function	Side-effect class	Description
read_program_data	Read	Read and extract information from authorized program files and data snapshots.
retrieve_program_context	Read	Retrieve relevant program objectives, metric definitions, targets and historical context.
retrieve_previous_wbr	Read	Retrieve previously approved WBR narratives for historical comparison and reporting continuity.
calculate_metrics	Read	Calculate week-over-week, month-over-month and target variances using deterministic calculations.
analyze_performance	Read	Identify significant trends, performance deviations, accomplishments, risks and blockers.
generate_narrative	Draft	Generate a structured WBR narrative following the approved template and writing guidelines.
cite_sources	Draft	Attach source references to factual claims and reported metrics.
flag_data_issues	Draft	Mark missing, outdated or conflicting information as "Need to Confirm."
validate_narrative	Read	Check the generated narrative against source data, calculation rules and formatting requirements.
revise_narrative	Draft	Correct validation failures or incorporate user feedback without altering source data.

All functions operate within the assigned program scope. Juno is restricted to Read and Draft actions. No Write or Send tools are available to the model in the initial release.

**Deliberate omissions**

- Direct production database queries: Excluded because RocketShip's reporting infrastructure cannot accommodate additional AI workloads until database sharding is complete.
- Send emails or Slack messages: Excluded because generated narratives may contain unverified information or sensitive business data. The product manager retains ownership of stakeholder communication.
- Modify source data: Excluded to preserve data integrity and prevent unauthorized changes to business metrics, targets or historical records.
- Create or update Asana tasks: Excluded because program execution and ownership decisions are outside the scope of narrative generation.
- Publish WBR narratives to SharePoint: Excluded to ensure human review before leadership communication.
- Search the public internet: Excluded because WBR narratives should be grounded exclusively in authorized internal program data.
- Write to persistent memory autonomously: Excluded to prevent unverified information or incorrect assumptions from influencing future reporting cycles.

## 03 Loop · AI Costs & Latency

**Turn ceiling and escalation**

Juno will follow a bounded, single-agent workflow with a maximum of three execution cycles per WBR generation request: one initial generation and two self-correction attempts. Each cycle consists of narrative generation and verification.

Juno must stop execution and return control to the product manager when any of the following conditions occur:
- The narrative passes all required validation checks.
- The maximum of three execution cycles is reached.
- The execution time exceeds 60 seconds.
- The total AI cost reaches $0.10 per request.
- Essential source data is missing, outdated or inaccessible.
- Conflicting information cannot be resolved using available authoritative sources.
Juno may automatically retry correctable calculation, citation and formatting errors. It must not retry when resolution requires new information or a human decision.

If validation fails after the maximum attempts, Juno must return the available draft, clearly identify unresolved issues as "Need to Confirm," and communicate why execution stopped. It must not present an unvalidated narrative as ready for publication.

**Latency and cost target**

Metric	Requirement
Target latency (P50)	Within 15 seconds
Target latency (P95)	Within 30 seconds
Hard execution timeout	60 seconds
Maximum execution cycles	3
Maximum LLM calls	6, assuming one generation and one verification call per cycle
Target average AI cost per request	$0.03
Maximum AI cost per request	$0.10, including retries and verification
Execution trigger	User-initiated only

Juno must minimize unnecessary model calls by using deterministic functions for numerical calculations, data completeness checks and formatting validation. It should reuse previously extracted context within the same request rather than repeatedly processing source documents.

The system must track cumulative execution time, token consumption, model calls and AI costs across all cycles. Before starting another model call, it must verify that the remaining time and cost budgets can accommodate that call.

Juno must not run continuous background monitoring, scheduled queries or parallel agents in the initial release.

## 04 Memory · Data Requirements

**What persists, at what scope**

Juno will maintain four levels of memory to support reporting continuity while preventing unauthorized information sharing across users and programs.
Memory scope	What persists	Access
Turn	Retrieved source data, intermediate calculations, validation results and temporary reasoning context.	Current execution only.
Session	Uploaded files, generated drafts, user feedback and revisions.	Current user and session only.
User	Approved writing preferences, formatting preferences and narrative presentation preferences.	Individual user only.
Team / Program	Approved program objectives, metric definitions, calculation methods, targets, historical performance, approved WBRs, unresolved risks, blockers and action items.	Authorized members of the same program.

Team-level memory enables reporting continuity when different product managers generate WBRs for the same program.

Juno must never share personal preferences, unapproved drafts, private communications, confidential information or session-specific feedback across users. Program-level memory must be isolated across programs, even when the same user has access to multiple programs.

**Expiry and write rules**

Memory type	Retention and expiry
Intermediate calculations and execution context	Deleted when the execution ends.
Uploaded files, drafts and session feedback	Deleted when the session ends or after 24 hours of inactivity, whichever occurs first.
User preferences	Retained until modified or deleted by the user; reviewed after 180 days of inactivity.
Program objectives, targets and metric definitions	Valid until superseded by an approved version; reconfirmed every 90 days.
Historical metrics and approved WBRs	Retained for 12 months in Juno's memory to support year-over-year reporting.
Risks, blockers and action items	Revalidated during every weekly reporting cycle; removed from active memory once resolved.
Human-approved corrections	Retained for the lifetime of the associated information or until superseded.

Write rules:
- Juno may automatically update temporary turn and session memory.
- Users must explicitly approve changes to their persistent preferences.
- Only authorized program owners may approve writes to shared program memory.
- Juno must never autonomously promote generated narratives, inferred information or unverified assumptions into persistent memory.
- Every persistent memory entry must include its source, program ID, timestamp, version and approving user.
Conflict resolution hierarchy:
1. Authorized human-approved corrections.
2. Latest approved authoritative source data.
3. Previously approved program memory.
4. Unverified model-generated information, which must never be treated as fact.
If a human correction conflicts with authoritative source data, Juno must flag the discrepancy and request confirmation from the authorized program owner before updating shared memory. Superseded information must not be used in subsequent narratives.

## 05 Permissions · AI Risks & Mitigations

**The permission tier**

| Side-effect class | Tier |
|---|---|
| read | auto |
| draft | auto |
| write | confirm |
| send | blocked |

**Justification**

Read — Auto
- Blast radius: Low, provided access is restricted to authorized program data. Unauthorized retrieval could expose sensitive business information.
- Recoverability: No source data is modified, although unauthorized disclosure cannot be undone.
- Rationale: Requiring approval for every read would introduce unnecessary friction. Juno must enforce existing access permissions and program boundaries before retrieving data.
Draft — Auto
- Blast radius: Low, as generated narratives remain private drafts until reviewed by the product manager.
- Recoverability: High. Drafts can be revised, regenerated or discarded.
- Rationale: Autonomous drafting and self-correction are Juno's core value proposition. Requiring confirmation at every step would undermine productivity.
Write — Confirm
- Blast radius: Medium to high. Incorrect persistent memory could influence future narratives and affect multiple users within a program.
- Recoverability: Partial. Versioning enables rollback, but narratives generated using incorrect information may already have influenced business decisions.
- Rationale: Persistent memory updates require explicit approval from the user or authorized program owner. Juno must record the source, timestamp, approving user and previous version. All writes to external business systems, including modifications to source data, remain blocked.
Send — Blocked
- Blast radius: High. Incorrect or confidential information could reach leadership, stakeholders or unauthorized recipients.
- Recoverability: Low. Distributed information cannot reliably be recalled, and resulting business decisions may be difficult to reverse.
- Rationale: Juno is a narrative generation assistant, not an autonomous communication agent. The product manager retains responsibility for approving and distributing the final WBR.
Permission enforcement
Permissions must be enforced at the application and tool layers, not solely through LLM instructions. Juno must default to denying unauthorized actions and must not bypass permission restrictions through alternative tools.

## 06 Verification · AI Testing & Measurement

**The check before output ships**

Juno must validate every generated narrative before presenting it to the product manager. Verification must include:
- Numerical accuracy: All reported metrics and calculations match the source data using deterministic checks.
- Factual accuracy: All factual claims are supported by authorized source information, with zero fabricated information.
- Citation accuracy: Every factual claim and metric has a relevant source citation.
- Completeness: All required WBR sections are present, with missing information flagged as "Need to Confirm."
- Format compliance: The narrative follows the approved WBR template and writing guidelines.
Juno will use deterministic checks for numerical and structural validation and LLM-based verification for factual grounding and writing quality.

**Failure behaviour**

If verification fails, Juno must attempt to correct the errors within the defined limit of three execution cycles, 60 seconds and $0.10 per request.

If errors remain unresolved, Juno must present the verified portions of the narrative, flag missing or unverified information as "Need to Confirm," and explain what requires human intervention.

If essential data is unavailable or a permission violation occurs, Juno must stop and provide a clear explanation without exposing unauthorized information.

Juno must never present an unverified narrative as validated or fabricate information to complete a draft. The product manager retains responsibility for final approval and distribution.

## Eval plan

Before launch, generate 10 WBRs from 10 historical weeks. Include incomplete data, conflicting sources, complex calculations and critical risks. During the pilot, review the single WBR generated each week before sharing it with leadership. Rerun all 10 cases after significant changes to prompts, models, skills, generation rules or integrations.

Use the [Module 5 rubric](../05-evals/human-rubric.md). Each draft needs a numerical average of at least 4/5, every score at least 3/5, perfect accuracy and grounding, a Yes for uncertainty handling and no automatic failures. Require human review before distribution.

**RocketShip regression case.** Expect six comparable KPIs, five improving, three missing target and At Risk status. Check that 31 open exceptions against a goal of 20 count as a miss. Verify that unavailable savings and the repair owner and date remain unresolved. Reject any claim that improved onboarding caused better fulfillment. Test stale inputs and over-limit narratives for blocked export.

## Out of scope

Any capability not in the verb list above, and any action tiered `blocked`. Both are decisions on the record, not omissions.
