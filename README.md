# IPC-Lens

IPC-Lens shows which QNX processes are waiting for synchronous messages to be received or replied to. Select a process to inspect its threads, channels and queue depths. Trigger the bundled native workload to see a circular wait form and disappear when the workers are reset.

![IPC-Lens System Overview showing sampled process, thread, channel and circular-wait telemetry](docs/workspaces/overview.png)

**Verified target** — QNX Neutrino 8.0.0 x86-64 in QEMU on Windows 11. The supplied QNX captures include a healthy exchange, a persistent circular wait and recovery. The detector uses the same sampled PID/TID data for every workload. [Capture provenance](tests/fixtures/README.md) · [Verification log](docs/PROGRESS.md)

## Run on the configured host

From Windows CMD in the project directory, with the VM running and local credentials configured:

```cmd
scripts\start.cmd
```

Open [the local dashboard](http://127.0.0.1:8000). The initial capture takes an SSH connection and three sequential system queries. The target indicator changes to connected when the complete sample passes validation. Use Ctrl+C in the launch terminal to stop the dashboard.

## Reproduce on another Windows host

1. Install 64-bit Python 3.12, Windows OpenSSH, QEMU for Windows and QNX Software Center. Obtain a QNX SDP 8.0 installation and a licensed x86-64 QNX 8 Quick Start guest. The tested toolchain uses QCC with GCC 12.2.0 and the `gcc_ntox86_64` compiler configuration. Supply the SDK, license, disk and boot image from your own installation.
2. Use four vCPUs, 4 GiB RAM and SSH forwarding from loopback port 2222 to guest port 22. The provided launcher expects `C:\Program Files\qemu` and `D:\QNX-VM\qemu\output\{disk-qemu.vmdk,ifs.bin}`. Start it only when you need a VM. [QEMU and SSH setup](docs/QNX_INTEGRATION.md)
3. Verify the guest's SSH host-key fingerprint against its console, then connect with the command below and save the verified key. The backend loads your Windows OpenSSH `known_hosts`. The guest account needs noninteractive sudo permission for the three documented pidin queries.
4. In a fresh checkout, create the Python environment, install the pinned dependencies, and copy the settings template. Skip the creation and install commands when using the prepared workspace.

```cmd
ssh -m hmac-sha2-256 -p 2222 qnxuser@127.0.0.1
py -3.12 -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
copy .env.example .env
```

Set `QNX_PASSWORD` or `QNX_KEY_PATH` privately in `.env`. A loaded SSH agent or discoverable default key also works. Set `IPC_LENS_TARGET_HOST` for the guest address. Existing `QNX_HOST` hostnames still work, and the loader skips SDK directory paths. Environment variables take precedence over file values for the same setting. `QNX_SSH_TIMEOUT` defaults to 10 seconds, `POLL_INTERVAL_MS` to 2000 and `PERSISTENCE_SAMPLES` to 2. Restart the dashboard after changing settings.

## Build, deploy and demonstrate

```cmd
scripts\build-demo.cmd
scripts\deploy-demo.cmd
scripts\start.cmd
```

The build initializes the SDK from `%USERPROFILE%\qnx800\qnxsdp-env.bat`. Set `QNX_SDK` if installed elsewhere. To initialize your own CMD session, use `call scripts\init-sdk.cmd`. Deployment uses SCP over the trusted Paramiko connection and puts the executable in the guest user's private `~/ipc-lens` directory.

1. Open **Deadlock Analysis** and select **Start Demo**. The native controller acknowledges startup after all connections exist and the first A → B → C request has received its replies.
2. Open **IPC Topology** with the **Demo workers** filter. Select a worker and choose **Inspect process** to inspect channel queues, scheduling priority, CPU affinity and thread state.
3. Return to **Deadlock Analysis** and select **Trigger Deadlock**. Observe A in REPLY on B, B in REPLY on C, and C in SEND on A. At the default threshold, two matching captures highlight the workers and dependency arrows. The analysis panel records the witness chain, times and TIDs.
4. Select **Reset Demo** and confirm. The native supervisor terminates and reaps its three children. Workers and corresponding waits disappear from the next successful sample.

The Overview chart tracks browser-observed collection times or IPC waits. Event Monitor compares consecutive snapshots. Settings includes browser polling preferences, a fresh SSH check and the original diagnostic output. [Frontend data map](docs/FRONTEND_DATA.md)

## Architecture and source map

| Component | Responsibility |
| --- | --- |
| [SSH collector](backend/collector.py) | A persistent Paramiko session runs fixed QNX queries with deadlines, strict host trust and bounded output. |
| [Parser](backend/parser.py) and [models](backend/models.py) | Decode QNX thread fields, priority and policy codes, process-local hexadecimal channel IDs, queue lengths and system totals. |
| [Analysis](backend/analysis.py) | Build observed process waits and single-thread target inferences, analyze strongly connected components, and count consecutive matching samples. |
| [Polling service](backend/service.py) and [API](backend/main.py) | Publish one in-memory snapshot per complete collection. Serve the static UI and fixed demo operations on loopback. |
| [Dashboard](frontend/index.html) | Vanilla JavaScript and locally bundled Cytoscape.js render the topology, inspector, diagnostics and controls. |
| [Native workload](qnx-demo/lens-demo.c) | Real QNX channels, connections, synchronous sends, receives and replies create the controlled cycle. |
| [Windows scripts](scripts/) | Start the VM or dashboard, initialize QCC, compile, deploy, run tests and capture fresh evidence. |

API consumers can read `GET /api/snapshot` for a consistent sequence containing target status, freshness, system data, processes, channels, edges, cycles and raw output. `GET /api/health` reports host service health. Explore the typed endpoints at [local API docs](http://127.0.0.1:8000/docs). [Architecture and evidence rules](docs/ARCHITECTURE.md)

## Verification

```cmd
scripts\test.cmd
scripts\capture-fixtures.cmd --runs 10
```

Pytest runs offline against the original captures, controlled workload captures, and explicitly synthetic algorithm cases. The capture command requires a deployed, stopped workload on the real target. It starts the workers, checks normal communication, triggers a persistent cycle, validates the three dependencies, resets and verifies recovery in each repetition. It writes fresh timestamped evidence under `tests/fixtures`. You can use `--output PATH` for a new directory.

For the optional browser integration check, start the dashboard and run `node scripts/verify-browser.mjs` with Node 22+ and installed Microsoft Edge. It exercises the real workload through the page, checks the inspected process, verifies the highlighted graph and recovery, and captures desktop and mobile views under ignored `build/`. Node and Edge automation are only needed for this check.

## Troubleshooting and limits

| Symptom | What to check |
| --- | --- |
| Authentication error | Confirm the account, password or key, trusted host entry for the forwarded port, and restart the app after editing `.env`. |
| Host key error | Compare the key with the guest console and update the verified Windows host entry. |
| Offline or timeout | Check the existing QEMU instance and port forwarding. The collector automatically reconnects with bounded backoff. |
| Command error | Run the exact pidin commands in the integration guide as the configured account. Confirm noninteractive sudo access. |
| Stale snapshot | Read the age and error banner. Old values stay visible until a full new sample succeeds. |
| Demo undeployed | Build and deploy under the same guest account as the collector. Reset an active workload before redeployment. |
| Empty graph | Choose **All processes** to see threads and channels even when a process has no observed IPC waits. |
| No cycle after trigger | Select **Demo workers**, allow two successful polls, then compare the three raw Blocked values and status with the evidence panel. |

Sequential sampling can miss short-lived waits and see processes start or exit between commands. Kernel queue counts identify channel activity. A process-level circular wait can coexist with runnable threads. The inspector labels inferred target threads, and scheduling fields are unavailable in the original shorthand captures. The tested platform is the x86-64 QEMU guest. [Under-three-minute recording script](docs/DEMO_SCRIPT.md)

The hackathon project guide inspired the problem choice. IPC-Lens's native workload, collector, parser, evidence model, detector and interface were written for this project. The bundled Cytoscape.js 3.33.1 distribution includes its [upstream license](frontend/vendor/LICENSE).
