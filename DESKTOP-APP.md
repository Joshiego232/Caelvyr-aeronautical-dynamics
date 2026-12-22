# Caelvyr Linux and Chromebook Desktop App

Caelvyr is organized as a multi-file desktop application with separate renderer, Electron main-process and local server layers. The existing flight simulator is retained; its inline styles and scripts have been externalized into ordered source files.

## Project structure

~~~text
windows-app/
  package.json
  src/
    main/
      main.js                       Electron window and application lifecycle
    server/
      server.js                     Local HTTP server and renderer hosting
      api.js                        Profile, preferences and flight-log API
    renderer/
      index.html                    Simulator document shell
      desktop-hub.js                Desktop Flight Operations Hub UI
      caelvyr/
        styles/
          base-hud.css
          livery-and-controls.css
          caelvyr-theme.css
          features/premium-flight-deck.css
        scripts/
          vendor/three-r128.js
          vendor/gltf-loader-r128.js
          engine/simulator-runtime.js
          features/premium-flight-systems.js
        ... original simulator media and assets
  test/
    backend.test.js
~~~

The renderer HTML now references three stylesheets and three ordered JavaScript runtime files. The embedded Three.js r128 library and glTF loader are separate vendor files; Caelvyr's shell/HUD styles are separate CSS files; the V1.1.0 premium flight-deck theme and terrain/hangar systems are independent feature files.

The legacy simulator runtime remains a classic script rather than being rewritten as ES modules in this pass. It shares many global functions and initialization dependencies. Keeping it as an ordered runtime file avoids changing flight behavior during the structural split. The next source-refactoring stage can split its aircraft, terrain, weather, controls, airport and flight-physics systems behind explicit interfaces.

## V1.2.1 Three.js r128 vegetation compatibility

The 1.2.1 maintenance build calculates per-instance bounds for tree trunks, canopies, tree LODs and grass using Three.js r128-compatible geometry bounds. Frustum culling remains enabled.

## V1.2.0 terrain and vegetation rendering

The graphics overhaul keeps the existing world and flight systems while increasing visual density through more efficient rendering:

- The vegetation system has a 112,000-instance target across pine, deciduous, autumn and palm trees.
- Tree instances are grouped by island for coarse frustum culling. Close, mid-distance and distant canopy meshes share instance transforms and switch through distance-based dithered LOD transitions.
- Foliage uses layered 128×128 procedural textures, per-instance colour variation and shared wind animation. Tree meshes do not cast individual real-time shadows.
- Lightweight instanced grass tufts populate airport shoulders and nearby open plains; their count follows the graphics preset.
- Terrain satellite texture budgets scale between 2048, 3072 and 4096 pixels, with anisotropy and procedural surface detail adjusted by preset.
- Forest density is a separate Natural / Heavy / Very Heavy preference, so choosing a lower graphics preset does not automatically thin the forests.
- Adaptive resolution monitors sustained frame rate and lowers internal render resolution when needed, then gradually recovers it when performance improves.

The adaptive scaler is a safeguard, not a promise of a fixed frame rate: actual performance depends on the Chromebook GPU, Crostini graphics stack, memory and display resolution. The terrain texture size is selected during startup, so restart after changing to a preset with a different texture budget.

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
