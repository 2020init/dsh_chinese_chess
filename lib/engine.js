/**
 * Minimal UCI engine wrapper (Host side).
 *
 * One process, one search at a time: UCI has no request ids, so concurrent
 * searches would interleave `info`/`bestmove` and confuse the parser. Callers
 * share one instance and queue through `search()`.
 */
import { spawn } from 'node:child_process'

const DEFAULT_TIMEOUT_MS = 20_000

export class UciEngine {
  constructor({ path, args = [], threads = 1, hashMb = 64, timeoutMs = DEFAULT_TIMEOUT_MS }) {
    this.path = path
    this.args = args
    this.threads = threads
    this.hashMb = hashMb
    this.timeoutMs = timeoutMs
    this.proc = null
    this.buffer = ''
    this.waiters = []
    this.info = null
    this.queue = Promise.resolve()
    this.ready = false
  }

  #onLine(line) {
    // Never touch this.buffer here: #onData is mid-loop over the chunk and owns it.
    if (line.startsWith('id name ')) this.engineName = line.slice(8).trim()
    const waiters = this.waiters
    for (const waiter of waiters) {
      if (waiter.match(line)) {
        this.waiters = this.waiters.filter((w) => w !== waiter)
        waiter.resolve(line)
        return
      }
    }
    if (line.startsWith('info ') && this.onInfo) this.onInfo(parseInfo(line))
  }

  #onData(chunk) {
    this.buffer += chunk.toString('utf8')
    let index
    while ((index = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, index).replace(/\r$/, '').trim()
      this.buffer = this.buffer.slice(index + 1)
      if (line) this.#onLine(line)
    }
  }

  #wait(match, timeoutMs = this.timeoutMs, label = 'engine') {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w.timer !== timer)
        reject(new Error(`${label} timed out after ${timeoutMs}ms`))
      }, timeoutMs)
      this.waiters.push({ match, resolve, timer })
    })
  }

  #send(command) {
    if (!this.proc || this.proc.killed) throw new Error('engine is not running')
    this.proc.stdin.write(command + '\n')
  }

  async start() {
    if (this.proc) return this
    this.proc = spawn(this.path, this.args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
    this.proc.stdout.on('data', (chunk) => this.#onData(chunk))
    this.proc.stderr.on('data', () => {})
    this.proc.on('exit', () => {
      this.proc = null
      this.ready = false
      for (const waiter of this.waiters.splice(0)) waiter.resolve('__exit__')
    })

    const uciok = this.#wait((line) => line === 'uciok', this.timeoutMs, 'uci handshake')
    this.#send('uci')
    await uciok

    if (this.threads > 0) this.#send(`setoption name Threads value ${this.threads}`)
    if (this.hashMb > 0) this.#send(`setoption name Hash value ${this.hashMb}`)
    this.#send('ucinewgame')

    const readyok = this.#wait((line) => line === 'readyok', this.timeoutMs, 'isready')
    this.#send('isready')
    await readyok

    this.ready = true
    return this
  }

  /** Search one position. Resolves with { bestMove, score, depth, pv, elapsedMs }. */
  search(fen, { depth, movetimeMs, skill } = {}) {
    const run = async () => {
      await this.start()
      this.info = null
      this.onInfo = (info) => {
        this.info = info
        if (this.progress) this.progress(info)
      }

      if (typeof skill === 'number') this.#send(`setoption name Skill Level value ${Math.max(0, Math.min(20, skill))}`)
      this.#send(`position fen ${fen}`)
      const started = Date.now()
      const bestmove = this.#wait((line) => line.startsWith('bestmove'), (movetimeMs ?? 5000) + 15_000, 'search')
      this.#send(`go ${movetimeMs ? `movetime ${movetimeMs}` : `depth ${depth ?? 10}`}`)
      const line = await bestmove
      this.onInfo = null
      const move = line.split(/\s+/)[1] ?? null
      return {
        bestMove: move && move !== '0000' ? move : null,
        score: this.info ? this.info.score : null,
        depth: this.info ? this.info.depth : null,
        pv: this.info ? this.info.pv : [],
        elapsedMs: Date.now() - started,
      }
    }
    // serialize: one search at a time, failures do not poison the queue
    const result = this.queue.then(run, run)
    this.queue = result.catch(() => {})
    return result
  }

  async stop() {
    if (!this.proc) return
    try {
      this.#send('stop')
    } catch {
      /* already gone */
    }
    this.proc = null
    this.ready = false
  }

  async quit() {
    if (!this.proc) return
    const proc = this.proc
    this.proc = null
    try {
      proc.stdin.write('quit\n')
    } catch {
      /* ignore */
    }
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        try {
          proc.kill()
        } catch {
          /* ignore */
        }
        resolve()
      }, 1500)
      proc.on('exit', () => {
        clearTimeout(timer)
        resolve()
      })
    })
  }
}

export function parseInfo(line) {
  const out = { depth: null, score: null, pv: [] }
  const tokens = line.split(/\s+/)
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i] === 'depth') out.depth = Number(tokens[++i])
    else if (tokens[i] === 'score') {
      const kind = tokens[++i]
      const value = Number(tokens[++i])
      out.score = { type: kind, value }
    } else if (tokens[i] === 'pv') {
      out.pv = tokens.slice(i + 1)
      break
    }
  }
  return out
}
