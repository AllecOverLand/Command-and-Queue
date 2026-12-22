# Command and Queue

A front desk needs to know which cashier is ready for the next customer. This prototype uses two Chrome extensions and a Node.js WebSocket server to share a live queue across registers.

## How a handoff works

1. A cashier selects **Ready** in the [register extension](register/). The server adds the register to the queue once.
2. The [front desk extension](dispatch/) displays registers in readiness order. Green marks the first, yellow the second, red the third and blue the rest.
3. The front desk selects a register to send a customer. The server removes that register and broadcasts the new queue. A cashier can also withdraw by selecting **Unready**.

The [server](Beta%20V1/Server/server.js) stores register IDs, names and IP addresses in SQLite. Queue order is held in memory and resets on restart.

## Try a local handoff

Use a test machine on an isolated network. The prototype uses unencrypted WebSockets without authentication. The server may listen on multiple network interfaces. Keep port 8080 off the public internet.

From the repository root, start the server with Node.js and npm installed.

```powershell
cd "Beta V1/Server"
npm install --no-save express ws sqlite3
node server.js
```

In Chrome, open `chrome://extensions`, enable Developer mode and use **Load unpacked** twice. Select the top-level `dispatch` and `register` folders separately. Both point to `ws://127.0.0.1:8080` by default.

Open the register popup and select **Ready**. Open the front desk window and look for a green entry. Click it and check that it leaves the queue. If the list stays empty, compare the server console with the two extension service worker logs.

## Multiple stations

Give each register its own `RegisterID` and a test `User_Name` in [register/config.txt](register/config.txt). Set `Server_IP` there and `serverIp` in [dispatch/background.js](dispatch/background.js) to the same trusted host. Reload the extensions after configuration changes.

Use sample names for demos. Keep the generated `registers.db` and site-specific settings out of commits.
