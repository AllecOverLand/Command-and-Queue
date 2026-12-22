/********************************************
 * background.js (Front Desk Service Worker)
 ********************************************/
let ws;
let queueData = [];
let frontDeskWindowId = null;

// Example: connect to server
function connectToServer() {
  const serverIp = 'ws://127.0.0.1:8080'; // or read from config if needed
  ws = new WebSocket(serverIp);

  ws.onopen = () => {
    console.log('Front Desk: Connected to server.');
    // Request initial queue
    ws.send(JSON.stringify({ type: 'requestQueueState' }));
  };

  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.type === 'queueUpdate') {
      queueData = message.data;
      // Notify open popup of changes
      chrome.runtime.sendMessage({ type: 'queueUpdated', queueData });
    }
  };

  ws.onclose = () => {
    console.error('Front Desk: Disconnected. Retrying in 5s...');
    setTimeout(connectToServer, 5000);
  };

  ws.onerror = (error) => {
    console.error('Front Desk: WS error:', error.message);
    setTimeout(connectToServer, 5000);
  };
}

// Listen for messages from the popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === 'getQueueState') {
    // Return the current queue
    sendResponse({ queueData });
  } else if (request.type === 'unreadyRegister') {
    // The user clicked a register to set it unready
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: 'registerUnready',
        registerId: request.registerId
      }));
    }
  }
  return true; // Needed if we send an async response
});

/**
 * Opens or refocuses the Front Desk window.
 */
function openFrontDeskWindow() {
  // If already open, just refocus
  if (frontDeskWindowId) {
    chrome.windows.update(frontDeskWindowId, { focused: true });
    return;
  }
  // Otherwise, create a new popup window
  chrome.windows.create(
    {
      url: 'popup.html',  // The HTML file containing your queue UI
      type: 'popup',      // "popup" or "panel" in some browsers
      width: 600,
      height: 800
    },
    (win) => {
      frontDeskWindowId = win.id;
    }
  );
}

// Clean up if the user closes the window
chrome.windows.onRemoved.addListener((windowId) => {
  if (windowId === frontDeskWindowId) {
    frontDeskWindowId = null;
  }
});

// When the user clicks your extension icon, open (or focus) the queue window
chrome.action.onClicked.addListener(() => {
  openFrontDeskWindow();
});

// Start
connectToServer();
