# IPC-Lens development

Read docs/IPC-Lens-PRD.md and docs/PROGRESS.md first. Deliver F1–F7 on Windows 11 with Python 3.12, the project .venv, QNX SDP 8.0 QCC (gcc_ntox86_64), and the existing four-core QNX x86-64 QEMU guest. The Windows host forwards loopback port 2222 to guest SSH. Preserve the running VM. Keep credentials in an ignored .env or use a trusted SSH key.

Use one serialized background collector, Paramiko with known host keys, an in-memory snapshot, FastAPI, and a local Cytoscape.js frontend. Monitoring executes fixed read-only commands. Only the native demo controller owns and resets its workers. Never infer a global channel owner from a channel number, or treat normal receive waits, addresses, residual blocked values or queue lengths as IPC dependencies. Track consecutive evidence, label inferred thread targets and retain raw output and collection times.

Run scripts/test.cmd and validate changes against the provided genuine captures. Synthetic algorithm cases belong only in tests. Verify native behavior on QNX before reporting integration success. Preserve original fixtures, keep provenance, avoid proprietary artifacts and secrets, and do not push or publish. Update docs/PROGRESS.md with executed checks and blockers.
