// Set a cookie for localhost in the browser-act Chrome tab.
// Usage: node scripts/cdp-cookie.mjs <cdp-ws-url> <name> <value> [url]
const [cdpUrl, name, value, url = "http://localhost:3001/"] = process.argv.slice(2);
const ws = new WebSocket(cdpUrl);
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
  const page = (targets.targetInfos ?? []).find(
    (t) => t.type === "page" && t.url.includes("localhost:3001"),
  );
  if (!page) {
    console.log("no storefront page target");
    ws.close();
    return;
  }
  const attached = await call("Target.attachToTarget", { targetId: page.targetId, flatten: true });
  const sessionId = attached.sessionId;
  await call("Network.enable", {}, sessionId);
  const res = await call(
    "Network.setCookie",
    {
      name,
      value,
      url,
      path: "/",
      httpOnly: true,
      sameSite: "Lax",
      expires: Math.floor(Date.now() / 1000) + 86400,
    },
    sessionId,
  );
  console.log("setCookie:", JSON.stringify(res));
  ws.close();
};
ws.onerror = () => console.log("ws error");
