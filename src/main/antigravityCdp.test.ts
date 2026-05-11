import assert from "node:assert/strict";
import test from "node:test";
import { buildCdpJsonUrl, selectBestCdpTarget } from "./antigravityCdp.js";

test("buildCdpJsonUrl uses localhost CDP endpoint by default", () => {
  assert.equal(buildCdpJsonUrl({ host: "127.0.0.1", port: 9000 }), "http://127.0.0.1:9000/json");
});

test("selectBestCdpTarget prefers a target matching the configured hint", () => {
  const target = selectBestCdpTarget(
    [
      {
        id: "one",
        type: "page",
        title: "Settings",
        url: "app://antigravity/settings",
        webSocketDebuggerUrl: "ws://127.0.0.1:9000/devtools/page/one"
      },
      {
        id: "two",
        type: "page",
        title: "Cascade Chat",
        url: "app://antigravity/cascade",
        webSocketDebuggerUrl: "ws://127.0.0.1:9000/devtools/page/two"
      }
    ],
    "cascade"
  );

  assert.equal(target?.id, "two");
});

test("selectBestCdpTarget ignores targets without a websocket debugger URL", () => {
  const target = selectBestCdpTarget(
    [
      {
        id: "missing-socket",
        type: "page",
        title: "Antigravity Chat",
        url: "app://antigravity/chat"
      },
      {
        id: "socket",
        type: "page",
        title: "Background",
        url: "app://antigravity/background",
        webSocketDebuggerUrl: "ws://127.0.0.1:9000/devtools/page/socket"
      }
    ],
    "chat"
  );

  assert.equal(target?.id, "socket");
});
