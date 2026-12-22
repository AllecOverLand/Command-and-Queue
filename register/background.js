/***************************************
 * background.js (Revised)
 ***************************************/
let ws;
let registerConfig = { Server_IP: '', RegisterID: '', User_Name: '' };
let queueData = [];
// Track local readiness
let isRegisterReady = false; // or pull from chrome.storage.local at startup

// Load config.txt
function loadConfig() {
  return fetch(chrome.runtime.getURL('config.txt'))
    .then((response) => response.text())
    .then((data) => {
      const configLines = data.split('\n');
      configLines.forEach((line) => {
        const [key, value] = line.split('=');
        if (key && value) {
          registerConfig[key.trim()] = value.trim();
        }
      });
    })
    .catch((err) => console.error('Failed to load config.txt:', err));
}

// Restore 'isRegisterReady' from chrome.storage.local
function loadReadyState() {
  return new Promise((resolve) => {
    chrome.storage.local.get(['isRegisterReady'], (result) => {
      if (typeof result.isRegisterReady === 'boolean') {
        isRegisterReady = result.isRegisterReady;
      }
      resolve();
    });
  });
}

// Save 'isRegisterReady' to chrome.storage.local
function saveReadyState(value) {
  chrome.storage.local.set({ isRegisterReady: value });
  isRegisterReady = value;
}

// Connect to the WebSocket server
function connectToServer() {
  ws = new WebSocket(registerConfig.Server_IP);

  ws.onopen = () => {
    console.log('Register extension: Connected to WebSocket server.');
    // Immediately initialize our register info
    ws.send(
      JSON.stringify({
        type: 'registerInitialization',
        registerId: registerConfig.RegisterID,
        userName: registerConfig.User_Name,
      })
    );
    // If we were "ready" before the disconnect, re-send 'registerReady'
    if (isRegisterReady) {
      ws.send(
        JSON.stringify({
          type: 'registerReady',
          registerId: registerConfig.RegisterID,
        })
      );
      console.log('Register extension: Re-sent registerReady because we were ready before disconnect.');
    }
  };

  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.type === 'queueUpdate') {
      queueData = message.data;
      chrome.runtime.sendMessage({ type: 'queueUpdated', queueData });
    }
  };

  ws.onclose = () => {
    console.error('Register extension: Connection lost. Retrying in 5s...');
    setTimeout(connectToServer, 5000);
  };

  ws.onerror = (error) => {
    console.error('Register extension: WebSocket error:', error.message);
    setTimeout(connectToServer, 5000);
  };
}

// Listen for messages from the popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === 'toggleReadySignal') {
    // Are we in the queue? => If yes, go unready. If no, go ready.
    const alreadyReady = queueData.some(
      (item) => item.register === registerConfig.RegisterID
    );
    if (!alreadyReady) {
      // We are about to become 'ready'
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'registerReady',
            registerId: registerConfig.RegisterID,
          })
        );
      }
      saveReadyState(true); // store locally
    } else {
      // We are about to become 'unready'
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'registerUnready',
            registerId: registerConfig.RegisterID,
          })
        );
      }
      saveReadyState(false); // store locally
    }
  } else if (request.type === 'updateUserName') {
    registerConfig.User_Name = request.newName;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: 'updateUserName',
          registerId: registerConfig.RegisterID,
          userName: registerConfig.User_Name,
        })
      );
    }
    // Update config.txt (optional, if you truly want to write to it)
    fetch(chrome.runtime.getURL('config.txt'), {
      method: 'PUT',
      body: `Server_IP=${registerConfig.Server_IP}\nRegisterID=${registerConfig.RegisterID}\nUser_Name=${registerConfig.User_Name}`,
    });
  } else if (request.type === 'getQueueState') {
    sendResponse({ queueData, registerConfig });
  }
});

// Initialize
loadConfig()
  .then(loadReadyState)
  .then(connectToServer)
  .catch((err) => console.error('Error initializing extension:', err));
