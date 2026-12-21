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
- caelvyr/styles/: simulator stylesheets.
- caelvyr/scripts/: simulator runtime scripts.
- caelvyr/styles/features/ and caelvyr/scripts/features/: separately maintained feature additions.
- Other files and directories: original simulator assets, copied with their relative paths.
