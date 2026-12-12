// Custom Next.js server + ws WebSocket server on one HTTP server.
// Pattern per aws/docs/nextjs/custom-server.md and aws/docs/nextjs/ws-library.md.
// NOT bundled by Next — must stay plain Node-22-compatible ESM.
import { createServer } from "node:http";
import { parse } from "node:url";
import next from "next";
import { WebSocketServer } from "ws";
import { getToken } from "next-auth/jwt";
import { handleVoiceConnection } from "./dist-server/voice-bridge.js";

const port = parseInt(process.env.PORT || "3000", 10);
const dev = process.env.NODE_ENV !== "production";
const app = next({ dev });
const handle = app.getRequestHandler();

// Validate the Auth.js session cookie carried on the same-origin WS upgrade request
// (spec §8). Cookie name/salt semantics per aws/docs/auth/authjs-v5-cognito.md.
// AUTH_DISABLED=1 / AUTH_WS_INSECURE_OK=1 permit unauthenticated upgrades for local
// dev only (ignored in production, matching auth.ts).
async function isAuthorizedUpgrade(request) {
  if (
    dev &&
    (process.env.AUTH_DISABLED === "1" || process.env.AUTH_WS_INSECURE_OK === "1")
  ) {
    return true;
  }
  if (!process.env.AUTH_SECRET) return false;
  // Viewer connects to CloudFront over HTTPS, so the browser holds the
  // __Secure- cookie even though CloudFront→ALB→task is plain HTTP.
  const secureCookie = process.env.AUTH_COOKIE_SECURE !== "false";
  try {
    const token = await getToken({
      req: { headers: { cookie: request.headers.cookie ?? "" } },
      secret: process.env.AUTH_SECRET,
      secureCookie,
    });
    return token !== null;
  } catch (err) {
    console.error("[upgrade] session validation error:", err);
    return false;
  }
}

// 30s server-initiated ping keeps CloudFront/ALB long-lived WS connections alive
// (ALB idle timeout will be raised, but keepalive is still required — CLAUDE.md §4).
const HEARTBEAT_INTERVAL_MS = 30_000;

app.prepare().then(() => {
  const server = createServer((req, res) => {
    const parsedUrl = parse(req.url, true);
    handle(req, res, parsedUrl);
  });

  const voiceWss = new WebSocketServer({ noServer: true });

  voiceWss.on("connection", (ws) => {
    ws.isAlive = true;
    ws.on("error", (err) => console.error("[ws/voice] socket error:", err));
    ws.on("pong", function heartbeat() {
      this.isAlive = true;
    });

    handleVoiceConnection(ws);
  });

  const heartbeat = setInterval(() => {
    for (const ws of voiceWss.clients) {
      if (ws.isAlive === false) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, HEARTBEAT_INTERVAL_MS);
  voiceWss.on("close", () => clearInterval(heartbeat));

  server.on("upgrade", (request, socket, head) => {
    const onSocketError = (err) => console.error("[upgrade] socket error:", err);
    socket.on("error", onSocketError);

    const { pathname } = new URL(request.url, `http://${request.headers.host}`);

    if (pathname === "/ws/voice") {
      isAuthorizedUpgrade(request).then((ok) => {
        if (!ok) {
          socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
          socket.destroy();
          return;
        }
        socket.removeListener("error", onSocketError);
        voiceWss.handleUpgrade(request, socket, head, (ws) => {
          voiceWss.emit("connection", ws, request);
        });
      });
    } else if (dev && pathname.startsWith("/_next")) {
      // Let Next.js handle its own dev HMR websocket. Next attaches its upgrade
      // listener to this same server during app.prepare(); destroying here would
      // break HMR, so simply do nothing and let Next's listener take it.
      socket.removeListener("error", onSocketError);
    } else {
      socket.destroy();
    }
  });

  server.listen(port, () => {
    console.log(
      `> Server listening at http://localhost:${port} as ${dev ? "development" : process.env.NODE_ENV}`
    );
  });
});
