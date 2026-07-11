// Mint a genuine Auth.js session JWT (same encode path Auth.js uses) and verify the
// WS upgrade accepts it. Run server with AUTH_WS_INSECURE_OK=0, AUTH_COOKIE_SECURE=false.
import { encode } from "@auth/core/jwt";
import WebSocket from "ws";

const secret = process.env.AUTH_SECRET; // must match the AUTH_SECRET the server runs with
if (!secret) {
  console.error("set AUTH_SECRET to the value in .env.local");
  process.exit(1);
}
const cookieName = "authjs.session-token"; // non-secure name; salt = cookie name

const jwt = await encode({
  token: { sub: "test-user", email: "test@example.com", role: "user" },
  secret,
  salt: cookieName,
  maxAge: 3600,
});

const ws = new WebSocket("ws://localhost:3000/ws/voice", {
  headers: { cookie: `${cookieName}=${jwt}` },
});
const timer = setTimeout(() => {
  console.log("TIMEOUT");
  process.exit(1);
}, 8000);

ws.on("open", () => {
  clearTimeout(timer);
  console.log("PASS - valid session cookie accepted");
  ws.close();
  process.exit(0);
});
ws.on("unexpected-response", (_req, res) => {
  clearTimeout(timer);
  console.log(`FAIL - rejected with HTTP ${res.statusCode}`);
  process.exit(1);
});
ws.on("error", (e) => {
  console.log("WS ERROR", e.message);
});
