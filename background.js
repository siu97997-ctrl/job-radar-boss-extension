chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  if (reason === "install") {
    await chrome.runtime.openOptionsPage();
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "OPEN_LIBRARY") {
    chrome.runtime.openOptionsPage();
    sendResponse({ ok: true });
    return;
  }
  if (message?.type === "ACTIVE_JOB_CHANGED") {
    chrome.runtime.sendMessage({
      type: "PAGE_JOB_CHANGED",
      tabId: sender.tab?.id,
      url: message.url
    }).catch(() => {});
  }
});
