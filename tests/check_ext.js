const vm = require("vm"),
  fs = require("fs"),
  assert = require("node:assert/strict");
const key = JSON.parse(fs.readFileSync("ext/manifest.json", "utf8")).key;
const id = require("crypto")
  .createHash("sha256")
  .update(Buffer.from(key, "base64"))
  .digest("hex")
  .slice(0, 32)
  .replace(/./g, (x) => String.fromCharCode(97 + parseInt(x, 16)));
assert.equal(
  JSON.parse(fs.readFileSync("host.json", "utf8")).allowed_origins[0],
  "chrome-extension://" + id + "/",
);
(async () => {
  for (const ua of ["Chrome/125", "Chrome/125 Edg/125"]) {
    const app = ua.includes("Edg") ? "msedge" : "chrome";
    let focused = true,
      privateTab = false,
      called = 0,
      url = "https://www.example.org/private/page?search=hidden#hash",
      listener;
    let frames = [];
    const evt = { addListener: () => {} };
    const port = {
      onMessage: { addListener: (cb) => (listener = cb) },
      onDisconnect: evt,
      postMessage: (x) => frames.push(x),
    };
    const chrome = {
      runtime: { connectNative: () => port, onStartup: evt, onInstalled: evt },
      tabs: {
        onActivated: evt,
        query: async () => {
          called++;
          return [{ url, incognito: privateTab }];
        },
      },
      windows: {
        onFocusChanged: evt,
        getLastFocused: async () => ({ focused, incognito: privateTab }),
      },
    };
    vm.runInNewContext(fs.readFileSync("ext/site.js", "utf8"), {
      navigator: { userAgent: ua },
      chrome,
      URL,
      setInterval: () => {},
    });
    assert.deepEqual(frames, ["?" + app]);
    await listener("");
    assert.equal(called, 0);
    await listener(app);
    assert.equal(frames.at(-1), app + ":www.example.org");
    privateTab = true;
    await listener(app);
    assert.equal(called, 1);
    assert.equal(frames.at(-1), app + ":");
    privateTab = false;
    url = "file:///home/user/private.txt";
    await listener(app);
    assert.equal(frames.at(-1), app + ":");
    focused = false;
    const n = frames.length;
    await listener(app);
    assert.equal(frames.length, n);
    console.log(app, "OK");
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
