# Caelvyr Linux and Chromebook Desktop App

The Linux desktop edition keeps the existing Caelvyr simulator as its flight interface and wraps it in the repository's Electron desktop shell. A local Express service provides persistent desktop profile, preferences and flight-log endpoints.

## What is included

- Existing Android simulator assets are extracted and patched during the desktop build. The simulator itself is not replaced.
- A local-only API serves the desktop profile, preferences and flight log.
- Profile, settings and flight records are stored as JSON in Electron's per-user application data directory.
- The local API binds to 127.0.0.1 on an automatically assigned port. It does not expose a network server or upload local records.
- The Flight Operations Hub is injected into the simulator window and provides profile, preference and manual flight-log screens.

The flight log is currently manual. It does not yet read live aircraft telemetry from the simulator, and local data is not synchronized between devices.

## Run from a Linux development environment

From the repository root:

~~~bash
unzip -oq Caelvyr_Android_Project.zip
python3 -m py_compile tools/patch_caelvyr.py tools/patch_caelvyr_110.py
python3 tools/patch_caelvyr.py Caelvyr_Android_Project
python3 tools/patch_caelvyr_110.py Caelvyr_Android_Project
mkdir -p windows-app/simulator
cp -a Caelvyr_Android_Project/app/src/main/assets/. windows-app/simulator/
cd windows-app
npm install
npm test
npm start
~~~

## Linux and ChromeOS packages

The GitHub Actions workflow **Build Caelvyr Linux and Chromebook Packages** produces:

- Debian package for x86_64 (Intel/AMD) Linux and compatible Chromebook Linux environments.
- Debian package for ARM64 Linux devices.
- AppImage for x86_64 Linux desktops.

On ChromeOS, enable the Linux development environment, download the Debian package matching the Chromebook CPU, and install it from the Linux terminal:

~~~bash
sudo apt install ./Caelvyr-Aeronautical-Dynamics-<version>-<arch>.deb
~~~

The workflow also uploads the packages as a GitHub Actions artifact. It can optionally attach them to an existing GitHub Release when a release tag is provided at manual dispatch.

## Local application data

The backend stores a file named caelvyr-data.json under Electron's per-user userData directory. The API currently exposes:

- GET/PUT /api/v1/profile
- GET/PUT /api/v1/settings
- GET/POST /api/v1/flights
- DELETE /api/v1/flights/:id
- GET /api/v1/health

No cloud account or remote database is configured in this first desktop foundation. A future sync service can be added without removing the offline local store.
