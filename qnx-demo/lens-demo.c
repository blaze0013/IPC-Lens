/* Three single-threaded children, supervised by their own parent. Run in
 * the private deployment directory. Only the parent signals its children. */
#include <sys/neutrino.h>
#include <sys/netmgr.h>
#include <sys/stat.h>
#include <sys/wait.h>
#include <errno.h>
#include <fcntl.h>
#include <poll.h>
#include <pthread.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

enum { N = 3, NORMAL = 1, TRIGGER = 2 };
typedef struct { pid_t pid; int chid; } Endpoint;
typedef struct { int down[2], up[2]; pid_t pid; } Worker;
static Worker workers[N];
static volatile sig_atomic_t stopping;

static void interrupted(int sig) { (void)sig; stopping = 1; }

static int transfer(int fd, void *data, size_t size, int writing) {
    char *p = data;
    while (size) {
        ssize_t n = writing ? write(fd, p, size) : read(fd, p, size);
        if (n < 0 && errno == EINTR && !stopping) continue;
        if (n <= 0) return -1;
        p += n;
        size -= (size_t)n;
    }
    return 0;
}

static int ready_read(int fd, void *out, size_t size, int timeout) {
    struct pollfd p = { .fd = fd, .events = POLLIN };
    return poll(&p, 1, timeout) == 1 && (p.revents & POLLIN)
        ? transfer(fd, out, size, 0) : -1;
}

static int worker(int role, int control, int report) {
    const char *names[N] = {"lens-A", "lens-B", "lens-C"};
    pthread_setname_np(pthread_self(), names[role]);
    int chid = ChannelCreate(0);
    Endpoint self = {getpid(), chid}, peer;
    if (chid < 0 || transfer(report, &self, sizeof self, 1) ||
        transfer(control, &peer, sizeof peer, 0)) return 1;
    int coid = ConnectAttach(ND_LOCAL_NODE, peer.pid, peer.chid, _NTO_SIDE_CHANNEL, 0);
    if (coid < 0) return 1;
    int ack = 1;
    if (transfer(report, &ack, sizeof ack, 1)) return 1;
    for (;;) {
        union { int mode; struct _pulse pulse; } msg;
        int rcvid = -1;
        if (role == 0) {
            if (transfer(control, &msg.mode, sizeof msg.mode, 0)) break;
        } else {
            rcvid = MsgReceive(chid, &msg, sizeof msg, NULL);
            if (rcvid == 0) continue;
            if (rcvid < 0) break;
        }
        if (role != 2 || msg.mode == TRIGGER) {
            if (MsgSend(coid, &msg.mode, sizeof msg.mode, NULL, 0) < 0) break;
        } else {
            delay(250); /* Make a healthy, outstanding reply observable. */
        }
        if (role == 0) {
            if (transfer(report, &ack, sizeof ack, 1)) break;
        } else if (MsgReply(rcvid, 0, NULL, 0) < 0) break;
    }
    ConnectDetach(coid);
    ChannelDestroy(chid);
    return 1;
}

/* POSIX process locks are released by the kernel even after abnormal exit. */
static int acquire(const char *path) {
    int fd = open(path, O_CREAT | O_RDWR, 0600);
    struct flock lk = {.l_type = F_WRLCK, .l_whence = SEEK_SET};
    if (fd >= 0 && fcntl(fd, F_SETLK, &lk) == 0) return fd;
    if (fd >= 0) close(fd);
    return -1;
}

static int publish(const char *state) {
    FILE *f = fopen(".state-new", "w");
    if (!f) return -1;
    fprintf(f, "%s %d %d %d\n", state, workers[0].pid, workers[1].pid, workers[2].pid);
    if (fclose(f)) return -1;
    return rename(".state-new", ".state");
}

static int show_state(void) {
    char line[128];
    FILE *f = fopen(".state", "r");
    if (!f) return 1;
    int ok = fgets(line, sizeof line, f) != NULL;
    fclose(f);
    if (ok) fputs(line, stdout);
    return !ok;
}

static int initialize(int notify, int lockfd) {
    Endpoint endpoints[N];
    int ack;
    for (int i = 0; i < N; ++i)
        if (pipe(workers[i].down) || pipe(workers[i].up)) return -1;
    for (int i = 0; i < N; ++i) {
        pid_t pid = fork();
        if (pid == 0) {
            signal(SIGTERM, SIG_DFL);
            close(notify);
            close(lockfd);
            for (int j = 0; j < N; ++j) {
                close(workers[j].down[1]);
                close(workers[j].up[0]);
                if (j != i) { close(workers[j].down[0]); close(workers[j].up[1]); }
            }
            _exit(worker(i, workers[i].down[0], workers[i].up[1]));
        }
        if (pid < 0) return -1;
        workers[i].pid = pid;
    }
    for (int i = 0; i < N; ++i) {
        close(workers[i].down[0]);
        close(workers[i].up[1]);
        if (ready_read(workers[i].up[0], &endpoints[i], sizeof(Endpoint), 3000)) return -1;
    }
    for (int i = 0; i < N; ++i)
        if (transfer(workers[i].down[1], &endpoints[(i + 1) % N], sizeof(Endpoint), 1)) return -1;
    for (int i = 0; i < N; ++i)
        if (ready_read(workers[i].up[0], &ack, sizeof ack, 3000)) return -1;

    int mode = NORMAL;
    if (transfer(workers[0].down[1], &mode, sizeof mode, 1) ||
        ready_read(workers[0].up[0], &ack, sizeof ack, 3000)) return -1;
    return publish("normal");
}

