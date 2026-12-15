# QNX integration

Use the existing Windows-native QEMU guest when it is running. On a configured host with the VM stopped, run `powershell -File scripts\start-qnx.ps1` from CMD. The script checks for an existing QEMU process, uses the supplied disk and IFS with TCG, four cores, 4096 MiB and the tested virtio network device, and keeps the serial console in its terminal.

Verify SSH with `ssh -m hmac-sha2-256 -p 2222 qnxuser@127.0.0.1`. Verify any new key fingerprint independently at the VM console. Configure .env as described in the README. Remote root login is unnecessary.

At the guest shell, the following commands reproduce the baseline and live collector formats.

```sh
uname -n
sudo -n pidin info
sudo -n pidin threads
sudo -n pidin -F '%a %b %28n %h %p %J %B %i'
sudo -n pidin channels
```

Both the shorthand and explicit thread formats were exercised on the running 8.0.0 target. The live collector includes %p for scheduling priority and policy and %i for the CPU runmask. The inspector lists the zero-based CPU numbers allowed for each thread. The system samples use the C locale. A channel record begins beneath its PID and carries hexadecimal CHID, flags and four queue lengths. The channel table is keyed by PID plus CHID.

The SDK launcher initializes QNX_HOST and QNX_TARGET. The build uses `qcc -Vgcc_ntox86_64 -Wall -Wextra -Werror -O2`. Deployment copies the single executable over SCP to a temporary filename and renames the finished upload. It uses the same verified account and known hosts as the application.

To operate the workload directly from the guest shell:

```sh
cd "$HOME/ipc-lens"
./lens-demo status
./lens-demo start
./lens-demo trigger
sudo -n pidin threads
./lens-demo reset
```

A normal start reports the three worker PIDs in A, B, C order. Compare them to actual `pidin` rows. Operation errors are visible on stderr. A startup failure can indicate insufficient channel privileges on a custom QNX image. The supplied guest successfully completed ordinary user startup and reset. The collector uses noninteractive sudo only for monitoring.

Fixture captures contain process names, IDs, thread names, memory figures and kernel-reported blocking values. Review before sharing recordings or new fixture sets from other systems. SDK binaries, license data, private keys, guest images and compiled demo binaries are excluded from this repository.
