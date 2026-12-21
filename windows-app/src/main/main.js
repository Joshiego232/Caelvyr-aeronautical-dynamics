const { app, BrowserWindow, shell } = require("electron");
const path = require("node:path");
const { startLocalServer } = require("../server/server");

// Crostini/Chromebook compatibility: allow Chromium to initialise the available
// Mesa/virgl GPU instead of rejecting it through the GPU blocklist or sandbox.
// Hardware acceleration remains enabled; do not force slow software rendering.
app.commandLine.appendSwitch("ignore-gpu-blocklist");
app.commandLine.appendSwitch("disable-gpu-sandbox");

let server;
let serverUrl;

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
    const started = await startLocalServer({
      dataFile: path.join(app.getPath("userData"), "caelvyr-data.json"),
      rendererDirectory: path.resolve(__dirname, "../renderer"),
      version: app.getVersion(),
      platform: process.platform
    });
    server = started.server;
    serverUrl = started.url;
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
