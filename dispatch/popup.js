document.addEventListener('DOMContentLoaded', () => {
  const queueList = document.getElementById('queueList');

  // Ask background for the initial queue
  chrome.runtime.sendMessage({ type: 'getQueueState' }, (response) => {
    if (response && response.queueData) {
      updateQueueDisplay(response.queueData);
    }
  });

  // Listen for real-time updates from background
  chrome.runtime.onMessage.addListener((request) => {
    if (request.type === 'queueUpdated') {
      updateQueueDisplay(request.queueData);
    }
  });

  // Renders the queue
  function updateQueueDisplay(queueData) {
    queueList.innerHTML = ''; // Clear existing

    queueData.forEach((item) => {
      const li = document.createElement('li');
      // Example label: "Register1 (Alice)"
      li.textContent = `${item.register} (${item.name})`;

      // Assign color class if recognized; else gray
      const color = item.color ? item.color.toLowerCase() : 'gray';
      li.classList.add(['green','yellow','red','blue'].includes(color) ? color : 'gray');

      // On click, set this register unready
      li.onclick = () => {
        chrome.runtime.sendMessage({
          type: 'unreadyRegister',
          registerId: item.register
        });
      };
      queueList.appendChild(li);
    });
  }
});
