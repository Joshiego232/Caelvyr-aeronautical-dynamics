# Caelvyr Aeronautical Dynamics

### Android Flight Simulation | Aviation Technology | Interactive Flight

Caelvyr Aeronautical Dynamics is a web-based flight simulator being packaged for Android, Linux desktops and Chromebook Linux environments. The project preserves a shared simulator experience while adding a desktop application and local data services.

Designed for mobile devices, the simulator brings aircraft operation and virtual flight into a convenient format, with an emphasis on usability, responsive controls, and a clear interface suited to the demands of flight simulation on Android.

The project combines an aviation-oriented user experience with the flexibility of web-based technologies and Android application delivery. Its development is centered on refining the flight experience, improving interface functionality, and establishing a foundation for continued simulation enhancements.

## Key Features

- **Mobile Flight Simulation** — Experience virtual aviation through an Android application.
- **Aircraft Operations** — Interact with available aircraft and flight controls.
- **Touch-Oriented Interface** — Access simulation functions through a mobile-friendly interface.
- **Flight Experience** — Explore aircraft handling and the operation of a virtual flight environment.
- **Ongoing Development** — Allow for future improvements to aircraft, controls, presentation, and simulation functionality.

*Available features depend on the current application release.*

## Technical Approach

Caelvyr Aeronautical Dynamics uses a web-based simulation foundation packaged for Android distribution. This approach allows the application to bring together browser-based technologies and a mobile application experience.

Development priorities include interface clarity, practical control layouts, performance, compatibility, and maintainability. Future iterations may expand the simulator's aircraft selection, flight systems, and customization capabilities as the project develops.

## Installation

The Android application is distributed as an APK package.

1. Download the APK from the project's official GitHub Release.
2. Open the downloaded file on your Android device.
3. If Android requests permission to install applications from that source, review the permission and enable it for the appropriate app if you trust the download.
4. Follow the installation prompts and launch Caelvyr Aeronautical Dynamics.

Only install APKs from sources you trust.

## Linux and Chromebook desktop edition

A Linux desktop package is being added alongside the existing Android and Windows builds. The desktop edition keeps the simulator assets from the Android project and runs them inside the Electron desktop shell. It also adds a local Express API for a pilot profile, desktop preferences and a manual flight log.

The Linux workflow is **Build Caelvyr Linux and Chromebook Packages**. It produces Debian packages for x86_64 and ARM64, plus an x86_64 AppImage. On ChromeOS, use the Debian package that matches the Chromebook CPU from its Linux development environment.

The desktop source is divided into Electron main-process code, an Express server/API, and a multi-file renderer. The renderer HTML shell references extracted CSS and JavaScript files instead of embedding the entire simulator in one HTML file. The desktop profile and flight records are stored locally; cloud accounts, cross-device synchronization and automatic flight telemetry logging are not included yet. See [DESKTOP-APP.md](DESKTOP-APP.md) for the source layout and development steps.

## Project Status

Caelvyr Aeronautical Dynamics is an evolving flight simulation project. The available functionality and supported devices may vary by release. Consult the release notes for information about individual versions and their changes.

## Development and Distribution

This repository serves as the project's source and release distribution point. Source files support development and maintenance, while published releases provide users with downloadable application packages.

Bug reports, technical feedback, and suggestions for future improvements can help guide the project's continued development.

---

**Caelvyr Aeronautical Dynamics**  
*Mobile Aviation Simulation.*

