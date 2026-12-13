import assert from "node:assert/strict";
import test from "node:test";
import { openTrackingCamera } from "./tracking-camera.ts";

test("a failed model or cancelled startup never activates the camera", async () => {
  const acquire = async (): Promise<MediaStream> => assert.fail("Camera was requested");
  await assert.rejects(openTrackingCamera(async () => { throw Error("model"); }, () => true, acquire), /model/);
  assert.equal(await openTrackingCamera(async () => {}, () => false, acquire), null);
});

test("unmount during camera permission releases the late stream", async () => {
  let current = true;
  let stopped = 0;
  const acquired = await openTrackingCamera(async () => {}, () => current, async () => {
    current = false;
    return { getTracks: () => [{ stop() { stopped++; } }] } as unknown as MediaStream;
  });
  assert.equal(acquired, null);
  assert.equal(stopped, 1);
});
