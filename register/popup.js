document.addEventListener('DOMContentLoaded', () => {
    const readyButton = document.getElementById('readyButton');
    const userNameInput = document.getElementById('userNameInput');
    const queueList = document.getElementById('queueList');

    // Listen for real-time "queueUpdated" messages from background.js
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      if (request.type === 'queueUpdated') {
        // We might not have registerConfig here, so let's do one of two things:
        // 1) Reuse the existing "refreshQueueState", or
        // 2) If we also pass registerConfig from background, just call updateQueueDisplay directly
        refreshQueueState();
      }
    });

    function updateQueueDisplay(queueData, config) {
        queueList.innerHTML = ''; // Clear the list

        const visibleQueue = queueData.slice(0, 3); // Top 3 in the queue
        visibleQueue.forEach((item) => {
            const li = document.createElement('li');
            li.textContent = `${item.register} (${item.color.toUpperCase()})`;
            li.style.color = item.color;
            queueList.appendChild(li);
        });

        // Update the Ready button color
        const isReady = queueData.some((item) => item.register === config.RegisterID);
        readyButton.style.backgroundColor = isReady ? 'green' : 'gray';
        readyButton.textContent = isReady ? 'Unready' : 'Ready';

        // Update username input field
        userNameInput.value = config.User_Name;
    }

    function refreshQueueState() {
        chrome.runtime.sendMessage({ type: 'getQueueState' }, (response) => {
            if (response && response.queueData && response.registerConfig) {
                updateQueueDisplay(response.queueData, response.registerConfig);
            }
        });
    }

    readyButton.addEventListener('click', () => {
        chrome.runtime.sendMessage({ type: 'toggleReadySignal' });
        // Instead of setTimeout, we can rely on the real-time 'queueUpdated' now
        // But you can keep it if you want a fallback
        setTimeout(refreshQueueState, 500);
    });

    userNameInput.addEventListener('change', () => {
        const newName = userNameInput.value.trim();
        if (newName) {
            chrome.runtime.sendMessage({ type: 'updateUserName', newName });
        }
    });

    // Initial load
    refreshQueueState();
});
