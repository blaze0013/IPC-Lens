$ErrorActionPreference = 'Stop'
$guest = 'D:\QNX-VM\qemu'
if (Get-Process qemu-system-x86_64 -ErrorAction SilentlyContinue) {
    Write-Output 'QEMU is already running. Check the existing guest on port 2222.'
    return
}
Push-Location $guest
try {
    & 'C:\Program Files\qemu\qemu-system-x86_64.exe' -accel tcg -cpu max -smp 4 -m 4096 -drive 'file=output/disk-qemu.vmdk,format=vmdk,if=ide,id=drv0' -kernel output/ifs.bin -netdev 'user,id=net0,hostfwd=tcp:127.0.0.1:2222-:22' -device 'virtio-net-pci,netdev=net0,mac=52:54:00:cf:bf:ed' -device virtio-rng-pci -device virtio-vga -display none -serial mon:stdio
} finally {
    Pop-Location
}
