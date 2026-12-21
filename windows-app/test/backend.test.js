const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createBackend } = require("../src/server/api");

test("local profile, settings and flight-log API persists validated data", async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "caelvyr-api-"));
  const dataFile = path.join(directory, "caelvyr-data.json");
  const backend = createBackend({
    dataFile,
    version: "test",
    platform: "test"
  });

  await new Promise((resolve, reject) => {
    backend.server.once("error", reject);
    backend.server.listen(0, "127.0.0.1", resolve);
  });

  const address = backend.server.address();
  const baseUrl = "http://127.0.0.1:" + address.port;

  t.after(async () => {
    await new Promise((resolve) => backend.server.close(resolve));
    fs.rmSync(directory, { recursive: true, force: true });
  });

  const healthResponse = await fetch(baseUrl + "/api/v1/health");
  assert.equal(healthResponse.status, 200);
  assert.equal((await healthResponse.json()).storage, "local");

  const profileResponse = await fetch(baseUrl + "/api/v1/profile", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      displayName: "Captain",
      homeAirport: "kin",
      preferredAircraft: "Airbus A320"
    })
  });
  assert.equal(profileResponse.status, 200);
  assert.deepEqual(await profileResponse.json(), {
    displayName: "Captain",
    homeAirport: "KIN",
    preferredAircraft: "Airbus A320"
  });

  const settingsResponse = await fetch(baseUrl + "/api/v1/settings", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ units: "imperial", graphicsPreset: "ultra" })
  });
  assert.equal(settingsResponse.status, 200);
  assert.equal((await settingsResponse.json()).units, "imperial");

  const invalidFlight = await fetch(baseUrl + "/api/v1/flights", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ aircraft: "", durationMinutes: -4 })
  });
  assert.equal(invalidFlight.status, 400);

  const createFlight = await fetch(baseUrl + "/api/v1/flights", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      aircraft: "Airbus A320",
      origin: "KIN",
      destination: "MBJ",
      durationMinutes: 72,
      notes: "First desktop test flight"
    })
  });
  assert.equal(createFlight.status, 201);
  const savedFlight = await createFlight.json();
  assert.equal(savedFlight.aircraft, "Airbus A320");

  const listResponse = await fetch(baseUrl + "/api/v1/flights");
  const flights = await listResponse.json();
  assert.equal(flights.length, 1);
  assert.equal(flights[0].destination, "MBJ");

  const deleteResponse = await fetch(baseUrl + "/api/v1/flights/" + savedFlight.id, {
    method: "DELETE"
  });
  assert.equal(deleteResponse.status, 204);

  const afterDelete = await fetch(baseUrl + "/api/v1/flights");
  assert.deepEqual(await afterDelete.json(), []);
  assert.equal(fs.existsSync(dataFile), true);
});
