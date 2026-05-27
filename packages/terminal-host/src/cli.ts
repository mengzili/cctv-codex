import { JsonlWatcher } from "./jsonl-watcher.js";
import { createNodePtySpawner } from "./pty.js";
import { SessionManager } from "./session-manager.js";
import { startTerminalHostServer } from "./server.js";

const port = Number(process.env.CCTV_HOST_PORT ?? 1978);
const spawner = await createNodePtySpawner();
const manager = new SessionManager(spawner);
const watcher = new JsonlWatcher({
  onSignal: (signal) => manager.applyJsonlSignal(signal)
});
await watcher.start();
const server = await startTerminalHostServer({ port, manager });

process.stdout.write(`Codex CCTV terminal host listening on ws://127.0.0.1:${server.port}\n`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    watcher.stop();
    await server.close();
    process.exit(0);
  });
}
