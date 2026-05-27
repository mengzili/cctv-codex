import { createServer, type Server } from "node:http";
import { WebSocketServer, type WebSocket } from "ws";
import { encodeHostMessage, parseUiMessage, type HostToUiMessage } from "@cctv/protocol";
import type { SessionManager } from "./session-manager.js";

export interface TerminalHostServer {
  port: number;
  close: () => Promise<void>;
}

export async function startTerminalHostServer(options: {
  port: number;
  manager: SessionManager;
  hostId?: string;
}): Promise<TerminalHostServer> {
  const httpServer = createServer();
  const wsServer = new WebSocketServer({ server: httpServer });
  const sockets = new Set<WebSocket>();

  const broadcast = (message: HostToUiMessage) => {
    const encoded = encodeHostMessage(message);
    for (const socket of sockets) {
      if (socket.readyState === socket.OPEN) {
        socket.send(encoded);
      }
    }
  };

  options.manager.on("frame", (frame) => broadcast({ type: "terminal.frame", frame }));
  options.manager.on("summary", (summary) => broadcast({ type: "feed.summary", summary }));
  options.manager.on("removed", ({ feedId }) => broadcast({ type: "feed.removed", feedId }));

  wsServer.on("connection", (socket) => {
    sockets.add(socket);
    socket.send(
      encodeHostMessage({
        type: "hello",
        hostId: options.hostId ?? "cctv-terminal-host",
        protocolVersion: 1
      })
    );

    for (const summary of options.manager.listSummaries()) {
      socket.send(encodeHostMessage({ type: "feed.summary", summary }));
    }

    socket.on("message", (raw) => {
      try {
        const message = parseUiMessage(raw.toString());
        if (message.type === "session.create") {
          const created = options.manager.createSession(message);
          socket.send(
            encodeHostMessage({
              type: "session.created",
              requestId: message.requestId,
              sessionId: created.sessionId,
              feedId: created.feedId
            })
          );
        } else if (message.type === "session.resize") {
          options.manager.resize(message.sessionId, message.cols, message.rows);
        } else if (message.type === "session.input") {
          options.manager.input(message.sessionId, message.data);
        } else if (message.type === "session.stop") {
          options.manager.stop(message.sessionId);
        } else if (message.type === "feed.focus") {
          // Focus is UI-local for now; accepting it keeps the protocol explicit.
        }
      } catch (error) {
        socket.send(
          encodeHostMessage({
            type: "session.error",
            message: error instanceof Error ? error.message : "Unknown host error"
          })
        );
      }
    });

    socket.on("close", () => {
      sockets.delete(socket);
    });
  });

  await new Promise<void>((resolve) => httpServer.listen(options.port, resolve));
  const address = httpServer.address();
  const port = typeof address === "object" && address ? address.port : options.port;

  return {
    port,
    close: () => closeAll(httpServer, wsServer)
  };
}

async function closeAll(httpServer: Server, wsServer: WebSocketServer): Promise<void> {
  for (const client of wsServer.clients) {
    client.close();
  }
  await new Promise<void>((resolve, reject) => {
    wsServer.close((error) => (error ? reject(error) : resolve()));
  });
  await new Promise<void>((resolve, reject) => {
    httpServer.close((error) => (error ? reject(error) : resolve()));
  });
}
