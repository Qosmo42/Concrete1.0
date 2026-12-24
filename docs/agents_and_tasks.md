# Agents and Tasks Guide

## Why CrewAI

CrewAI models the HR workflow as specialized, tool-restricted agents collaborating across explicit Pydantic-typed tasks (`output_pydantic`) and explicit `context` dependencies. Unlike an open-ended chat loop, each agent receives only the tools and instructions needed for its role, `allow_delegation=False` prevents lateral privilege escalation, and server-side Python code enforces authorization before and after the Crew runs.

## Agent & Task Breakdown

| Agent | Role | Tools | Task & Structured Output | Input / Output |
|---|---|---|---|---|
| **1. HR Request Classifier** | Intake & routing classification | None | `build_classification_task` → `ClassificationOutput` | Input: Untrusted question + preflight category hint. Output: `category` (`policy`, `data`, `mixed`, `unsupported`), `policy_ids`, `requested_operation`. |
| **2. HR Policy Researcher** | Handbook retrieval & citation extraction | `handbook_search`, `policy_id_lookup` | `build_policy_research_task` → `PolicyResearchOutput` | Input: Question + detected policy IDs. Output: `summary`, `evidence_found`, exact `HandbookCitation` list, `raw_evidence`. |
| **3. HR Data Analyst** | Structured HR record retrieval | Role-scoped read-only `HRRepository` tools | `build_data_analysis_task` → `DataAnalysisOutput` | Input: Question + trusted `Identity` + resolved target IDs. Output: `summary`, `records`, `DatabaseSourceCitation` list, `queried_tables`. |
| **4. HR Response Coordinator** | Grounded response synthesis | None | `build_coordination_task` → `CoordinatedResponseOutput` | Input: `context=[policy_task, data_task]`. Output: `answer`, separated `policy_section` & `data_section`, preserved citations. |
| **5. HR Response Validator** | Grounding, citation & non-leakage audit | None | `build_validation_task` → `ValidatedResponseOutput` | Input: `context=[coord_task, policy_task, data_task]`. Output: `approved`, `final_answer`, verified citations, `validation_errors`. |

## Collaboration Flow

1. `HRCrewOrchestrator.build_classification_crew()` runs Agent 1 first. If `category == "unsupported"`, Stage 2 is skipped.
2. `HRCrewOrchestrator.build_execution_crew()` instantiates only the required specialist agents (`policy`, `data`, or both for `mixed`), chains them via `Task.context` into Agent 4, and chains Agent 4 + upstream outputs into Agent 5.
3. After `Crew.kickoff()` returns, `validate_orchestration_outputs()` deterministically verifies that no citation was fabricated, no unauthorized tier leaked, and no database record violated SQLite `access_rules`.
