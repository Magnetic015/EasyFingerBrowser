#!/usr/bin/env node
/**
 * Proxy connectivity checker.
 *
 * Tests a list of HTTP/SOCKS5 proxies for reachability, authentication and
 * exit IP, and reports latency. Dependency-free: run it straight from a
 * checkout with no npm install.
 *
 *   node scripts/check-proxies.mjs proxies.txt
 *   node scripts/check-proxies.mjs proxies.txt --concurrency 100 --json out.json
 *
 * Passwords are never printed and never written to the output files.
 */
import fs from 'node:fs'
import net from 'node:net'
import tls from 'node:tls'
import path from 'node:path'

const DEFAULTS = {
  concurrency: 50,
  timeout: 10000,
  url: 'http://api.ipify.org/',
  retries: 1,
}

// ---------------------------------------------------------------- CLI

function parseArgs(argv) {
  const opts = { ...DEFAULTS, file: null, json: null, csv: null, onlyOk: false, quiet: false }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    const next = () => {
      const v = argv[++i]
      if (v === undefined) fail(`Missing value for ${arg}`)
      return v
    }
    switch (arg) {
      case '--concurrency': opts.concurrency = requirePositiveInt(next(), arg); break
      case '--timeout': opts.timeout = requirePositiveInt(next(), arg); break
      case '--retries': opts.retries = requireNonNegativeInt(next(), arg); break
      case '--url': opts.url = next(); break
      case '--json': opts.json = next(); break
      case '--csv': opts.csv = next(); break
      case '--only-ok': opts.onlyOk = true; break
      case '--quiet': opts.quiet = true; break
      case '-h':
      case '--help': usage(); process.exit(0); break
      default:
        if (arg.startsWith('-')) fail(`Unknown option: ${arg}`)
        if (opts.file) fail('Only one list file may be given')
        opts.file = arg
    }
  }
  if (!opts.file) { usage(); process.exit(1) }
  return opts
}

function requirePositiveInt(value, flag) {
  const n = Number(value)
  if (!Number.isInteger(n) || n <= 0) fail(`${flag} expects a positive integer, got "${value}"`)
  return n
}

function requireNonNegativeInt(value, flag) {
  const n = Number(value)
  if (!Number.isInteger(n) || n < 0) fail(`${flag} expects a non-negative integer, got "${value}"`)
  return n
}

function fail(message) {
  process.stderr.write(`error: ${message}\n`)
  process.exit(1)
}

function usage() {
  process.stdout.write(`Usage: node scripts/check-proxies.mjs <list-file> [options]

Options:
  --concurrency N   Parallel checks (default ${DEFAULTS.concurrency})
  --timeout MS      Per-attempt timeout (default ${DEFAULTS.timeout})
  --retries N       Retries for failed proxies (default ${DEFAULTS.retries})
  --url URL         Probe URL; http:// or https:// (default ${DEFAULTS.url})
  --json FILE       Write full results as JSON
  --csv FILE        Write results as CSV
  --only-ok         Only list working proxies in the detail table
  --quiet           Summary only, no per-proxy lines

Accepted list formats (one per line, # starts a comment):
  http://user:pass@host:port
  socks5://user:pass@host:port
  host:port:user:pass
  user:pass@host:port
  host:port
`)
}

// ---------------------------------------------------------------- parsing

/**
 * Parse one line into a proxy descriptor, or return an error reason.
 * Credentials may contain URL-escapes when given in scheme://... form.
 */
