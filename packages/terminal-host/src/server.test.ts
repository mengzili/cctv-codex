import { WebSocket } from "ws";
import { describe, expect, it } from "vitest";
import type { PtyProcess } from "./pty.js";
import { SessionManager } from "./session-manager.js";
import { startTerminalHostServer } from "./server.js";

class FakePty implements PtyProcess {
  readonly pid = 1;
  writes: string[] = [];
  private dataListeners: Array<(data: string) => void> = [];
  private exitListeners: Array<(event: { exitCode: number }) => void> = [];
  write(data: string): void {
    this.writes.push(data);
  }
  resize(): void {}
  kill(): void {
    this.exitListeners.forEach((listener) => listener({ exitCode: 0 }));
  }
  onData(listener: (data: string) => void): void {
    this.dataListeners.push(listener);
  }
  onExit(listener: (event: { exitCode: number }) => void): void {
    this.exitListeners.push(listener);
  }
  emitData(data: string): void {
    this.dataListeners.forEach((listener) => listener(data));
  }
}

describe("terminal host WebSocket server", () => {
  it("handles create and input messages over WebSocket", async () => {
    const fake = new FakePty();
    const manager = new SessionManager({ spawn: () => fake });
    const server = await startTerminalHostServer({ port: 0, manager, hostId: "test-host" });
    const socket = new WebSocket(`ws://127.0.0.1:${server.port}`);
    const messages: Array<{ type: string; sessionId?: string }> = [];
    socket.on("message", (raw) => messages.push(JSON.parse(raw.toString())));

    await new Promise<void>((resolve, reject) => {
      socket.on("open", resolve);
      socket.on("error", reject);
    });

    await waitFor(() => messages.some((message) => message.type === "hello"));

    socket.send(
      JSON.stringify({
        type: "session.create",
        requestId: "request-1",
        workspace: "C:\\codes\\demo"
      })
    );
    await waitFor(() => messages.some((message) => message.type === "session.created"));
    const created = messages.find((message) => message.type === "session.created");
    socket.send(JSON.stringify({ type: "session.input", sessionId: created?.sessionId, data: "x" }));
    await waitFor(() => fake.writes.length === 1);

    expect(fake.writes).toEqual(["x"]);
    socket.close();
    await server.close();
  });

  it("broadcasts feed removal after stop", async () => {
    const fake = new FakePty();
    const manager = new SessionManager({ spawn: () => fake });
    const server = await startTerminalHostServer({ port: 0, manager, hostId: "test-host" });
    const socket = new WebSocket(`ws://127.0.0.1:${server.port}`);
    const messages: Array<{ type: string; sessionId?: string; feedId?: string }> = [];
    socket.on("message", (raw) => messages.push(JSON.parse(raw.toString())));

    await new Promise<void>((resolve, reject) => {
      socket.on("open", resolve);
      socket.on("error", reject);
    });

    socket.send(
      JSON.stringify({
        type: "session.create",
        requestId: "request-2",
        workspace: "C:\\codes\\demo"
      })
    );
    await waitFor(() => messages.some((message) => message.type === "session.created"));
    const created = messages.find((message) => message.type === "session.created");
    socket.send(JSON.stringify({ type: "session.stop", sessionId: created?.sessionId }));
    await waitFor(() => messages.some((message) => message.type === "feed.removed" && message.feedId === created?.feedId));

    socket.close();
    await server.close();
  });
});

async function waitFor(assertion: () => boolean): Promise<void> {
  const started = Date.now();
  while (!assertion()) {
    if (Date.now() - started > 2000) {
      throw new Error("Timed out waiting for assertion");
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}
