# Renderer source map

- index.html is the page shell. It contains markup and references files; simulator runtime CSS and JavaScript are not embedded in it.
- caelvyr/styles/base-hud.css contains the original flight HUD and base layout.
- caelvyr/styles/livery-and-controls.css contains livery-picker and control-specific styles.
- caelvyr/styles/caelvyr-theme.css contains the Caelvyr app/menu theme.
- caelvyr/styles/features/premium-flight-deck.css contains the V1.1.0 graphite/champagne interface theme.
- caelvyr/scripts/vendor/three-r128.js is the embedded Three.js r128 library.
- caelvyr/scripts/vendor/gltf-loader-r128.js is the glTF loader that depends on Three.js.
- caelvyr/scripts/engine/simulator-runtime.js contains the existing simulator runtime, gameplay and shared flight-system globals.
- caelvyr/scripts/features/premium-flight-systems.js contains the V1.1.0 scenery, hangar and Ultra terrain enhancements.
- desktop-hub.js adds the desktop-only pilot profile, preferences and manual flight log.

## Script loading order

The HTML loads Three.js first, then the glTF loader, then the simulator runtime, then the premium feature layer. They remain classic scripts in this compatibility pass because the simulator's shared globals and startup sequence are relied on across files.

## Full-stack layers

- src/main/main.js owns the Electron lifecycle and native application window.
- src/server/server.js serves the renderer and starts the loopback-only HTTP server.
- src/server/api.js owns profile, settings and flight-log endpoints plus local JSON persistence.