export function parseProxyLine(rawLine) {
  const line = rawLine.split('#')[0].trim()
  if (!line) return null

  let scheme = 'http'
  let rest = line

  const schemeMatch = line.match(/^([a-z0-9+.-]+):\/\/(.*)$/i)
  if (schemeMatch) {
    const s = schemeMatch[1].toLowerCase()
    rest = schemeMatch[2]
    if (s === 'http' || s === 'https') scheme = 'http'
    else if (s === 'socks5' || s === 'socks5h' || s === 'socks') scheme = 'socks5'
    else return { error: `unsupported scheme "${s}"` }
  }

  let username, password, hostPart

  if (rest.includes('@')) {
    // user:pass@host:port  — split on the LAST @ so passwords may contain @
    const at = rest.lastIndexOf('@')
    const cred = rest.slice(0, at)
    hostPart = rest.slice(at + 1)
    const colon = cred.indexOf(':')
    if (colon === -1) return { error: 'credentials missing password' }
    username = safeDecode(cred.slice(0, colon))
    password = safeDecode(cred.slice(colon + 1))
  } else {
    const parts = rest.split(':')
    if (parts.length === 4) {
      // host:port:user:pass
      hostPart = `${parts[0]}:${parts[1]}`
      username = parts[2]
      password = parts[3]
    } else if (parts.length === 2) {
      hostPart = rest
    } else {
      return { error: 'unrecognized format' }
    }
  }

  const lastColon = hostPart.lastIndexOf(':')
  if (lastColon === -1) return { error: 'missing port' }
  const host = hostPart.slice(0, lastColon).replace(/^\[|\]$/g, '')
  const port = Number(hostPart.slice(lastColon + 1))
  if (!host) return { error: 'missing host' }
  if (!Number.isInteger(port) || port < 1 || port > 65535) return { error: `invalid port "${hostPart.slice(lastColon + 1)}"` }

  return { scheme, host, port, username, password }
}

function safeDecode(value) {
  try { return decodeURIComponent(value) } catch { return value }
}

function loadList(file) {
  let text
  try {
    text = fs.readFileSync(file, 'utf8')
  } catch (e) {
    fail(`cannot read ${file}: ${e.message}`)
  }
  const proxies = []
  const invalid = []
  const seen = new Set()
  let duplicates = 0

  text.split(/\r?\n/).forEach((line, i) => {
    const parsed = parseProxyLine(line)
    if (parsed === null) return
    if (parsed.error) {
      invalid.push({ line: i + 1, text: redactLine(line), reason: parsed.error })
      return
    }
    // Password is part of the identity: the same host/user with a different
    // password is a different credential and deserves its own check.
    const key = `${parsed.scheme}|${parsed.host}|${parsed.port}|${parsed.username || ''}|${parsed.password || ''}`
    if (seen.has(key)) { duplicates++; return }
    seen.add(key)
    proxies.push({ ...parsed, lineNo: i + 1 })
  })

  return { proxies, invalid, duplicates }
}

function redactLine(line) {
  return line.replace(/(:\/\/[^:@\s]+:)[^@\s]+@/, '$1***@')
}

// ---------------------------------------------------------------- checking

function checkProxy(proxy, opts) {
  const target = new URL(opts.url)
  const targetPort = Number(target.port) || (target.protocol === 'https:' ? 443 : 80)
  const useTls = target.protocol === 'https:'

  return new Promise((resolve) => {
    const result = {
      scheme: proxy.scheme,
      host: proxy.host,
      port: proxy.port,
      username: proxy.username || null,
      status: 'unknown',
      connectMs: null,
      ttfbMs: null,
      totalMs: null,
      exitIp: null,
      detail: null,
    }

    const t0 = Date.now()
    let settled = false
    let socket = null
    let timer = null

    const finish = (status, detail) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      result.status = status
      result.totalMs = Date.now() - t0
      if (detail != null) result.detail = String(detail).slice(0, 160)
      if (socket) socket.destroy()
      resolve(result)
    }

    timer = setTimeout(() => finish('timeout', `no response within ${opts.timeout}ms`), opts.timeout)

    socket = net.connect(proxy.port, proxy.host)
    socket.on('error', (err) => {
      const code = err.code || ''
      if (code === 'ECONNREFUSED') return finish('refused', err.message)
      if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return finish('dns_error', err.message)
      if (code === 'ETIMEDOUT' || code === 'ECONNRESET') return finish('timeout', err.message)
      return finish('connect_error', err.message)
    })

    socket.on('connect', () => {
      result.connectMs = Date.now() - t0
      if (proxy.scheme === 'socks5') {
        socks5Handshake(socket, proxy, target.hostname, targetPort, finish, () =>
          sendHttpRequest(socket, proxy, target, useTls, false, result, finish, t0)
        )
      } else if (useTls) {
        httpConnectTunnel(socket, proxy, target.hostname, targetPort, finish, () =>
          sendHttpRequest(socket, proxy, target, useTls, false, result, finish, t0)
        )
      } else {
        // Plain HTTP through an HTTP proxy: absolute-URI request, no tunnel.
        sendHttpRequest(socket, proxy, target, false, true, result, finish, t0)
      }
    })
  })
}

