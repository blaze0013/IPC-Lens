# Verification log

Workspace audit found the PRD, native hello-world source and binary, installed Python dependencies, and three genuine baseline files. The original captures remain intact. pidin info identifies QNX 8.0.0 X86_64, 4 CPUs, 29 processes and 180 threads. Python 3.12.10 and backend imports passed in the user's host environment. Windows SSH verified the existing host key on port 2222 but batch authentication failed. A local credential was requested.

## Live integration

After local credential setup, Paramiko authenticated to qnxqemu using the existing known_hosts file. Baseline live collection parsed 29 processes and 45 channels. The guest accepted the explicit thread format, and later accepted the scheduling field in the same query.

QCC built the native x86-64 workload with warnings treated as errors. SCP deployment succeeded. Ten consecutive start, trigger, detect and reset runs passed. The first genuine three-phase capture is in tests/fixtures/demo. All ten runs observed two outstanding REPLYs and the closing SEND, followed by removal of the workers.

The first offline suite passed 29 cases. A real Edge session clicked a graph node, triggered the native workload, checked three highlighted nodes and three edges, and observed recovery. Desktop and mobile layout checks passed. Inspection of the screenshot exposed an overlapping return edge. The demo now opens in a triangular layout, with controls alongside the graph.

The scheduling-aware build added live priority/policy fields, support for expanded PID widths, and read-only native status queries. Its first batch passed eight complete runs before the ninth encountered an invalid channel listing. The harness reset the workers. Rejected listings now retain raw diagnostic evidence, and the harness tolerates isolated failed samples before checking the next complete one.

## Final acceptance

The final native batch completed **10/10** repetitions. Each showed normal IPC, the persistent expected cycle and verified removal of the worker PIDs on reset. The final batch had no rejected samples. The event records are in `tests/fixtures/demo-scheduled/final-runs.json`.

The final pytest run passed **31/31** on Python 3.12.10. Starlette emitted one deprecation warning about its HTTPX TestClient adapter. The real Edge test passed at 1440 × 1000 and 390 × 844. The browser observed worker PIDs 163745826, 163745827 and 163745828, showed all three cycle edges after two samples, displayed worker A at priority 10 with RR policy, and cleared the cycle after reset. The desktop capture is in `docs/dashboard.png`.

The tested Windows host and QNX guest are ready for recording. Uploading the video, publishing the repository and submitting the entry remain with the project owner.

The 31 tests also passed from a clean source export with no .env, using the existing installed Python dependencies. A separate Windows start.cmd smoke test on port 18081 used a deliberately unreachable guest port. The API served successfully, reported offline and returned a null snapshot. The test instance was then closed.

## December 15 · Revalidation after the guest restart

The existing port 8000 service was attempting SSH to the Windows SDK tools directory. The SDK and the legacy dashboard configuration both used QNX_HOST. The dashboard now supports IPC_LENS_TARGET_HOST and skips SDK directory paths when reading legacy settings. Existing .env credentials and host-key verification were used successfully. Only the dashboard backend was restarted.

The fresh QNX 8.0.0 sample from qnxqemu reported 29 processes, 182 threads and 45 channels. The deployed workload survived the reboot. The thread inspector now shows allowed CPUs from the current thread runmask. A new PID 1 capture verifies pinned and unrestricted threads on the four-core guest, with regression coverage for older captures.

The full suite passed 36/36, with one existing Starlette HTTPX adapter deprecation warning. An initial browser preflight returned no controller state; a subsequent status request reported stopped. The harness now handles a busy status explicitly and reports HTTP errors. The final Edge run verified the live inspector affinity, desktop and mobile layouts, three highlighted workers and edges, and recovery after reset. PID/TID 80207905/1 waited for a reply from 80207907, which waited for a reply from 80207908; 80207908/1 was SEND-blocked on 80207905. The cycle persisted across two samples 2.4 seconds apart.

## December 15 · Frontend redesign

Compared the desktop renders with all eight supplied screenshots. The new shell contains Overview, IPC Topology Studio, Deadlock Analysis, Process Explorer, Kernel Threads, Event Monitor and Settings. It consumes the existing FastAPI contracts. The shared browser data map is in FRONTEND_DATA.md. The overview chart records actual sample durations or IPC wait counts, and the activity timeline derives changes between captures. The browser display cadence and pause controls are independent of the background collector.

All 36 pytest cases passed using the installed Windows environment. One existing Starlette HTTPX adapter deprecation warning remains. The Edge test checked the seven workspaces, real CPU affinity and channel inspection, thread filtering, saved density settings, a fresh SSH status probe and all seven tour steps. It exercised desktop, laptop and mobile layouts at 1920, 1440, 1366 and 390 pixels wide. Browser-only failures exercised stale data, an offline first load and recovery. No browser exceptions were observed in the final run.

The real controller started, triggered and reset the native workload. Workers 688349219/1 and 688349220/1 were REPLY-blocked and 688349221/1 was SEND-blocked on the first worker. The graph highlighted three nodes and three edges after two samples 2.0 seconds apart. After reset the live API reported a fresh connection, zero cycles and a stopped workload. Desktop screenshots for all seven workspaces are in docs/workspaces/.

## Pre-push check

The test suite passed 36/36 with one existing Starlette deprecation warning. Git listed 94 candidate files, excluded the local .env, virtual environment and build outputs, and the text scan found no matches for the credential patterns checked. At review time main had no commits, the index was empty and no remote was configured.

## Minimalist UI redesign (`ui/minimalist-redesign`)

Redesigned the frontend on branch `ui/minimalist-redesign` (`frontend/index.html`, `frontend/styles.css`, `frontend/graph.js`, `frontend/workspaces.js`, `frontend/app.js`) without modifying backend code or API contracts. Replaced the dark multi-hue layout with a restrained light neutral palette (`#f7f8fa` canvas, `#ffffff` surfaces, `#111827` primary ink, single `#2563eb` cobalt accent, semantic status tags only), refined typography and spacing, light-mode Cytoscape styling, and a cobalt SVG trend chart.

Headless Microsoft Edge verification using a local Node HTTP harness serving `frontend/` with snapshot payloads modeled after `tests/fixtures/demo-scheduled/deadlock/` passed across all seven workspaces (`overview`, `topology`, `deadlocks`, `processes`, `threads`, `events`, `settings`) with zero runtime exceptions and zero horizontal overflow at `1920x1080`, `1440x900`, `1366x768`, and `390x844`.

Dependencies from `requirements.txt` were installed into `.venv` (Python 3.14.6). `scripts/test.cmd` passed **36/36** tests (with the existing Starlette HTTPX deprecation warning). The FastAPI server (`scripts.serve`) was started on `http://127.0.0.1:8000` and verified serving `/`, `/api/health`, and `/api/snapshot` (no live QNX QEMU guest run was executed in this session).
