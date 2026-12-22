/** Process groups that must not outlive this server. */
const groups = new Set<number>();
let watching = false;

/** Ends the process group `pid` leads when this server exits. */
export function endWithServer(pid: number, exited: Promise<unknown>): void {
  if (!watching) {
    watching = true;
    process.once("exit", () => {
      for (const group of groups)
        try {
          process.kill(-group, "SIGTERM");
        } catch {}
    });
  }
  groups.add(pid);
  void exited.finally(() => groups.delete(pid));
}
