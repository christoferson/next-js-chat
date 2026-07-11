// Verify WS upgrade auth gating. Usage: node scripts/ws-auth-test.mjs expect-open|expect-403
import WebSocket from "ws";

const expectation = process.argv[2];
const ws = new WebSocket("ws://localhost:3000/ws/voice");
const timer = setTimeout(() => {
  console.log("TIMEOUT");
  process.exit(1);
}, 8000);

ws.on("open", () => {
  clearTimeout(timer);
  console.log("upgrade accepted");
  ws.close();
  process.exit(expectation === "expect-open" ? 0 : 1);
});
ws.on("unexpected-response", (_req, res) => {
  clearTimeout(timer);
  console.log(`upgrade rejected with HTTP ${res.statusCode}`);
  process.exit(expectation === "expect-403" && res.statusCode === 403 ? 0 : 1);
});
ws.on("error", (e) => {
  // unexpected-response fires first for 403; other errors are failures
  if (!e.message.includes("403")) {
    console.log("WS ERROR", e.message);
    process.exit(1);
  }
});
