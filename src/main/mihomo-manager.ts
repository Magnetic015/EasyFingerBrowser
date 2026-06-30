import { ChildProcessWithoutNullStreams, spawn } from 'child_process'
import { app } from 'electron'
import fs from 'fs'
import path from 'path'
import { MihomoProxyInfo, MihomoStatus, Profile } from '../shared/types'
import { ProxyAssignment, ProxyRouter } from './proxy-router'

interface ManagedProfileProxy {
  profile: Profile
  assignment: ProxyAssignment
}

export class MihomoManager {
  private process: ChildProcessWithoutNullStreams | null = null
  private readonly router = new ProxyRouter()
  private readonly managedProfiles = new Map<string, ManagedProfileProxy>()
  private readonly controllerPort = 9090
  private readonly logs: string[] = []
  private notify?: (channel: string, data: any) => void
  private version?: string
  private lastError?: string
  private operationQueue: Promise<unknown> = Promise.resolve()

  constructor(notify?: (channel: string, data: any) => void) {
    this.notify = notify
  }

  getStatus(): MihomoStatus {
    return {
      running: this.isRunning(),
      version: this.version,
      apiUrl: `http://127.0.0.1:${this.controllerPort}`,
      activeProfileCount: this.managedProfiles.size,
      assignedPorts: this.router.list().map((item) => item.port),
      lastLogs: [...this.logs],
      lastError: this.lastError,
    }
  }

  async ensureProfileProxy(profile: Profile): Promise<number> {
    return this.runExclusive(async () => {
      if (!profile.proxy.useMihomo) {
        throw new Error('Profile is not configured to use mihomo')
      }

      const existing = this.managedProfiles.get(profile.id)
      const assignment = this.router.assign(profile.id)
      this.managedProfiles.set(profile.id, { profile, assignment })

      if (!this.isRunning()) {
        await this.startUnlocked()
      } else if (!existing || existing.profile.updatedAt !== profile.updatedAt) {
        await this.restartUnlocked()
      }

      await this.waitForListener(assignment.port)
      return assignment.port
    })
  }

  async releaseProfile(profileId: string): Promise<void> {
    await this.runExclusive(async () => {
      if (!this.managedProfiles.has(profileId)) return
      this.managedProfiles.delete(profileId)
      this.router.release(profileId)

      if (!this.isRunning()) {
        this.emitStatus()
        return
      }

      if (this.managedProfiles.size === 0) {
        await this.stopUnlocked()
      } else {
        await this.restartUnlocked()
      }
    })
  }

  async start(): Promise<MihomoStatus> {
    return this.runExclusive(() => this.startUnlocked())
  }

  async stop(): Promise<MihomoStatus> {
    return this.runExclusive(() => this.stopUnlocked())
  }

  async restart(): Promise<MihomoStatus> {
    return this.runExclusive(() => this.restartUnlocked())
  }

  async getProxies(): Promise<MihomoProxyInfo[]> {
    if (!this.isRunning()) return []
    const data = await this.api<any>('GET', '/proxies')
    return Object.entries(data.proxies || data || {}).map(([name, info]: [string, any]) => ({
      name,
      type: info.type || info.history?.[0]?.type || 'unknown',
      now: info.now,
      delay: info.history?.[0]?.delay,
    }))
  }

  async switchProxy(groupName: string, nodeName: string): Promise<void> {
    await this.api('PUT', `/proxies/${encodeURIComponent(groupName)}`, { name: nodeName })
  }

  async testDelay(nodeName: string): Promise<number> {
    const params = new URLSearchParams({
      url: 'http://www.gstatic.com/generate_204',
      timeout: '5000',
    })
    const data = await this.api<any>('GET', `/proxies/${encodeURIComponent(nodeName)}/delay?${params}`)
    return Number(data.delay || 0)
  }