static int supervise(int notify) {
    if (setsid() < 0) return 1;
    int nullfd = open("/dev/null", O_RDWR);
    if (nullfd < 0) return 1;
    for (int i = 0; i < 3; ++i) if (dup2(nullfd, i) < 0) return 1;
    if (nullfd > 2) close(nullfd);
    signal(SIGPIPE, SIG_IGN);
    signal(SIGTERM, interrupted);
    signal(SIGINT, interrupted);
    int lockfd = acquire(".supervisor-lock");
    if (lockfd < 0) return 1;
    unlink(".trigger");
    unlink(".stop");
    int result = initialize(notify, lockfd);
    transfer(notify, &result, sizeof result, 1);
    close(notify);
    int triggered = 0;
    while (!result && !stopping && access(".stop", F_OK) != 0) {
        for (int i = 0; i < N; ++i) {
            if (waitpid(workers[i].pid, NULL, WNOHANG) == workers[i].pid) {
                workers[i].pid = 0;
                result = 1;
            }
        }
        if (result) break;
        if (triggered) { delay(40); continue; }
        int mode = access(".trigger", F_OK) == 0 ? TRIGGER : NORMAL;
        if (transfer(workers[0].down[1], &mode, sizeof mode, 1)) break;
        if (mode == TRIGGER) {
            triggered = 1;
            result = publish("triggered");
        } else {
            int ack;
            result = ready_read(workers[0].up[0], &ack, sizeof ack, 3000);
        }
    }
    /* An unreaped child's PID cannot be reused. Never read kill targets from disk. */
    for (int i = 0; i < N; ++i)
        if (workers[i].pid > 0) kill(workers[i].pid, SIGKILL);
    for (int i = 0; i < N; ++i)
        if (workers[i].pid > 0) waitpid(workers[i].pid, NULL, 0);
    unlink(".state");
    unlink(".stop");
    unlink(".trigger");
    close(lockfd);
    return result != 0;
}

static int running(void) {
    int fd = open(".supervisor-lock", O_RDONLY);
    if (fd < 0) return errno == ENOENT ? 0 : -1;
    struct flock lk = {.l_type = F_WRLCK, .l_whence = SEEK_SET};
    int result = fcntl(fd, F_GETLK, &lk);
    close(fd);
    return result < 0 ? -1 : lk.l_type != F_UNLCK;
}

int main(int argc, char **argv) {
    if (argc != 2) return 2;
    umask(077);
    const char *action = argv[1];
    if (strcmp(action, "status") == 0) {
        int active = running();
        if (active < 0) return 1;
        if (!active) { puts("stopped"); return 0; }
        return show_state();
    }
    int ctl = acquire(".control-lock");
    if (ctl < 0) { fputs("Controller busy\n", stderr); return 1; }
    int active = running();
    if (active < 0) return 1;
    if (strcmp(action, "start") == 0) {
        if (active) return show_state();
        int ack[2], result = -1;
        if (pipe(ack)) return 1;
        pid_t daemon = fork();
        if (daemon < 0) return 1;
        if (!daemon) { close(ctl); close(ack[0]); _exit(supervise(ack[1])); }
        close(ack[1]);
        if (ready_read(ack[0], &result, sizeof result, 8000) || result) {
            fputs("Could not initialize QNX channels, connections or normal exchange\n", stderr);
            return 1;
        }
        return show_state();
    }
    int reset = strcmp(action, "reset") == 0;
    if (!reset && strcmp(action, "trigger")) return 2;
    if (!active) {
        if (reset) { puts("stopped"); return 0; }
        fputs("Start the demo first\n", stderr);
        return 1;
    }
    int marker = open(reset ? ".stop" : ".trigger", O_CREAT | O_WRONLY, 0600);
    if (marker < 0) return 1;
    close(marker);
    for (int i = 0; i < 100; ++i) {
        if (reset && !running()) { puts("stopped"); return 0; }
        if (!reset) {
            FILE *f = fopen(".state", "r");
            char state[16] = "";
            if (f) { (void)fscanf(f, "%15s", state); fclose(f); }
            if (strcmp(state, "triggered") == 0) return show_state();
        }
        delay(40);
    }
    fputs("Controller did not acknowledge the operation\n", stderr);
    return 1;
}
