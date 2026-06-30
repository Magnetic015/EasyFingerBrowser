# EasyFingerBrowser

EasyFingerBrowser is an Electron + React + TypeScript anti-detect browser prototype. It manages isolated browser profiles, browser fingerprint settings, local profile storage, and optional HTTP/SOCKS5/mihomo proxy routing.

## Features

- Electron main/preload/renderer architecture with context-isolated IPC
- Profile CRUD backed by local SQLite
- Configurable browser fingerprint fields for user agent, locale, screen, WebGL, canvas/audio noise, WebRTC, and related browser surfaces
- Separate Electron sessions per profile
- HTTP/SOCKS5 proxy support and a mihomo integration path for per-profile local SOCKS5 ports
- React management UI styled with Tailwind CSS

## Requirements

- Node.js 20 or newer
- npm
- Windows is the primary target for packaging in the current scripts

The mihomo binary is not committed to this repository. If you need mihomo mode, place the runtime binary at `resources/mihomo/mihomo-windows-amd64.exe` for local development or wire it into your packaging flow.

## Setup

```bash
npm install
npm run dev
```

## Scripts

```bash
npm run typecheck
npm run build
npm run pack
```

## Sensitive Data

Do not commit real profile data, proxy accounts, passwords, API tokens, cookies, local databases, generated mihomo config files, or `.env` files. Runtime data belongs in Electron `userData`, local `profiles/`, or machine-local configuration files that are ignored by Git.

The committed source only contains schema fields and UI controls for credentials. Actual proxy usernames and passwords are stored in the local runtime database when the app is used.

## Project Layout

```text
src/main/       Electron main process, SQLite repository, windows, IPC, proxy routing
src/preload/    Context bridge APIs and fingerprint patch scripts
src/renderer/   React renderer application
src/shared/     Shared TypeScript types
```
