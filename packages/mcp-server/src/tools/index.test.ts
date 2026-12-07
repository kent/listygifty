import assert from "node:assert/strict";
import test from "node:test";
import { ApiClient } from "../client.js";
import { allTools, handleToolCall, toolGroups, toolHandlerRegistry } from "./index.js";

test("every advertised tool has exactly its owning module handler", () => {
  const advertisedNames = allTools.map((tool) => tool.name);
  assert.equal(new Set(advertisedNames).size, advertisedNames.length);
  assert.equal(toolHandlerRegistry.size, advertisedNames.length);

  for (const [tools, handler] of toolGroups) {
    for (const tool of tools) {
      assert.equal(toolHandlerRegistry.get(tool.name), handler, tool.name);
    }
  }
});

test("invalid tool arguments cannot reach the API", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response("{}"));
  const client = new ApiClient({ baseUrl: "https://example.com", apiKey: "test-key" });
  for (const [name, args] of [
    ["niftygifty_get_gift", { gift_id: "../people" }],
    ["niftygifty_delete_gift", {}],
    ["niftygifty_create_gift", { holiday_id: "invalid", name: "Gift" }],
  ] as const) {
    const response = await handleToolCall(client, name, args);
    assert.equal(response.isError, true);
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test("valid tool arguments still dispatch successfully", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response('{"id":1}'));
  const client = new ApiClient({ baseUrl: "https://example.com", apiKey: "test-key" });
  const response = await handleToolCall(client, "niftygifty_get_gift", { gift_id: 1 });
  assert.notEqual(response.isError, true);
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(fetch.mock.calls[0].arguments[0], "https://example.com/gifts/1");
});

function giftTool(name: string) {
  return allTools.find((tool) => tool.name === name)!;
}

test("gift tools document location and keep it private", () => {
  for (const name of ["niftygifty_create_gift", "niftygifty_update_gift"]) {
    const properties = giftTool(name).inputSchema.properties as Record<string, { description: string; maxLength: number; type: unknown }>;
    assert.equal(properties.location.maxLength, 255, name);
    assert.match(properties.location.description, /stored or hidden/, name);
    assert.match(properties.location.description, /never/, name);
    assert.match(giftTool(name).description!, /location/, name);
  }
  const updateLocation = (giftTool("niftygifty_update_gift").inputSchema.properties as Record<string, { type: unknown }>).location;
  assert.deepEqual(updateLocation.type, ["string", "null"]);
  for (const name of ["niftygifty_list_gifts", "niftygifty_get_gift"]) {
    assert.match(giftTool(name).description!, /location/, name);
  }
});

test("creating a gift sends its location only when given", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response('{"id":1,"name":"Drone"}'));
  const client = new ApiClient({ baseUrl: "https://example.com", apiKey: "test-key" });
  const base = { name: "Drone", holiday_id: 2, gift_status_id: 3 };

  await handleToolCall(client, "niftygifty_create_gift", { ...base, location: "basement closet, top shelf" });
  await handleToolCall(client, "niftygifty_create_gift", base);

  const bodies = fetch.mock.calls.map((call) => JSON.parse(String(call.arguments[1]?.body)).gift);
  assert.equal(bodies[0].location, "basement closet, top shelf");
  assert.equal("location" in bodies[1], false);
});

test("updating a gift can set, clear, and leave alone its location", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response('{"id":1,"name":"Drone"}'));
  const client = new ApiClient({ baseUrl: "https://example.com", apiKey: "test-key" });

  for (const args of [{ location: "garage" }, { location: "" }, { location: null }, { name: "Drone Pro" }]) {
    const response = await handleToolCall(client, "niftygifty_update_gift", { gift_id: 1, ...args });
    assert.notEqual(response.isError, true, JSON.stringify(args));
  }

  const bodies = fetch.mock.calls.map((call) => JSON.parse(String(call.arguments[1]?.body)).gift);
  assert.deepEqual(bodies, [{ location: "garage" }, { location: "" }, { location: null }, { name: "Drone Pro" }]);
});

test("a location over 255 characters never reaches the API", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response("{}"));
  const client = new ApiClient({ baseUrl: "https://example.com", apiKey: "test-key" });

  const response = await handleToolCall(client, "niftygifty_update_gift", { gift_id: 1, location: "l".repeat(256) });

  assert.equal(response.isError, true);
  assert.equal(fetch.mock.callCount(), 0);
});
