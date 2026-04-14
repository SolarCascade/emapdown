# EMAPDOWN

EMAPDOWN is a local-first desktop map tile downloader built with Electron and Vite. It supports direct tile download, local stitching, custom tile sources, and desktop packaging for Windows.

## Overview

- Local-first desktop workflow with no required backend service
- Download and stitch map tiles on the local machine
- Support for multiple map providers and custom tile URL templates
- Vector range import and rectangle selection
- Electron desktop packaging for Windows

## Tech Stack

- Electron
- Vite
- Leaflet
- JSZip
- Sharp
- shpjs
- @tmcw/togeojson
- @esri/wayback-core

## Development

Install dependencies:

```bash
npm install
```

Start the desktop app in development mode:

```bash
npm run dev
```

Build the frontend:

```bash
npm run build
```

Package the desktop app:

```bash
npm run dist:desktop
```

## Project Structure

```text
electron/   Electron main process and desktop runtime integration
public/     Static assets
src/        Frontend application code
scripts/    Build and utility scripts
docs/       Supplemental project documentation
```

## Open Source Credits

This project is built on top of multiple open source projects, including but not limited to:

- Electron
- Vite
- Leaflet
- JSZip
- Sharp
- shpjs
- @tmcw/togeojson
- @esri/wayback-core

See `package.json` for the current dependency list.

## Map Data and Service Notice

EMAPDOWN provides local desktop tooling only. Basemap tiles, imagery, labels, and related services remain the property of their respective providers.

Users are responsible for:

- complying with the terms of service and license conditions of each map provider
- ensuring their use of downloaded tiles is permitted
- retaining any required attribution, copyright, and service notices

Do not assume that publicly accessible tile URLs are automatically available for unrestricted redistribution, commercial use, or bulk download.

## Privacy and Secrets

Do not commit local secrets such as:

- `.env`
- signing certificates and private keys
- local packaging outputs under `release/`

The repository is configured to ignore these files where possible, but review `git status` before every push.

## License

This project is licensed under the MIT License. See `LICENSE`.
