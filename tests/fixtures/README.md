# Capture provenance

`affinity-threads.txt` was collected during normal operation on December 15, 2026 from PID 1 on the restarted four-core x86-64 QNX 8.0.0 guest. The query was `sudo -n pidin -p 1 -F '%a %b %28n %h %p %J %B %i'`. Each Runmask describes the CPUs allowed for its preceding thread.

The three top-level text files were supplied with the workspace from the running QNX Neutrino 8.0.0 X86_64 QEMU guest. They represent ordinary system activity before the intentional workload. The commands were `sudo -n pidin info`, `sudo -n pidin threads` and `sudo -n pidin channels`. Exact collection timestamps were not supplied for this baseline. The BootTime field is the guest boot time.

The `demo/` subdirectories contain actual independent samples taken during the first of ten native validation runs on qnxqemu, December 13, 2026 UTC. The same three pidin shorthands plus `uname -n` were executed over trusted SSH. Each subdirectory includes the raw outputs and host-clock timing. `runs.json` records the three assigned worker PIDs, observed TIDs, states, target PIDs, persistence and recovery time for every repetition.

| Directory | Workload and observed result |
| --- | --- |
| normal | A and B had outstanding replies in the healthy exchange. The workers completed the startup round trip. |
| deadlock | 6184991/1 REPLY → 6184992, 6184992/1 REPLY → 6184993, 6184993/1 SEND → 6184991. The same wait set occurred in two consecutive samples. |
| recovery | After reset, all three workers and the circular wait disappeared. |

Later captures produced by `scripts/capture-fixtures.cmd` use the explicit thread format with %p, record commands in timing metadata, and require a new destination. Synthetic unit cases are constructed inside the test modules only.

`demo-scheduled/` preserves all three phases of the first scheduling-aware run on the same target. These files include nine-digit PIDs and per-thread priority/policy codes. Its `runs.json` contains the eight completed repetitions before one invalid listing interrupted that batch. `final-runs.json` contains the ten successful subsequent repetitions using the final collector and native build. Each entry records the actual evidence and UTC recovery time.
