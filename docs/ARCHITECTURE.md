# Architecture and evidence

The Windows FastAPI process owns a single background polling thread. It reuses a Paramiko SSH connection for fixed read-only commands, captures their output, validates each listing and atomically publishes an in-memory result. CPU and memory figures and system-wide counts come from the info query. Graph nodes originate in the thread listing. Channels retain their sampled owner even if that PID disappears between commands. Each result includes host-clock UTC start/end, monotonic duration, and an increasing successful sequence.

The browser polls the combined snapshot endpoint. A failed cycle keeps the last successful sample, sets its stale flag and clears detection continuity. Authentication, host trust, transport, timeout, command and parse failures have separate states. Reconnect attempts slow to a bounded interval. A single worker serializes polling. Demo operations use their own short-lived connection and a nonblocking action lock.

## Wait evidence

For SEND and REPLY, a numeric Blocked value is a destination PID. RECEIVE identifies a channel owned by the receiving process. Mutex addresses, semaphore addresses and values left in RUNNING or READY rows stay available in diagnostics. Only resolved SEND and REPLY process waits enter analysis. Edges keep the waiting PID and TID, raw state and Blocked field. A missing or nonnumeric target gets an unresolved marker. [QNX 8 pidin formats](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.utilities/topic/p/pidin.html)

A single sampled target thread permits a thread-target inference. The detector builds directed process and PID/TID graphs. NetworkX finds strongly connected components and extracts one representative closed walk per cyclic component. Every internal edge in that component belongs to a cycle. Analysis records all members and internal evidence, with one chain for display. Parallel thread waits remain distinct. A multithreaded destination without an identified receiver limits the result to a potential process cycle.

The persistence key includes every internal source PID/TID, state, destination PID and inferred TID. The default threshold is two consecutive identical observations. A missing component, changed internal evidence or failed collection restarts its count. Timestamps bound observed persistence. Polls provide no visibility between captures.

## Native workload

One supervisor forks three single-threaded workers. Each creates a QNX channel, publishes its PID and CHID over a private pipe, and uses ConnectAttach to reach its successor. Acknowledgements gate the first exchange. A sends to B, B receives and sends to C, and C receives and normally replies after 250 ms. Replies unwind in reverse order. Trigger mode changes C's final step to a synchronous send to A. The pending replies prevent A from receiving C's send. [QNX synchronous message passing](https://qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.sys_arch/topic/ipc_Sync_messaging.html)

The native CLI serializes actions using a process-owned file lock, publishes state by rename and detects supervisor lifetime through a kernel lock. Status is read-only. Reset instructs the supervisor to reap its own forked children. The host obtains demo PIDs only for the graph filter and labels. Detection reads only the sampled thread evidence.

## Rendering and control

The graph updates stable process and per-thread edge identifiers in place. Scope changes and the Arrange button lay out visible nodes. Routine samples retain the viewport and dragged positions. Arrowheads point from waiter to destination. Dashed edges indicate a single-thread inference, diamonds mark unresolved references, and red process cards with cycle labels mark persistent waits. The seven browser workspaces share the same sampled inventory. See the [frontend data map](FRONTEND_DATA.md) for chart, queue and event definitions.

Serve one Uvicorn worker on loopback. The app serves its own graph library, enforces trusted hostnames, accepts only enumerated demo actions and requires a custom header for mutations. There is no browser command parameter. Deployment and fixture capture are explicit host-side operations.