/** HTTP CONNECT tunnel, used for https probe URLs through an HTTP proxy. */
function httpConnectTunnel(socket, proxy, host, port, finish, onReady) {
  let buf = ''
  const onData = (chunk) => {
    buf += chunk.toString('latin1')
    const end = buf.indexOf('\r\n\r\n')
    if (end === -1) return
    socket.removeListener('data', onData)
    const statusLine = buf.slice(0, end).split('\r\n')[0]
    const code = Number((statusLine.match(/\s(\d{3})/) || [])[1])
    if (code === 407) return finish('auth_failed', statusLine)
    if (code !== 200) return finish('proxy_error', statusLine)
    onReady()
  }
  socket.on('data', onData)

  const headers = [
    `CONNECT ${host}:${port} HTTP/1.1`,
    `Host: ${host}:${port}`,
    'User-Agent: check-proxies/1.0',
  ]
  if (proxy.username) headers.push(`Proxy-Authorization: Basic ${basicAuth(proxy)}`)
  socket.write(headers.join('\r\n') + '\r\n\r\n')
}

/** SOCKS5 greeting + optional username/password auth + CONNECT (RFC 1928/1929). */
function socks5Handshake(socket, proxy, host, port, finish, onReady) {
  let stage = 'greeting'
  let buf = Buffer.alloc(0)

  const onData = (chunk) => {
    buf = Buffer.concat([buf, chunk])

    if (stage === 'greeting') {
      if (buf.length < 2) return
      if (buf[0] !== 0x05) return finish('bad_response', `bad SOCKS version 0x${buf[0].toString(16)}`)
      const method = buf[1]
      buf = buf.subarray(2)
      if (method === 0xff) return finish('auth_failed', 'no acceptable SOCKS5 auth method')
      if (method === 0x02) {
        if (!proxy.username) return finish('auth_failed', 'proxy requires auth but none supplied')
        stage = 'auth'
        const u = Buffer.from(proxy.username, 'utf8')
        const p = Buffer.from(proxy.password || '', 'utf8')
        socket.write(Buffer.concat([
          Buffer.from([0x01, u.length]), u,
          Buffer.from([p.length]), p,
        ]))
        return
      }
      if (method !== 0x00) return finish('bad_response', `unsupported SOCKS5 method 0x${method.toString(16)}`)
      stage = 'connect'
      writeConnect()
      return
    }

    if (stage === 'auth') {
      if (buf.length < 2) return
      const ok = buf[1] === 0x00
      buf = buf.subarray(2)
      if (!ok) return finish('auth_failed', 'SOCKS5 username/password rejected')
      stage = 'connect'
      writeConnect()
      return
    }

    if (stage === 'connect') {
      if (buf.length < 5) return
      if (buf[1] !== 0x00) return finish('proxy_error', socks5Error(buf[1]))
      // Skip the bound-address reply before handing the socket over.
      const atyp = buf[3]
      const addrLen = atyp === 0x01 ? 4 : atyp === 0x04 ? 16 : atyp === 0x03 ? buf[4] + 1 : null
      if (addrLen === null) return finish('bad_response', `bad SOCKS5 address type 0x${atyp.toString(16)}`)
      const total = 4 + addrLen + 2
      if (buf.length < total) return
      buf = buf.subarray(total)
      socket.removeListener('data', onData)
      stage = 'done'
      if (buf.length) socket.unshift(buf)
      onReady()
    }
  }

  function writeConnect() {
    const h = Buffer.from(host, 'utf8')
    socket.write(Buffer.concat([
      Buffer.from([0x05, 0x01, 0x00, 0x03, h.length]), h,
      Buffer.from([(port >> 8) & 0xff, port & 0xff]),
    ]))
  }

  socket.on('data', onData)
  socket.write(Buffer.from([0x05, 0x02, 0x00, 0x02])) // offer no-auth + user/pass
}

