export interface ProxyAssignment {
  profileId: string
  port: number
  groupName: string
}

export class ProxyRouter {
  private readonly startPort = 17891
  private readonly endPort = 17990
  private assignments = new Map<string, ProxyAssignment>()
  private usedPorts = new Set<number>()
  private nextPort = this.startPort

  assign(profileId: string): ProxyAssignment {
    const existing = this.assignments.get(profileId)
    if (existing) return existing

    const port = this.allocatePort()
    const assignment: ProxyAssignment = {
      profileId,
      port,
      groupName: `profile-${profileId}`,
    }
    this.assignments.set(profileId, assignment)
    this.usedPorts.add(port)
    return assignment
  }

  release(profileId: string): void {
    const assignment = this.assignments.get(profileId)
    if (!assignment) return
    this.usedPorts.delete(assignment.port)
    this.assignments.delete(profileId)
  }

  get(profileId: string): ProxyAssignment | undefined {
    return this.assignments.get(profileId)
  }

  list(): ProxyAssignment[] {
    return Array.from(this.assignments.values())
  }

  private allocatePort(): number {
    for (let i = 0; i <= this.endPort - this.startPort; i++) {
      const port = this.nextPort
      this.nextPort += 1
      if (this.nextPort > this.endPort) this.nextPort = this.startPort
      if (!this.usedPorts.has(port)) return port
    }
    throw new Error(`No available mihomo proxy ports in ${this.startPort}-${this.endPort}`)
  }
}
