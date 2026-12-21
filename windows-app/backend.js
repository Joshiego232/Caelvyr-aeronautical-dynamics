const express = require("express");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const DEFAULT_STATE = {
  profile: {
    displayName: "Pilot",
    homeAirport: "",
    preferredAircraft: ""
  },
  settings: {
    units: "metric",
    graphicsPreset: "high",
    autoSaveFlightLog: true
  },
  flights: []
};

function safeText(value, maxLength) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

function readState(dataFile) {
  try {
    const parsed = JSON.parse(fs.readFileSync(dataFile, "utf8"));
    return {
      profile: { ...DEFAULT_STATE.profile, ...(parsed.profile || {}) },
      settings: { ...DEFAULT_STATE.settings, ...(parsed.settings || {}) },
      flights: Array.isArray(parsed.flights) ? parsed.flights : []
    };
  } catch (error) {
    if (error.code !== "ENOENT") {
      console.warn("Caelvyr local data could not be read; defaults will be used:", error.message);
    }
    return {
      profile: { ...DEFAULT_STATE.profile },
      settings: { ...DEFAULT_STATE.settings },
      flights: []
    };
  }
}

function writeState(dataFile, state) {
  fs.mkdirSync(path.dirname(dataFile), { recursive: true });
  const temporaryFile = dataFile + "." + process.pid + ".tmp";
  fs.writeFileSync(temporaryFile, JSON.stringify(state, null, 2), {
    encoding: "utf8",
    mode: 0o600
  });
  fs.renameSync(temporaryFile, dataFile);
}

function createBackend(options) {
  if (!options || !options.dataFile) {
    throw new Error("A local dataFile path is required.");
  }

  const state = readState(options.dataFile);
  const api = express();
  api.disable("x-powered-by");
  api.use(express.json({ limit: "64kb" }));

  api.get("/api/v1/health", (_request, response) => {
    response.json({
      status: "ok",
      version: options.version || "unknown",
      platform: options.platform || process.platform,
      storage: "local"
    });
  });

  api.get("/api/v1/profile", (_request, response) => {
    response.json(state.profile);
  });

  api.put("/api/v1/profile", (request, response) => {
    const body = request.body && typeof request.body === "object" && !Array.isArray(request.body)
      ? request.body
      : {};

    state.profile = {
      displayName: safeText(body.displayName, 48) || "Pilot",
      homeAirport: safeText(body.homeAirport, 12).toUpperCase(),
      preferredAircraft: safeText(body.preferredAircraft, 64)
    };

    writeState(options.dataFile, state);
    response.json(state.profile);
  });

  api.get("/api/v1/settings", (_request, response) => {
    response.json(state.settings);
  });

  api.put("/api/v1/settings", (request, response) => {
    const body = request.body && typeof request.body === "object" && !Array.isArray(request.body)
      ? request.body
      : {};

    if (body.units !== undefined) {
      if (!["metric", "imperial"].includes(body.units)) {
        return response.status(400).json({ error: "Units must be metric or imperial." });
      }
      state.settings.units = body.units;
    }

    if (body.graphicsPreset !== undefined) {
      if (!["low", "medium", "high", "ultra"].includes(body.graphicsPreset)) {
        return response.status(400).json({ error: "Select a supported graphics preset." });
      }
      state.settings.graphicsPreset = body.graphicsPreset;
    }

    if (body.autoSaveFlightLog !== undefined) {
      if (typeof body.autoSaveFlightLog !== "boolean") {
        return response.status(400).json({ error: "autoSaveFlightLog must be true or false." });
      }
      state.settings.autoSaveFlightLog = body.autoSaveFlightLog;
    }

    writeState(options.dataFile, state);
    response.json(state.settings);
  });

  api.get("/api/v1/flights", (request, response) => {
    const requestedLimit = Number.parseInt(request.query.limit, 10);
    const limit = Number.isFinite(requestedLimit)
      ? Math.max(1, Math.min(100, requestedLimit))
      : 20;

    response.json(
      state.flights
        .slice()
        .sort((a, b) => String(b.loggedAt).localeCompare(String(a.loggedAt)))
        .slice(0, limit)
    );
  });

  api.post("/api/v1/flights", (request, response) => {
    const body = request.body && typeof request.body === "object" && !Array.isArray(request.body)
      ? request.body
      : {};

    const aircraft = safeText(body.aircraft, 64);
    const durationMinutes = Number(body.durationMinutes);

    if (!aircraft) {
      return response.status(400).json({ error: "Aircraft is required to save a flight." });
    }

    if (!Number.isFinite(durationMinutes) || durationMinutes < 1 || durationMinutes > 1440) {
      return response.status(400).json({ error: "Flight duration must be between 1 and 1440 minutes." });
    }

    const flight = {
      id: crypto.randomUUID(),
      loggedAt: new Date().toISOString(),
      aircraft,
      origin: safeText(body.origin, 12).toUpperCase(),
      destination: safeText(body.destination, 12).toUpperCase(),
      durationMinutes: Math.round(durationMinutes),
      notes: safeText(body.notes, 500)
    };

    state.flights.push(flight);
    state.flights = state.flights.slice(-500);
    writeState(options.dataFile, state);
    response.status(201).json(flight);
  });

  api.delete("/api/v1/flights/:id", (request, response) => {
    const before = state.flights.length;
    state.flights = state.flights.filter((flight) => flight.id !== request.params.id);

    if (state.flights.length === before) {
      return response.status(404).json({ error: "Flight record not found." });
    }

    writeState(options.dataFile, state);
    response.status(204).end();
  });

  api.use("/api", (_request, response) => {
    response.status(404).json({ error: "API endpoint not found." });
  });

  const server = http.createServer(api);
  return { app: api, server };
}

module.exports = { createBackend };