function socks5Error(code) {
  return {
    0x01: 'general SOCKS server failure',
    0x02: 'connection not allowed by ruleset',
    0x03: 'network unreachable',
    0x04: 'host unreachable',
    0x05: 'connection refused',
    0x06: 'TTL expired',
    0x07: 'command not supported',
    0x08: 'address type not supported',
  }[code] || `SOCKS5 error 0x${code.toString(16)}`
}

/**
 * Send the probe request and parse the reply.
 * absoluteUri=true is the plain-HTTP-through-HTTP-proxy form, where the proxy
 * routes on the request line and Proxy-Authorization rides along.
 */
function sendHttpRequest(rawSocket, proxy, target, useTls, absoluteUri, result, finish, t0) {
  const stream = useTls
    ? tls.connect({ socket: rawSocket, servername: target.hostname })
    : rawSocket

  if (useTls) {
    stream.on('error', (err) => finish('tls_error', err.message))
  }

  let body = ''
  let head = null
  let firstByte = false

  const onData = (chunk) => {
    if (!firstByte) { firstByte = true; result.ttfbMs = Date.now() - t0 }
    body += chunk.toString('latin1')
    if (head === null) {
      const end = body.indexOf('\r\n\r\n')
      if (end === -1) return
      head = body.slice(0, end)
      body = body.slice(end + 4)
      const statusLine = head.split('\r\n')[0]
      const code = Number((statusLine.match(/\s(\d{3})/) || [])[1])
      result.detail = statusLine
      if (code === 407) return finish('auth_failed', statusLine)
      if (code === 403) return finish('forbidden', statusLine)
      if (!code) return finish('bad_response', statusLine.slice(0, 80))
      if (code !== 200) return finish('proxy_error', statusLine)
    }
    tryFinishOk()
  }

  const tryFinishOk = () => {
    const ip = (body.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/) || [])[0]
    if (ip) {
      result.exitIp = ip
      finish('ok', result.detail)
    }
  }

  stream.on('data', onData)
  stream.on('end', () => {
    if (head === null) return finish(firstByte ? 'bad_response' : 'empty_response', 'connection closed early')
    tryFinishOk()
    finish('bad_response', 'no IP address found in probe response')
  })

  const requestPath = absoluteUri ? target.href : (target.pathname + target.search || '/')
  const headers = [
    `GET ${requestPath} HTTP/1.1`,
    `Host: ${target.host}`,
    'User-Agent: check-proxies/1.0',
    'Accept: */*',
    'Connection: close',
  ]
  // Only the absolute-URI form talks to the proxy directly; a tunnelled request
  // is end-to-end, so proxy credentials must not be attached there.
  if (absoluteUri && proxy.username) headers.push(`Proxy-Authorization: Basic ${basicAuth(proxy)}`)
  stream.write(headers.join('\r\n') + '\r\n\r\n')
}

function basicAuth(proxy) {
  return Buffer.from(`${proxy.username}:${proxy.password || ''}`).toString('base64')
}

// ---------------------------------------------------------------- runner

async function runPool(items, concurrency, worker, onProgress) {
  const results = new Array(items.length)
  let next = 0
  let done = 0
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    for (;;) {
      const i = next++
      if (i >= items.length) return
      results[i] = await worker(items[i])
      onProgress(++done, items.length)
    }
  })
  await Promise.all(runners)
  return results
}

