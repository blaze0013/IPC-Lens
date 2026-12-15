# Recording script · 2 minutes 45 seconds

Prepare the running dashboard, an idle deployed workload and an open browser at desktop width. Increase browser zoom if the recording needs larger thread labels. Keep the guest credentials and environment file off screen.

| Time | Show | Narration |
| --- | --- | --- |
| 0:00–0:20 | Target name, version and capture time | “When a QNX service hangs in a synchronous send, the waiting thread and the process it depends on appear in separate terminal rows. IPC-Lens connects those observations.” |
| 0:20–0:40 | Live totals, graph, raw diagnostics | “This is QNX 8 running in QEMU. Each refresh collects process, thread and channel state over SSH. Here are the raw rows behind this sample.” |
| 0:40–1:05 | Start Demo, click worker B | “Three native workers have completed a request and reply. B receives from A and sends to C. The inspector shows B’s thread, its channel queues and its current wait.” |
| 1:05–1:40 | Trigger Deadlock, then show graph and analysis together | “C now sends back to A before replying. A waits on B, B waits on C, and C cannot get A to receive. Two matching observations identify the persistent cycle. These are the PIDs the kernel reported.” |
| 1:40–2:00 | Reset Demo, watch the next sample | “Reset asks the workload supervisor to remove its children. The cycle clears on the next successful capture.” |
| 2:00–2:30 | Show architecture and one genuine deadlock fixture | “The host parses state-specific Blocked values and analyzes directed process and thread graphs. A multithreaded process cycle stays a potential wait when the receiving thread is uncertain.” |
| 2:30–2:45 | Return to live dashboard | “IPC-Lens turns sampled QNX IPC waits into a graph you can inspect and check against the original system evidence.” |
