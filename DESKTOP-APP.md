# Caelvyr Linux and Chromebook Desktop App

Caelvyr is being organized as a multi-file desktop application with separate renderer, Electron main-process and local server layers. The existing flight simulator is retained; its embedded HTML styles and scripts have been externalized into ordered files.

## Project structure

~~~text
windows-app/
  package.json
  src/
    main/
      main.js                 Electron window and application lifecycle
    server/
      server.js               Local HTTP server and renderer hosting
      api.js                  Profile, preferences and flight-log API
    renderer/
      index.html               Simulator document shell
      desktop-hub.js           Desktop Flight Operations Hub UI
      caelvyr/
        styles/
          inline-001.css
          inline-002.css
          inline-003.css
          features/
            premium-flight-deck.css
        scripts/
          inline-001.js
          inline-002.js
          inline-003.js
          features/
            premium-flight-systems.js
      ... original simulator assets, kept at their relative paths
  test/
    backend.test.js
~~~

The HTML entry now links to three extracted stylesheets and three ordered JavaScript runtime files. The V1.1.0 premium flight-deck CSS and scenery/flight-systems JavaScript are separate feature files. Classic script loading is intentionally retained for now because the legacy simulator shares global symbols and initialization order across its runtime scripts; this avoids changing flight behavior during the file split.

## Run the desktop app from Linux or Chromebook Linux

The multi-file renderer is committed to this branch, so a normal local run does not need the Android ZIP to be extracted again:

~~~bash
cd windows-app
npm install
npm test
npm start
~~~

To regenerate the renderer from the original Android project archive after changing the source patches:

~~~bash
cd ..
unzip -oq Caelvyr_Android_Project.zip
python3 -m py_compile tools/patch_caelvyr.py tools/patch_caelvyr_110.py tools/split_caelvyr_html.py
python3 tools/patch_caelvyr.py Caelvyr_Android_Project
python3 tools/patch_caelvyr_110.py Caelvyr_Android_Project
python3 tools/split_caelvyr_html.py \
  --input Caelvyr_Android_Project/app/src/main/assets/index.html \
  --assets Caelvyr_Android_Project/app/src/main/assets \
  --output windows-app/src/renderer
cp windows-app/desktop-hub.js windows-app/src/renderer/desktop-hub.js
cd windows-app
npm test
npm start
~~~

## Local backend

The local Express service binds only to 127.0.0.1 on an automatically assigned port. It stores data in Electron's per-user userData directory, under caelvyr-data.json. It does not expose the API to the network or upload profile and flight-log data.

Available API routes:

- GET/PUT /api/v1/profile
- GET/PUT /api/v1/settings
- GET/POST /api/v1/flights
- DELETE /api/v1/flights/:id
- GET /api/v1/health

The Flight Operations Hub currently saves a pilot profile, desktop preferences and manually entered flight-log records. It does not yet read live simulator telemetry or synchronize data between devices. A cloud account and remote database are not configured.

## Linux and Chromebook packages

The GitHub Actions workflow **Build Caelvyr Linux and Chromebook Packages** builds:

- Debian package for x86_64 (Intel/AMD) Linux and compatible Chromebook Linux environments.
- Debian package for ARM64 Linux devices.
- AppImage for x86_64 Linux desktops.

On ChromeOS, enable the Linux development environment, download the Debian package matching the Chromebook CPU, and install it from the Linux terminal:

~~~bash
sudo apt install ./Caelvyr-Aeronautical-Dynamics-<version>-<arch>.deb
~~~

The workflow uploads the generated installers as a GitHub Actions artifact. It can optionally attach them to an existing GitHub Release when a release tag is provided during manual dispatch.
