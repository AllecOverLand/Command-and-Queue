/**********************************************
 * Updated Server #2 (server.js)
 **********************************************/
const WebSocket = require('ws');
const express = require('express');
const http = require('http');
const sqlite3 = require('sqlite3').verbose();

const config = {
  numberOfRegisters: 10,
  serverPort: 8080,
};

// Set up SQLite database (stored in registers.db)
const db = new sqlite3.Database('./registers.db');

db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS registers (
      registerId TEXT PRIMARY KEY,
      userName TEXT,
      ipAddress TEXT
  )`);
});

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

// The in-memory queue; each element is { registerId, userName }
let queue = [];

// Track WebSocket connections by registerId (for Register clients)
// and an array for front desk or other non-Register connections.
const clients = {}; // Key: registerId -> WebSocket
let frontDeskClients = []; // For the front-desk connections

/**
 * Broadcast the entire queue (with color codes) to all clients.
 */
function broadcastQueue() {
  // Color logic: 1st = green, 2nd = yellow, 3rd = red, rest = blue
  const queueData = queue.map((reg, index) => {
    let color;
    if (index === 0) color = 'green';
    else if (index === 1) color = 'yellow';
    else if (index === 2) color = 'red';
    else color = 'blue';

    return {
      register: reg.registerId,
      name: reg.userName,
      color,
    };
  });

  // Send to all register clients
  Object.values(clients).forEach((wsClient) => {
    if (wsClient && wsClient.readyState === WebSocket.OPEN) {
      wsClient.send(JSON.stringify({ type: 'queueUpdate', data: queueData }));
    }
  });

  // Send to all front-desk clients
  frontDeskClients.forEach((wsClient) => {
    if (wsClient && wsClient.readyState === WebSocket.OPEN) {
      wsClient.send(JSON.stringify({ type: 'queueUpdate', data: queueData }));
    }
  });

  // Log state for debugging
  console.log('Current Queue State:');
  queue.forEach((reg, idx) => {
    console.log(
      `Queue ${idx + 1}: ${reg.registerId} (${reg.userName || 'NoName'})`
    );
  });
}

/**
 * Handle the initial register connection (store or update DB).
 */
function handleRegisterInitialization(data, ws, ipAddress) {
  const { registerId, userName } = data;

  // Upsert the register info into the DB
  db.run(
    `INSERT OR REPLACE INTO registers (registerId, userName, ipAddress)
     VALUES (?, ?, ?)`,
    [registerId, userName || registerId, ipAddress],
    (err) => {
      if (err) {
        console.error(`Database error for ${registerId}:`, err);
        return;
      }
      console.log(
        `Register Initialized: ${registerId} as "${userName}" from IP: ${ipAddress}`
      );
    }
  );

  // Store the WebSocket in the clients map
  clients[registerId] = ws;

  // If this register is already in the queue, remove it before re-init
  queue = queue.filter((reg) => reg.registerId !== registerId);
}

/**
 * Handle "registerReady" signal: add the register to the queue if not present.
 */
function handleRegisterReady(registerId) {
  // Fetch user info from DB
  db.get(
    `SELECT registerId, userName FROM registers WHERE registerId = ?`,
    [registerId],
    (err, row) => {
      if (err) {
        console.error(`Error fetching register data for ${registerId}:`, err);
        return;
      }
      if (!row) {
        console.error(`Register ${registerId} not found in DB.`);
        return;
      }

      // Check if register is already in the queue
      if (!queue.some((reg) => reg.registerId === registerId)) {
        queue.push({ registerId: row.registerId, userName: row.userName });
        console.log(`Register ${registerId} is READY`);
        broadcastQueue(); // notify all
      } else {
        console.log(`Register ${registerId} is already in the queue.`);
      }
    }
  );
}

/**
 * Handle "registerUnready": remove from the queue.
 */
function handleRegisterUnready(registerId) {
  // Remove this register from the queue
  queue = queue.filter((reg) => reg.registerId !== registerId);
  console.log(`Register ${registerId} is UNREADY`);
  broadcastQueue();
}

/**
 * Handle "removeRegister" from the Front Desk: also remove from the queue.
 */
function handleRemoveRegister(registerId) {
  queue = queue.filter((reg) => reg.registerId !== registerId);
  console.log(`Register ${registerId} removed by Front Desk.`);
  broadcastQueue();
}

/**
 * Handle updating a register's userName (from the Register extension).
 */
function handleUpdateUserName(data) {
  const { registerId, userName } = data;
  db.run(
    `UPDATE registers SET userName = ? WHERE registerId = ?`,
    [userName, registerId],
    (err) => {
      if (err) {
        console.error(`Database update error for ${registerId}:`, err);
        return;
      }
      // Update the in-memory queue if that register is in it
      for (let i = 0; i < queue.length; i++) {
        if (queue[i].registerId === registerId) {
          queue[i].userName = userName;
          break;
        }
      }
      console.log(`Register ${registerId} updated name to "${userName}"`);
      broadcastQueue();
    }
  );
}

/**
 * WebSocket connection handling
 */
wss.on('connection', (ws, req) => {
  const ipAddress = req.socket.remoteAddress || 'unknown';

  // Determine if this is a "Front Desk" or "Register" client based on messages
  // We won't know until we receive the first message, so let's do that logic inside `ws.on('message')`.
  let isFrontDesk = false;

  ws.on('message', (message) => {
    let data;
    try {
      data = JSON.parse(message);
    } catch {
      console.error('Invalid JSON message:', message);
      return;
    }

    switch (data.type) {
      /**
       * REGISTER EXTENSION EVENTS
       */
      case 'registerInitialization':
        // This is definitely a register extension
        isFrontDesk = false;
        handleRegisterInitialization(data, ws, ipAddress);
        break;

      case 'registerReady':
        handleRegisterReady(data.registerId);
        break;

      case 'registerUnready':
        handleRegisterUnready(data.registerId);
        break;

      case 'updateUserName':
        handleUpdateUserName(data);
        break;

      /**
       * FRONT DESK EVENTS
       */
      case 'removeRegister':
        // This indicates the front desk removing a register from the queue
        isFrontDesk = true;
        handleRemoveRegister(data.registerId);
        break;

      case 'requestQueueState':
        // Could come from either front desk or register
        // But if it’s front desk, store in frontDeskClients
        // Then immediately broadcast the current queue to that client only
        broadcastCurrentQueueToSingleClient(ws);
        break;

      /**
       * UNKNOWN EVENT
       */
      default:
        console.error(`Unknown message type: ${data.type}`);
        break;
    }
  });

  ws.on('close', () => {
    console.log(`Client at IP: ${ipAddress} disconnected.`);
    // Clean up from frontDeskClients if necessary
    frontDeskClients = frontDeskClients.filter((client) => client !== ws);

    // If it's a register client, we might remove it from the `clients` object
    // But we only know the registerId if they already did "registerInitialization".
    // So let's do a reverse lookup:
    for (const [regId, clientWs] of Object.entries(clients)) {
      if (clientWs === ws) {
        // This is the register that disconnected
        console.log(`Register ${regId} WebSocket closed`);
        delete clients[regId];
        break;
      }
    }
  });

  /**
   * Helper function: broadcast the queue to this single client.
   */
  function broadcastCurrentQueueToSingleClient(client) {
    // If the client is the front desk, store it
    if (!isFrontDesk) {
      // We check if it might be a first call from a front desk
      // Usually, "removeRegister" signals front desk usage
      // but "requestQueueState" might be the first front desk message.
      isFrontDesk = true;
      if (!frontDeskClients.includes(client)) {
        frontDeskClients.push(client);
      }
    }

    // Prepare color-coded queue data
    const queueData = queue.map((reg, index) => {
      let color;
      if (index === 0) color = 'green';
      else if (index === 1) color = 'yellow';
      else if (index === 2) color = 'red';
      else color = 'blue';

      return {
        register: reg.registerId,
        name: reg.userName,
        color,
      };
    });

    if (client.readyState === WebSocket.OPEN) {
      client.send(JSON.stringify({ type: 'queueUpdate', data: queueData }));
    }
  }
});

server.listen(config.serverPort, () => {
  console.log(`Server running on port ${config.serverPort}`);
});