  private async startUnlocked(): Promise<MihomoStatus> {
    if (this.isRunning()) return this.getStatus()

    this.lastError = undefined
    const binary = this.resolveBinaryPath()
    if (!fs.existsSync(binary)) {
      this.lastError = `mihomo binary not found: ${binary}`
      this.emitStatus()
      throw new Error(this.lastError)
    }

    const configDir = this.getConfigDir()
    fs.mkdirSync(configDir, { recursive: true })
    this.writeConfigFile(configDir)

    const child = spawn(binary, ['-d', configDir], {
      windowsHide: true,
      cwd: configDir,
    })
    this.process = child

    child.stdout.on('data', (chunk) => this.appendLog(String(chunk)))
    child.stderr.on('data', (chunk) => this.appendLog(String(chunk)))
    child.on('exit', (code, signal) => {
      this.appendLog(`mihomo exited code=${code ?? ''} signal=${signal ?? ''}`)
      if (this.process === child) {
        this.process = null
        this.emitStatus()
      }
    })

    try {
      await this.waitUntilReady()
      for (const item of this.router.list()) {
        await this.waitForListener(item.port)
      }
      this.emitStatus()
      return this.getStatus()
    } catch (err) {
      this.lastError = String(err)
      this.emitStatus()
      throw err
    }
  }

  private async stopUnlocked(): Promise<MihomoStatus> {
    if (!this.process) {
      this.emitStatus()
      return this.getStatus()
    }

    const child = this.process

    await new Promise<void>((resolve) => {
      const timeout = setTimeout(() => {
        try { child.kill('SIGKILL') } catch {}
        resolve()
      }, 5000)

      child.once('exit', () => {
        clearTimeout(timeout)
        resolve()
      })

      try {
        child.kill('SIGTERM')
      } catch {
        clearTimeout(timeout)
        resolve()
      }
    })

    if (this.process === child) {
      this.process = null
    }
    this.emitStatus()
    return this.getStatus()
  }

  private async restartUnlocked(): Promise<MihomoStatus> {
    await this.stopUnlocked()
    if (this.managedProfiles.size > 0) {
      return this.startUnlocked()
    }
    return this.getStatus()
  }

  private isRunning(): boolean {
    return !!this.process && this.process.exitCode === null
  }

  private resolveBinaryPath(): string {
    const exe = process.platform === 'win32' ? 'mihomo-windows-amd64.exe' : 'mihomo'
    return path.join(app.getAppPath(), 'resources', 'mihomo', exe)
  }

  private getConfigDir(): string {
    return path.join(app.getPath('userData'), 'mihomo')
  }

  private writeConfigFile(configDir: string): void {
    const targetPath = path.join(configDir, 'config.yaml')
    const tmpPath = path.join(configDir, `config.${process.pid}.${Date.now()}.tmp`)
    fs.writeFileSync(tmpPath, this.generateConfig(), 'utf8')
    try {
      fs.renameSync(tmpPath, targetPath)
    } catch (err) {
      try { fs.unlinkSync(tmpPath) } catch {}
      throw err
    }
  }

  private generateConfig(): string {
    const profiles = Array.from(this.managedProfiles.values())
    const proxyLines: string[] = []
    const groupLines: string[] = []
    const listenerLines: string[] = []

    for (const item of profiles) {
      const { profile, assignment } = item
      const nodeName = this.nodeNameFor(profile)
      const proxies = nodeName ? [nodeName, 'DIRECT'] : ['DIRECT']

      if (nodeName) {
        proxyLines.push(...this.generateProxyNodeYaml(nodeName, profile))
      }

      groupLines.push(
        `  - name: ${quoteYaml(assignment.groupName)}`,
        '    type: select',
        '    proxies:',
        ...proxies.map((name) => `      - ${quoteYaml(name)}`)
      )

      listenerLines.push(
        `  - name: ${quoteYaml(`socks-${profile.id}`)}`,
        '    type: socks',
        '    listen: 127.0.0.1',
        `    port: ${assignment.port}`,
        `    proxy: ${quoteYaml(assignment.groupName)}`
      )
    }

    return [
      'mixed-port: 0',
      'allow-lan: false',
      'mode: rule',
      'log-level: info',
      `external-controller: 127.0.0.1:${this.controllerPort}`,
      '',
      'proxies:',
      proxyLines.length ? proxyLines.join('\n') : '  []',
      '',
      'proxy-groups:',
      groupLines.length ? groupLines.join('\n') : '  []',
      '',
      'listeners:',
      listenerLines.length ? listenerLines.join('\n') : '  []',
      '',
      'rules:',
      '  - MATCH,DIRECT',
      '',
    ].join('\n')
  }

