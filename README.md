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

## Proxy Connectivity Check

`scripts/check-proxies.mjs` tests a list of proxies for reachability, authentication, and exit IP, and reports latency. It has no dependencies and needs no build step, so it runs straight from a checkout with Node 20+.

```bash
cp proxies.example.txt proxies.txt   # then put your real proxies in proxies.txt
node scripts/check-proxies.mjs proxies.txt
```

Useful options:

```bash
node scripts/check-proxies.mjs proxies.txt \
  --concurrency 100 \        # parallel checks (default 50)
  --timeout 8000 \           # per-attempt timeout in ms (default 10000)
  --retries 1 \              # retry failures before calling them dead (default 1)
  --url https://api.ipify.org/ \  # probe URL (default http://api.ipify.org/)
  --json proxy-check.json \  # full machine-readable results
  --csv proxy-check.csv \
  --only-ok                  # list only working proxies
```

Accepted line formats (blank lines skipped, `#` starts a comment):

```text
http://user:pass@host:port
socks5://user:pass@host:port
host:port:user:pass
user:pass@host:port
host:port
```

Each proxy is reported as working, or with the reason it failed: `auth rejected`, `connection refused`, `timed out`, `DNS failure`, `forbidden (403)`, `proxy returned error`, or `unexpected response`. The summary breaks results down by failure type, latency percentiles, distinct exit IPs, and — when a list mixes several accounts — a per-account success rate. Passwords are never printed and never written to the JSON or CSV output.

An HTTP proxy is probed with an absolute-URI request when the probe URL is `http://`, and via `CONNECT` plus TLS when it is `https://`. SOCKS5 proxies use the RFC 1928/1929 handshake with username/password auth. Exit code is `2` if no proxy in the list works.

## Sensitive Data

Do not commit real profile data, proxy accounts, passwords, API tokens, cookies, local databases, generated mihomo config files, or `.env` files. Runtime data belongs in Electron `userData`, local `profiles/`, or machine-local configuration files that are ignored by Git.

The committed source only contains schema fields and UI controls for credentials. Actual proxy usernames and passwords are stored in the local runtime database when the app is used.

This repository is public. Proxy list files (`proxies.txt`, `proxies*.txt`, `proxy-list*.txt`, `*.proxies.txt`) and check output (`proxy-check*.json`, `proxy-check*.csv`) are gitignored so real credentials stay local; only the placeholder `proxies.example.txt` is committed. If proxy credentials ever do land in a commit, treat them as compromised and rotate them — removing them in a later commit does not remove them from the history.

## Project Layout

```text
src/main/       Electron main process, SQLite repository, windows, IPC, proxy routing
src/preload/    Context bridge APIs and fingerprint patch scripts
src/renderer/   React renderer application
src/shared/     Shared TypeScript types
```
