const { app, BrowserWindow, shell } = require("electron");
const express = require("express");
const fs = require("node:fs");
const path = require("node:path");
const { createBackend } = require("./backend");

let server;
let serverUrl;

async function startLocalServer() {
  const simulatorDirectory = path.join(__dirname, "simulator");
  const simulatorEntry = path.join(simulatorDirectory, "index.html");

  if (!fs.existsSync(simulatorEntry)) {
    throw new Error(
      "The simulator files are missing. Run the desktop preparation/build workflow first."
    );
  }

  const backend = createBackend({
    dataFile: path.join(app.getPath("userData"), "caelvyr-data.json"),
    version: app.getVersion(),
    platform: process.platform
  });

  backend.app.get("/desktop-hub.js", (_request, response) => {
    response.sendFile(path.join(__dirname, "desktop-hub.js"));
  });

  backend.app.use(
    express.static(simulatorDirectory, {
      index: "index.html",
      fallthrough: true,
      etag: true,
      maxAge: 0
    })
  );

  backend.app.use((_request, response) => {
    response.status(404).json({ error: "Resource not found." });
  });

  server = backend.server;

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Could not start the local Caelvyr service.");
  }

  return "http://127.0.0.1:" + address.port;
}

async function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 920,
    minHeight: 640,
    title: "Caelvyr Aeronautical Dynamics",
    backgroundColor: "#07111e",
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  window.once("ready-to-show", () => window.show());

  window.webContents.on("dom-ready", () => {
    const injection = [
      "(() => {",
      "  const id = 'caelvyr-desktop-hub-loader';",
      "  if (document.getElementById(id)) return;",
      "  const script = document.createElement('script');",
      "  script.id = id;",
      "  script.src = '/desktop-hub.js';",
      "  script.async = true;",
      "  document.head.appendChild(script);",
      "})();"
    ].join("\n");

    window.webContents.executeJavaScript(injection).catch((error) => {
      console.warn("Caelvyr desktop hub could not be loaded:", error);
    });
  });

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url).catch((error) => {
        console.warn("Could not open external link:", error);
      });
    }
    return { action: "deny" };
  });

  window.webContents.on("will-navigate", (event, targetUrl) => {
    if (!targetUrl.startsWith(serverUrl)) {
      event.preventDefault();
      if (/^https?:\/\//i.test(targetUrl)) {
        shell.openExternal(targetUrl).catch((error) => {
          console.warn("Could not open external link:", error);
        });
      }
    }
  });

  await window.loadURL(serverUrl + "/index.html");
}

app.whenReady()
  .then(async () => {
    app.setAppUserModelId("com.skyboundsystems.caelvyr");
    serverUrl = await startLocalServer();
    await createWindow();
  })
  .catch((error) => {
    console.error("Caelvyr could not start:", error);
    app.quit();
  });

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0 && serverUrl) {
    createWindow().catch((error) => {
      console.error("Caelvyr window could not be reopened:", error);
    });
  }
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("before-quit", () => {
  if (server && server.listening) {
    server.close();
  }
});
