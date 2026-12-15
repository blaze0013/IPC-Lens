# Implementation plan

| Milestone | Acceptance check |
| --- | --- |
| Audit | Read PRD, identify fixture format, verify SDK, SSH trust and Python imports. |
| Collection | Strict SSH trust, bounded command time, consistent cached snapshots, visible errors and freshness. |
| Parsing | Match genuine fixed-width thread rows, per-process hex channels, queues and system fields. |
| Analysis | Test state-specific dependencies, SCCs, inferred thread targets, persistence and discontinuities. |
| Native workload | QCC build, deploy, complete normal exchanges, observe A → B → C → A, reset only owned children. |
| Application | Local API and UI show a common sequence, graph, inspector, evidence and demo controls. |
| Verification | Pass pytest, exercise the app, repeat native demo ten times and retain genuine normal, blocked and recovery captures. |
| Handoff | Reproduce startup from README and rehearse the under-three-minute recording. |
