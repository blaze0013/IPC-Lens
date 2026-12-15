# IPC-Lens: Product Requirements Document

**Version:** 0.1 (draft)
**Date:** December 8, 2026
**Owner:** [Your name]
**Hackathon:** QNX Global Hackathon, category Developer Tooling & Host Tools
**Submission deadline:** December 14, 2026 (internal target). Official deadline is December 15, 2026, 2:00 pm ET.

---

## 1. Summary

IPC-Lens is a host-side web dashboard for QNX 8.0. It connects to a QNX target running in QEMU, reads the state of running processes and their message channels, and draws them as a live graph. Processes are nodes and active message-passing channels are arrows. When processes get stuck waiting on each other, the dashboard highlights the circular wait in red and shows the exact chain of blocked threads.

## 2. Problem

QNX is a microkernel system. Drivers, filesystems, and applications all talk to each other through synchronous messages (`MsgSend`, `MsgReceive`, `MsgReply`). When something hangs, the usual tools (`pidin`, `tracelogger`) print large amounts of text. Finding a deadlock or priority inversion means reading thread states by hand and tracing which thread is waiting on which. This is slow and error-prone, even for experienced engineers, and very hard for newcomers.

## 3. Goals

1. Show the live message-passing relationships between processes on a QNX 8.0 target.
2. Detect and clearly flag a circular wait (deadlock) between processes.
3. Let a viewer click a process and see its threads, state, and scheduling details.
4. Provide a built-in demo that creates a deadlock on command, so the tool can be shown working in under 15 seconds.
5. Make the QNX connection easy to verify in the repository and the demo video.

## 4. Non-goals

- Replacing `pidin`, `tracelogger`, or any other QNX utility.
- Real-time performance profiling or kernel-level tracing beyond what the chosen QNX utilities report.
- Support for hardware other than QEMU and Raspberry Pi 5.
- User accounts, authentication, or a hosted service.
- Editing or controlling the target system. IPC-Lens only observes.

## 5. Users

- **Primary:** developers new to QNX who want to understand how their processes communicate.
- **Secondary:** QNX engineers who want a faster way to diagnose hangs in a QEMU test system.

## 6. User stories

1. As a developer, I want to see which processes are talking to each other, so I understand the system's structure.
2. As a developer, I want the tool to flag a deadlock automatically, so I don't have to read thread states by hand.
3. As a developer, I want to click a process and see its threads and scheduling priority, so I can judge whether a priority problem is involved.
4. As a judge, I want to trigger a deadlock with one click and watch the tool catch it, so I can see the value in ten seconds.
5. As a developer, I want to save a short capture and scrub through it later to see when a thread blocked (stretch goal).

## 7. Features

### Must have (version 1)

| ID | Feature | Description |
|----|---------|-------------|
| F1 | Target connection | Connects to the QNX 8.0 target in QEMU over SSH (or a simple TCP connection), using settings from a config file. Shows a clear status when the connection fails. |
| F2 | Snapshot collector | Periodically runs QNX state commands (such as `pidin threads`, `pidin channels`) on the target and returns the raw output. |
| F3 | State parser | Parses thread states, including `SEND`, `RECEIVE`, `REPLY`, and `MUTEX` blocks, and records which thread is blocked on which channel. Unknown states are kept as "unknown," not guessed. |
| F4 | Topology graph | Draws processes as nodes and blocked message relationships as directed edges in a browser page. Refreshes on each poll. |
| F5 | Deadlock detector | Finds circular waits in the wait graph and highlights every process in the cycle in red, with the chain listed in plain text. |
| F6 | Built-in demo workload | A small three-process C program that creates a deadlock on command. Included in the repo with build instructions for QNX 8.0. |
| F7 | Basic README and run instructions | Steps to build the demo, start QEMU, start the dashboard, and trigger the deadlock. Includes QNX version, target, and toolchain. |

### Should have (if time allows)

| ID | Feature | Description |
|----|---------|-------------|
| F8 | Thread inspector | Clicking a node shows its threads, state, scheduling policy (such as `SCHED_FIFO` or `SCHED_RR`), priority, and CPU affinity where available. |
| F9 | Priority inversion hint | Flags when a high-priority thread is blocked on a lower-priority one. Clearly labeled as a heuristic. |

### Could have (stretch, only after the must-haves work)

| ID | Feature | Description |
|----|---------|-------------|
| F10 | Time-travel replay | Records a short capture as JSON and lets the viewer scrub backward and forward through it. |
| F11 | `tracelogger` input | Reads `tracelogger` event output as an alternative data source. |