function progressReporter(quiet) {
  let last = 0
  return (done, total) => {
    if (quiet) return
    const now = Date.now()
    if (done !== total && now - last < 500) return
    last = now
    process.stderr.write(`\r  checked ${done}/${total}`)
    if (done === total) process.stderr.write('\n')
  }
}

// ---------------------------------------------------------------- reporting

const STATUS_LABEL = {
  ok: 'working',
  auth_failed: 'auth rejected',
  refused: 'connection refused',
  timeout: 'timed out',
  dns_error: 'DNS failure',
  connect_error: 'connect error',
  proxy_error: 'proxy returned error',
  forbidden: 'forbidden (403)',
  tls_error: 'TLS error',
  bad_response: 'unexpected response',
  empty_response: 'closed without reply',
}

function percentile(sorted, p) {
  if (!sorted.length) return null
  const i = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))
  return sorted[i]
}

function report(results, opts, meta) {
  const ok = results.filter((r) => r.status === 'ok')
  const failed = results.filter((r) => r.status !== 'ok')

  if (!opts.quiet) {
    const rows = opts.onlyOk ? ok : results
    if (rows.length) {
      process.stdout.write('\n')
      for (const r of rows) {
        const mark = r.status === 'ok' ? '+' : '-'
        const latency = r.status === 'ok' ? `${String(r.ttfbMs ?? r.totalMs).padStart(6)}ms` : '        '
        const exit = r.exitIp ? ` exit=${r.exitIp}` : ''
        const why = r.status === 'ok' ? '' : `  ${STATUS_LABEL[r.status] || r.status}${r.detail ? `: ${r.detail}` : ''}`
        process.stdout.write(
          `${mark} ${`${r.host}:${r.port}`.padEnd(24)} ${latency}${exit}${why}\n`
        )
      }
    }
  }

  const byStatus = new Map()
  for (const r of results) byStatus.set(r.status, (byStatus.get(r.status) || 0) + 1)

  const latencies = ok.map((r) => r.ttfbMs ?? r.totalMs).filter((n) => n != null).sort((a, b) => a - b)
  const exitIps = new Set(ok.map((r) => r.exitIp).filter(Boolean))

  process.stdout.write('\n' + '='.repeat(62) + '\n')
  process.stdout.write(`Checked ${results.length} proxies in ${meta.elapsedSec}s (concurrency ${opts.concurrency}, timeout ${opts.timeout}ms)\n`)
  process.stdout.write(`Probe URL: ${opts.url}\n`)
  process.stdout.write('='.repeat(62) + '\n')
  const pct = (n) => results.length ? `${((n / results.length) * 100).toFixed(1)}%` : '0%'
  process.stdout.write(`  working        ${String(ok.length).padStart(5)}  ${pct(ok.length)}\n`)
  process.stdout.write(`  failed         ${String(failed.length).padStart(5)}  ${pct(failed.length)}\n`)

  if (failed.length) {
    process.stdout.write('\nFailure breakdown:\n')
    for (const [status, count] of [...byStatus].filter(([s]) => s !== 'ok').sort((a, b) => b[1] - a[1])) {
      process.stdout.write(`  ${(STATUS_LABEL[status] || status).padEnd(22)} ${String(count).padStart(5)}\n`)
    }
  }

  if (latencies.length) {
    process.stdout.write('\nLatency of working proxies (time to first byte):\n')
    process.stdout.write(`  min ${percentile(latencies, 0)}ms   p50 ${percentile(latencies, 50)}ms   p90 ${percentile(latencies, 90)}ms   max ${latencies[latencies.length - 1]}ms\n`)
    process.stdout.write(`  distinct exit IPs: ${exitIps.size} of ${ok.length} working\n`)
  }

  // Per-account breakdown: useful when one list mixes several credential sets.
  const accounts = new Map()
  for (const r of results) {
    const key = r.username || '(no auth)'
    if (!accounts.has(key)) accounts.set(key, { ok: 0, total: 0 })
    const a = accounts.get(key)
    a.total++
    if (r.status === 'ok') a.ok++
  }
  if (accounts.size > 1) {
    process.stdout.write('\nPer-account:\n')
    for (const [user, a] of accounts) {
      process.stdout.write(`  ${user.padEnd(18)} ${String(a.ok).padStart(4)}/${String(a.total).padEnd(4)} working  ${a.total ? ((a.ok / a.total) * 100).toFixed(0) : 0}%\n`)
    }
  }

  if (meta.invalid.length) {
    process.stdout.write(`\nSkipped ${meta.invalid.length} unparseable line(s):\n`)
    for (const bad of meta.invalid.slice(0, 10)) {
      process.stdout.write(`  line ${bad.line}: ${bad.reason} -- ${bad.text}\n`)
    }
    if (meta.invalid.length > 10) process.stdout.write(`  ...and ${meta.invalid.length - 10} more\n`)
  }
  if (meta.duplicates) process.stdout.write(`\nIgnored ${meta.duplicates} duplicate entr${meta.duplicates === 1 ? 'y' : 'ies'}.\n`)
}

