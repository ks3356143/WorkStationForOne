export class SessionStartGate {
  private readonly starting = new Set<string>()

  reserve(sessionId: string): () => void {
    if (this.starting.has(sessionId)) {
      throw new Error('这个会话还在进行中，先等待完成')
    }
    this.starting.add(sessionId)
    let released = false
    return () => {
      if (released) return
      released = true
      this.starting.delete(sessionId)
    }
  }

  has(sessionId: string): boolean {
    return this.starting.has(sessionId)
  }
}