### Out of scope for version 1

- Alerts or notifications outside the browser page.
- Multi-target monitoring.
- Writing or changing anything on the target.

## 8. Scope and milestones

| Date | Milestone | Done when |
|------|-----------|-----------|
| Dec 8–9 | QNX SDP 8.0 installed; Quick Start runs on QEMU | A sample process runs in QEMU and you can reach it over SSH or TCP |
| Dec 10 | F1 and F2 complete | The dashboard backend prints raw `pidin` output from the running target |
| Dec 11 | F3 complete | Parser output for a saved capture matches what you see by hand |
| Dec 12 | F4, F5, and F6 complete | The demo deadlock appears as a red cycle in the browser |
| Dec 13 | F7 README, repo packaging, and a full run on a clean clone | Someone else can follow the README and see the deadlock |
| Dec 14 | Demo video recorded and uploaded; Devpost submitted | Video is under 3 minutes and public on YouTube |
| Dec 15 | Official deadline (2:00 pm ET) | Buffer only |

**Cut order if a milestone slips by more than one day:** drop F11, then F10, then F9, then F8. Never drop F1 through F6. If F4 (live graph) is at risk, fall back to a text-based wait chain with a refresh button, and still ship F5.

## 9. Technical approach

- **Target:** QNX 8.0 running in QEMU (Quick Start target image).
- **Collector:** Python with `paramiko` (SSH) or Node.js with `ssh2`. Run the QNX commands on the target and return the raw text.
- **Backend:** Python with FastAPI, or Node.js with WebSockets, serving the parsed state to the browser.
- **Parser:** line-based parser for `pidin` output, with a unit test for each state type using saved sample output.
- **Analysis:** build a directed graph of "thread A waits on channel owned by process B," then run a cycle search.
- **Frontend:** plain HTML and JavaScript with Cytoscape.js for the graph. Keep the page simple and static.
- **Demo workload:** three small C processes using `MsgSend`, `MsgReceive`, and `MsgReply`, with one command that creates a circular wait.

## 10. QNX 8.0 evidence (required for submission)

The README must name the specific files and functions that depend on QNX behavior, for example:

- The collector commands that call `pidin` on the target, and the parser that reads its thread state output.
- The state parser that handles `SEND`, `RECEIVE`, `REPLY`, and `MUTEX` blocks.
- The demo C source that uses `MsgSend`, `MsgReceive`, and `MsgReply`, with its QNX build file.
- Captured `pidin` output from the QEMU run, included in the repo as a test fixture, with its source noted.
- The build and run instructions that state QNX version, target, and toolchain.

## 11. Success criteria

- The dashboard connects to the QEMU target and shows the three demo processes.
- Triggering the demo deadlock turns the affected processes red within one or two refresh cycles.
- The chain shown in the dashboard matches the real blocked threads reported by `pidin`.
- A new user can follow the README from a clean clone and reproduce the deadlock.
- The demo video, under three minutes, shows the deadlock being triggered and caught live.

## 12. Risks and mitigations

| Risk | Impact | Mitigation |
|------|--------|------------|
| `pidin` output format varies or is not fully known | Parser misreads thread states | Save real output from the QEMU target early (Dec 9–10) and build the parser around it. Store unknown states rather than guessing. Mark assumptions `TODO: verify`. |
| SSH or networking to QEMU is hard to set up | No live data for the demo | Set up networking in the Quick Start first. Fallback: a TCP helper on the target, or replay saved captures. |
| Live graph is too much for six days | Incomplete demo | Cut order in Section 8. Text-based fallback for the graph. |
| Deadlock demo is unreliable | Judges see nothing happen | Make the demo program deterministic, with a fixed trigger command. Test it ten times before recording. |
| Concept is taken from the QNX project guide | Originality concern | Write all code and wording from scratch. Don't copy the guide's architecture text. Note the original design choices in the README. |

## 13. Open questions

1. Which SSH or TCP connection method works with the QNX 8.0 Quick Start image on my host system? Owner: me, to confirm by Dec 9.
2. What exact `pidin threads` and `pidin channels` output looks like on QNX 8.0. Owner: me, from real output on Dec 9–10.
3. Is `tracelogger` available in the Quick Start image? Only relevant for F11. Owner: me, to check on Dec 10.
4. Do judges need a live QEMU run, or are the repo and video enough? The rules allow judging without testing.

## 14. Originality statement

This project is original work written for this hackathon. The idea of visualizing QNX message passing is inspired by the QNX project guide, but the code, design, and wording are written from scratch. The README will describe the specific design decisions made for this project.
