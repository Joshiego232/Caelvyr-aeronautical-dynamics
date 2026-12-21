# Caelvyr multi-file renderer source

This renderer is generated from the patched Android simulator assets.

## Extracted source
- Inline stylesheets: 3
- Inline scripts: 3
- Dedicated feature stylesheets: 1
- Dedicated feature scripts: 1

The existing simulator uses classic scripts to preserve its global symbols and initialization order. Inline CSS and JavaScript are now external files; the V1.1.0 premium scenery and flight-deck additions are kept as separate feature files.

## Source layout
- index.html: renderer document and ordered file references.
- caelvyr/styles/base-hud.css: original HUD and base simulator styling.
- caelvyr/styles/livery-and-controls.css: livery picker and control-specific styling.
- caelvyr/styles/caelvyr-theme.css: Caelvyr shell and menu theme styling.
- caelvyr/styles/features/premium-flight-deck.css: V1.1.0 premium flight-deck theme.
- caelvyr/scripts/vendor/three-r128.js: embedded Three.js r128 engine library.
- caelvyr/scripts/vendor/gltf-loader-r128.js: glTF model loader.
- caelvyr/scripts/engine/simulator-runtime.js: existing simulator runtime and flight systems.
- caelvyr/scripts/features/premium-flight-systems.js: V1.1.0 hangar, terrain and Ultra shader additions.
- Other files and directories: original simulator assets, copied with their relative paths.
