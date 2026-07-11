# ws — WebSocket library usage (server-side)

- Source: https://github.com/websockets/ws/blob/master/README.md
- Saved: 2026-07-11
- Applies to pinned version: ws@8.21.0

## Sharing one HTTP server via `noServer` + manual upgrade routing

This is the pattern we use in `server.js`: Next.js owns the HTTP server; we intercept
the `upgrade` event and route `/ws/voice` to our WebSocketServer, destroying any other
upgrade path.

```js
import { createServer } from 'http';
import { WebSocketServer } from 'ws';

const server = createServer();
const wss1 = new WebSocketServer({ noServer: true });

server.on('upgrade', function upgrade(request, socket, head) {
  const { pathname } = new URL(request.url, 'wss://base.url');

  if (pathname === '/foo') {
    wss1.handleUpgrade(request, socket, head, function done(ws) {
      wss1.emit('connection', ws, request);
    });
  } else {
    socket.destroy();
  }
});

server.listen(8080);
```

## Client authentication during upgrade (used later for Auth.js session check)

```js
server.on('upgrade', function upgrade(request, socket, head) {
  socket.on('error', onSocketError);

  authenticate(request, function next(err, client) {
    if (err || !client) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    socket.removeListener('error', onSocketError);

    wss.handleUpgrade(request, socket, head, function done(ws) {
      wss.emit('connection', ws, request, client);
    });
  });
});
```

Note: reject with an HTTP response written directly to the socket before destroy —
the spec requires 403 for invalid sessions; use `HTTP/1.1 403 Forbidden\r\n\r\n`.

## Server-side heartbeat (ping/pong keepalive — required by CLAUDE.md §4)

```js
function heartbeat() {
  this.isAlive = true;
}

wss.on('connection', function connection(ws) {
  ws.isAlive = true;
  ws.on('error', console.error);
  ws.on('pong', heartbeat);
});

const interval = setInterval(function ping() {
  wss.clients.forEach(function each(ws) {
    if (ws.isAlive === false) return ws.terminate();

    ws.isAlive = false;
    ws.ping();
  });
}, 30000);

wss.on('close', function close() {
  clearInterval(interval);
});
```

- Pong messages are automatically sent in response to ping messages as required by
  the spec (both by `ws` and by browsers), so browser clients need no extra code.
- Binary frames: `ws.send(typedArrayOrBuffer)` sends binary; strings send text frames.
