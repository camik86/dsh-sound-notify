/**
 * Play a short chime when an agent finishes a turn.
 *
 * The Host emits `agent/status` with `running` when a turn starts and `idle`
 * when it closes, so a run → idle transition of the same agent is the moment
 * a reply is ready (a background job that ends the turn counts too). The
 * chime is played by a detached system process, so it never delays the agent
 * loop and it also fires for sessions this page is not showing.
 *
 * Set `notifySubagents: false` in the plugin row config to silence child-agent
 * sessions while retaining notifications from regular sessions.
 */
import { spawn } from 'node:child_process'
import { appendFileSync, existsSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import Schema from '@deepseek-ai/schemastery'

export const Config = Schema.object({
  enabled: Schema.boolean().default(true).description('Whether turn-end sounds are enabled.'),
  sound: Schema.string().default('system').description('system, beep, or an absolute sound-file path.'),
  cooldownMs: Schema.number().default(1200).description('Minimum time between sounds in milliseconds.'),
  notifySubagents: Schema.boolean().default(true).volatile().description('Whether to play sounds for subagent sessions.'),
})

export const inject = ['sessions']

// A chime that ships with the plugin: two notes, short, mixed to stay audible
// without being startling. The Windows media files are only a fallback.
const BUNDLED_SOUND = fileURLToPath(new URL('assets/done.wav', import.meta.url))
const WINDOWS_POWERSHELL = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'
const MACOS_SOUND = '/System/Library/Sounds/Glass.aiff'

function systemSound() {
  const candidates = process.platform === 'win32'
    ? [BUNDLED_SOUND, 'C:\\Windows\\Media\\chimes.wav']
    : process.platform === 'darwin'
      ? [BUNDLED_SOUND, MACOS_SOUND]
      : [BUNDLED_SOUND]
  return candidates.find((file) => existsSync(file)) ?? ''
}

// A tiny diagnostic trail, so "did the plugin see the turn end?" is answerable
// without a debugger. Kept in the OS temp directory, never in the package.
const LOG = join(tmpdir(), 'dsh-astra-sound-notify.log')
const LOG_LIMIT = 64 * 1024

function trace(line) {
  try {
    if (existsSync(LOG) && statSync(LOG).size > LOG_LIMIT) writeFileSync(LOG, '')
    appendFileSync(LOG, `${new Date().toISOString()} pid=${process.pid} ${line}\n`)
  } catch {
    // Diagnostics must never break the plugin.
  }
}

function detached(command, args) {
  try {
    // Not `detached`: a detached child on Windows returns from PlaySync almost
    // immediately without producing audio (measured: ~0.16 s instead of playing
    // the file). `unref` is enough to keep the Host from waiting for it.
    const child = spawn(command, args, { stdio: 'ignore', windowsHide: true })
    child.on('error', (error) => trace(`spawn error ${command}: ${error.message}`))
    child.on('exit', (code, signal) => trace(`player exit code=${code} signal=${signal}`))
    child.unref()
  } catch (error) {
    trace(`spawn threw ${command}: ${error.message}`)
  }
}

function shell(command) {
  return existsSync(WINDOWS_POWERSHELL) ? WINDOWS_POWERSHELL : command
}

function beep() {
  if (process.platform === 'win32') {
    detached(shell('powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', '[console]::beep(880, 140)'])
    return
  }
  detached('sh', ['-c', "printf '\\a'"])
}

function play(options) {
  const sound = options.sound

  // Test seam: exercise the wiring without making noise.
  if (process.env.DSH_SOUND_NOTIFY_DRYRUN === '1') {
    console.log('[sound-notify] chime')
    return
  }

  if (sound === 'beep') {
    beep()
    return
  }

  const file = sound === 'system' ? systemSound() : sound

  if (process.platform === 'win32') {
    if (!file || !existsSync(file)) {
      beep()
      return
    }
    const literal = file.replace(/'/g, "''")
    detached(shell('powershell.exe'), [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `(New-Object System.Media.SoundPlayer '${literal}').PlaySync()`,
    ])
    return
  }

  if (process.platform === 'darwin') {
    if (!file || !existsSync(file)) {
      beep()
      return
    }
    detached('afplay', [file])
    return
  }

  if (!file || !existsSync(file)) {
    beep()
    return
  }
  detached('sh', ['-c', `paplay ${JSON.stringify(file)} || aplay ${JSON.stringify(file)} || printf '\\a'`])
}

export function apply(ctx, config = {}) {
  const options = {
    enabled: config.enabled !== false,
    sound: typeof config.sound === 'string' && config.sound !== '' ? config.sound : 'system',
    cooldownMs: Number.isFinite(config.cooldownMs) && config.cooldownMs >= 0 ? config.cooldownMs : 1200,
  }
  if (!options.enabled) {
    trace('apply: disabled by config')
    return
  }
  trace('apply: enabled')

  let lastChime = 0
  const sessions = ctx.get('sessions')

  const dispose = ctx.on('agent/status', (payload) => {
    const agent = payload?.agent
    if (agent === undefined || agent === null) return
    // `idle` is only emitted on a transition, so it means a turn just closed.
    if (payload.status !== 'idle') return

    // Child sessions carry origin=subagent in their durable session header.
    // Keep notifications enabled if the optional store or session is not
    // available, rather than accidentally suppressing a main-agent chime.
    const notifySubagents = typeof config.notifySubagents?.get === 'function'
      ? config.notifySubagents.get()
      : config.notifySubagents !== false
    if (!notifySubagents && sessions?.get(agent.id)?.header?.origin === 'subagent') return

    const now = Date.now()
    // Several agents may settle together; one chime is enough.
    if (now - lastChime < options.cooldownMs) return
    lastChime = now
    trace('chime')
    play(options)
  })

  return () => {
    if (typeof dispose === 'function') dispose()
  }
}