function writeJson(file, results, opts, meta) {
  const payload = {
    checkedAt: new Date().toISOString(),
    probeUrl: opts.url,
    elapsedSec: meta.elapsedSec,
    total: results.length,
    working: results.filter((r) => r.status === 'ok').length,
    results, // passwords are never part of the result object
  }
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(payload, null, 2))
  process.stdout.write(`\nJSON written to ${file}\n`)
}

function writeCsv(file, results) {
  const esc = (v) => {
    const s = v == null ? '' : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const header = 'scheme,host,port,username,status,connect_ms,ttfb_ms,total_ms,exit_ip,detail'
  const lines = results.map((r) => [
    r.scheme, r.host, r.port, r.username, r.status,
    r.connectMs, r.ttfbMs, r.totalMs, r.exitIp, r.detail,
  ].map(esc).join(','))
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true })
  fs.writeFileSync(file, [header, ...lines].join('\n') + '\n')
  process.stdout.write(`CSV written to ${file}\n`)
}

// ---------------------------------------------------------------- main

async function main() {
  const opts = parseArgs(process.argv.slice(2))

  try {
    new URL(opts.url)
  } catch {
    fail(`--url is not a valid URL: ${opts.url}`)
  }

  const { proxies, invalid, duplicates } = loadList(opts.file)
  if (!proxies.length) fail(`no usable proxies found in ${opts.file}`)

  process.stderr.write(`Checking ${proxies.length} proxies from ${opts.file}...\n`)
  const started = Date.now()
  const onProgress = progressReporter(opts.quiet)

  let results = await runPool(proxies, opts.concurrency, (p) => checkProxy(p, opts), onProgress)

  // Retry failures: a proxy pool under load produces transient timeouts, and a
  // single bad attempt should not be reported as a dead node.
  for (let attempt = 1; attempt <= opts.retries; attempt++) {
    const retryIdx = results.map((r, i) => (r.status === 'ok' ? -1 : i)).filter((i) => i >= 0)
    if (!retryIdx.length) break
    process.stderr.write(`Retry ${attempt}/${opts.retries} for ${retryIdx.length} failed proxies...\n`)
    const retried = await runPool(retryIdx.map((i) => proxies[i]), opts.concurrency, (p) => checkProxy(p, opts), onProgress)
    retryIdx.forEach((origIdx, k) => {
      if (retried[k].status === 'ok') results[origIdx] = { ...retried[k], recoveredOnRetry: attempt }
    })
  }

  const meta = { elapsedSec: Number(((Date.now() - started) / 1000).toFixed(1)), invalid, duplicates }
  report(results, opts, meta)
  if (opts.json) writeJson(opts.json, results, opts, meta)
  if (opts.csv) writeCsv(opts.csv, results)

  // Non-zero exit when nothing works at all, so CI/scripts can react.
  if (!results.some((r) => r.status === 'ok')) process.exitCode = 2
}

main().catch((e) => {
  process.stderr.write(`${e?.stack || e}\n`)
  process.exit(1)
})
