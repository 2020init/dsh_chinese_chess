/* WebAudio blips: no asset files, no dependencies. */

export const sound = {
  ctx: null,
  on: true,
  ensure() {
    if (this.ctx) return this.ctx
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return null
    try {
      this.ctx = new AC()
    } catch {
      this.ctx = null
    }
    return this.ctx
  },
  tone(freq, duration, type, gain) {
    const ctx = this.ensure()
    if (!ctx) return
    const osc = ctx.createOscillator()
    const amp = ctx.createGain()
    osc.type = type
    osc.frequency.value = freq
    const now = ctx.currentTime
    amp.gain.setValueAtTime(gain, now)
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    osc.connect(amp)
    amp.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + duration)
  },
  play(kind) {
    if (!this.on) return
    if (kind === 'move') this.tone(660, 0.07, 'sine', 0.05)
    else if (kind === 'capture') this.tone(220, 0.14, 'triangle', 0.08)
    else if (kind === 'check') {
      this.tone(920, 0.12, 'sine', 0.06)
      setTimeout(() => {
        if (this.on) this.tone(700, 0.16, 'sine', 0.06)
      }, 130)
    }
  },
}
