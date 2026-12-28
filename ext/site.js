// No browser history access. Only query the focused, regular tab when
// the desktop has explicitly enabled site accounting for this browser.
let port;
const browserName = /Edg\//.test(navigator.userAgent) ? "msedge" : "chrome";
function connect() {
  if (port) return;
  const p = chrome.runtime.connectNative("app.timecore.local");
  port = p;
  p.onDisconnect.addListener(() => {
    void chrome.runtime.lastError;
    if (port === p) port = null;
  });
  p.onMessage.addListener(async (name) => {
    if (name !== browserName || port !== p) return;
    let domain = "";
    try {
      const win = await chrome.windows.getLastFocused();
      if (!win.focused) return;
      if (!win.incognito) {
        const [tab] = await chrome.tabs.query({
          active: true,
          windowId: win.id,
        });
        if (!tab.incognito) {
          const url = new URL(tab.url);
          if (url.protocol === "http:" || url.protocol === "https:")
            domain = url.hostname;
        }
      }
    } catch {}
    if (port === p) p.postMessage(browserName + ":" + domain);
  });
  p.postMessage("?"+browserName);
}
function sample() {
  if (!port) connect();
  else port.postMessage("?"+browserName);
}
chrome.tabs.onActivated.addListener(sample);
chrome.windows.onFocusChanged.addListener(sample);
chrome.runtime.onStartup.addListener(connect);
chrome.runtime.onInstalled.addListener(connect);
setInterval(sample, 1000);
connect();
