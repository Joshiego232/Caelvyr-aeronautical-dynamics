const express = require("express");
const path = require("node:path");
const { createBackend } = require("./api");

async function startLocalServer(options) {
  const rendererDirectory = options.rendererDirectory ||
    path.resolve(__dirname, "../renderer");

  const backend = createBackend({
    dataFile: options.dataFile,
    version: options.version,
    platform: options.platform
  });

  // The desktop hub is served as part of the local renderer bundle.
  backend.app.use(express.static(rendererDirectory, {
    index: "index.html",
    fallthrough: true,
    etag: true,
    maxAge: 0,
    extensions: ["html"]
  }));

  backend.app.use((_request, response) => {
    response.status(404).json({ error: "Resource not found." });
  });

  const server = backend.server;
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Could not start the local Caelvyr service.");
  }

  return {
    server,
    url: "http://127.0.0.1:" + address.port
  };
}

module.exports = { startLocalServer };
