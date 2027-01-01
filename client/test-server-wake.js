import assert from "node:assert/strict";
import { test } from "node:test";
import { createServerWake } from "./src/lib/serverWake.js";

const ready = { data: { success: true } };

test("concurrent callers share a wake check and a warm server skips it", async () => {
  let probes = 0;
  const wake = createServerWake(async () => { probes++; return ready; }, () => {});
  await Promise.all([wake(), wake()]);
  await wake();
  assert.equal(probes, 1);
});

test("a loading page triggers feedback and a second probe before one submission", async () => {
  const events = [];
  let probes = 0;
  const wake = createServerWake(async () => ++probes === 1 ? { data: "<html/>" } : ready,
    (status) => events.push(status));
  await wake();
  events.push("submit");
  assert.equal(probes, 2);
  assert.deepEqual(events, ["waiting", "ready", "submit"]);
});

test("bounded network failures block the action and manual reconnection only probes health", async () => {
  let probes = 0;
  const events = [];
  const wake = createServerWake(async () => {
    if (++probes <= 2) throw new Error("offline");
    return ready;
  }, (status) => events.push(status));
  await assert.rejects(wake().then(() => events.push("submit")), /not sent/);
  assert.equal(probes, 2);
  await wake();
  assert.deepEqual(events, ["waiting", "offline", "ready"]);
});

test("a 4xx health failure does not retry", async () => {
  let probes = 0;
  const wake = createServerWake(async () => {
    probes++;
    throw Object.assign(new Error(), { response: { status: 403 } });
  }, () => {});
  await assert.rejects(wake());
  assert.equal(probes, 1);
});