  private generateProxyNodeYaml(nodeName: string, profile: Profile): string[] {
    const proxy = profile.proxy
    const lines = [
      `  - name: ${quoteYaml(nodeName)}`,
      `    type: ${proxy.type === 'http' ? 'http' : 'socks5'}`,
      `    server: ${quoteYaml(proxy.host)}`,
      `    port: ${proxy.port}`,
    ]

    if (proxy.username) lines.push(`    username: ${quoteYaml(proxy.username)}`)
    if (proxy.password) lines.push(`    password: ${quoteYaml(proxy.password)}`)
    return lines
  }

  private nodeNameFor(profile: Profile): string | null {
    if (profile.proxy.mihomoNodeName) return profile.proxy.mihomoNodeName
    if (profile.proxy.type === 'http' || profile.proxy.type === 'socks5') {
      if (profile.proxy.host && profile.proxy.port) {
        return `profile-${profile.id.slice(0, 8)}-${profile.proxy.type}`
      }
    }
    return null
  }

  private async waitUntilReady(): Promise<void> {
    const started = Date.now()
    let lastError: unknown
    while (Date.now() - started < 10000) {
      try {
        const data = await this.api<any>('GET', '/version')
        this.version = data.version || data.meta || this.version
        return
      } catch (err) {
        lastError = err
        await sleep(200)
      }
    }
    throw new Error(`mihomo API did not become ready: ${String(lastError)}`)
  }

  private async waitForListener(port: number): Promise<void> {
    const started = Date.now()
    let lastError: unknown
    while (Date.now() - started < 10000) {
      try {
        const socket = await import('net').then((net) => net.connect(port, '127.0.0.1'))
        await new Promise<void>((resolve, reject) => {
          socket.once('connect', () => {
            socket.destroy()
            resolve()
          })
          socket.once('error', reject)
          socket.setTimeout(1000, () => {
            socket.destroy()
            reject(new Error('listener probe timeout'))
          })
        })
        return
      } catch (err) {
        lastError = err
        await sleep(200)
      }
    }
    throw new Error(`mihomo listener 127.0.0.1:${port} did not become ready: ${String(lastError)}`)
  }

  private async api<T>(method: string, pathName: string, body?: any): Promise<T> {
    const response = await fetch(`http://127.0.0.1:${this.controllerPort}${pathName}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    })
    if (!response.ok) throw new Error(`mihomo API ${method} ${pathName} failed: ${response.status}`)
    const text = await response.text()
    return (text ? JSON.parse(text) : undefined) as T
  }

  private appendLog(line: string): void {
    for (const item of line.split(/\r?\n/)) {
      if (!item.trim()) continue
      this.logs.push(item)
    }
    while (this.logs.length > 100) this.logs.shift()
  }

  private emitStatus(): void {
    this.notify?.('mihomo:statusChanged', this.getStatus())
  }

  private runExclusive<T>(operation: () => Promise<T>): Promise<T> {
    const run = this.operationQueue.then(operation, operation)
    this.operationQueue = run.catch(() => {})
    return run
  }
}

function quoteYaml(value: string): string {
  return JSON.stringify(value)
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
