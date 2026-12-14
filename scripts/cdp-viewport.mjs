// Emulate a viewport in the browser-act Chrome tab that shows the given URL part.
// Usage: node scripts/cdp-viewport.mjs <cdp-ws-url> <width> <height> [mobile] [urlPart]
const [url, width, height, mobile, urlPart = "localhost:3001"] = process.argv.slice(2);
if (!url) throw new Error("pass the cdp websocket url");

const ws = new WebSocket(url);
let nextId = 1;
const pending = new Map();

function call(method, params = {}, sessionId) {
  const id = nextId++;
  const payload = { id, method, params };
  if (sessionId) payload.sessionId = sessionId;
  ws.send(JSON.stringify(payload));
  return new Promise((resolve) => pending.set(id, resolve));
}

ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg.result ?? msg.error);
    pending.delete(msg.id);
  }
};

ws.onopen = async () => {
  const targets = await call("Target.getTargets");
  const pages = (targets.targetInfos ?? []).filter((t) => t.type === "page");
  const page = pages.find((t) => t.url.includes(urlPart));
  if (!page) {
    console.log("no page with", urlPart, "| pages:", pages.map((p) => p.url).join(", "));
    ws.close();
    return;
  }
  const attached = await call("Target.attachToTarget", { targetId: page.targetId, flatten: true });
  const sessionId = attached.sessionId;
  await call("Emulation.setDeviceMetricsOverride", {
    width: Number(width),
    height: Number(height),
    deviceScaleFactor: 1,
    mobile: mobile !== "false",
    screenWidth: Number(width),
    screenHeight: Number(height),
  }, sessionId);
  const size = await call("Runtime.evaluate", {
    expression: "window.innerWidth + 'x' + window.innerHeight",
    returnByValue: true,
  }, sessionId);
  console.log("page:", page.url, "| size now:", size.result?.value);
  ws.close();
};
ws.onerror = () => console.log("ws error");
