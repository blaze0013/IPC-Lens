# Frontend data map

All workspaces share the latest GET /api/snapshot result. The displayed inventory uses the length of processes and their thread lists. Channel identity uses PID plus CHID. IPC-blocked counts use SEND and REPLY waits. Condition and affected PID counts use persistent cycles and the union of their members. Pending cycles retain their evidence classification. The inspector uses raw_state, blocked, priority, policy, allowed_cpus and per-channel queues.

The overview chart retains one point per unique capture in browser memory, keyed by finish time and sequence. Collection duration is measured by the backend. Queue bars rank send + reply + pulse for each channel. Snapshot comparisons supply the event timeline. Pausing the view freezes browser updates while the backend continues collecting. Clearing history affects the current tab.

The demo controller uses GET /api/demo/status and the existing allowlisted start, trigger and reset POSTs. Only its returned PIDs identify the native workers. The graph takes all wait edges from the shared snapshot. Browser preferences store display options only.
