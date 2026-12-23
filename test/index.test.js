import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

// Config's Schemastery peer is supplied by DSH, not installed in this
// standalone workspace. Load the same runtime source with only that schema
// declaration removed so these tests can run without modifying the package.
const source = (await readFile(new URL('../index.js', import.meta.url), 'utf8'))
  .replace("import Schema from '@deepseek-ai/schemastery'\n", '')
  .replace(/export const Config = Schema\.object\(\{[\s\S]*?\n\}\)\n/, '')
  .replace(/const BUNDLED_SOUND = .*\n/, "const BUNDLED_SOUND = ''\n")
const { apply } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)

function harness({ config = {}, origins = {} } = {}) {
  let listener
  const sounds = []
  const previousDryRun = process.env.DSH_SOUND_NOTIFY_DRYRUN
  const previousLog = console.log
  process.env.DSH_SOUND_NOTIFY_DRYRUN = '1'
  console.log = (line) => sounds.push(line)

  const dispose = apply({
    get: (name) => name === 'sessions'
      ? { get: (id) => origins[id] ? { header: { origin: origins[id] } } : undefined }
      : undefined,
    on: (event, callback) => {
      assert.equal(event, 'agent/status')
      listener = callback
      return () => { listener = undefined }
    },
  }, config)

  return {
    sounds,
    emit: (id, status = 'idle') => listener?.({ agent: { id }, status }),
    dispose: () => {
      dispose?.()
      console.log = previousLog
      if (previousDryRun === undefined) delete process.env.DSH_SOUND_NOTIFY_DRYRUN
      else process.env.DSH_SOUND_NOTIFY_DRYRUN = previousDryRun
    },
  }
}

test('notifies on child sessions by default', () => {
  const h = harness({ origins: { child: 'subagent' } })
  const now = Date.now
  Date.now = () => 10_000
  try {
    h.emit('child')
    assert.deepEqual(h.sounds, ['[sound-notify] chime'])
  } finally {
    Date.now = now
    h.dispose()
  }
})

test('filters child sessions when notifySubagents is false', () => {
  const h = harness({ config: { notifySubagents: false }, origins: { child: 'subagent', main: undefined } })
  const now = Date.now
  let clock = 10_000
  Date.now = () => clock
  try {
    h.emit('child')
    assert.deepEqual(h.sounds, [])
    h.emit('main')
    assert.deepEqual(h.sounds, ['[sound-notify] chime'])
    clock += 1_300
    h.emit('child', 'running')
    assert.equal(h.sounds.length, 1)
  } finally {
    Date.now = now
    h.dispose()
  }
})

test('reads the volatile setting on every turn', () => {
  let notifySubagents = true
  const h = harness({ config: { notifySubagents: { get: () => notifySubagents } }, origins: { child: 'subagent' } })
  const now = Date.now
  let clock = 10_000
  Date.now = () => clock
  try {
    h.emit('child')
    assert.equal(h.sounds.length, 1)
    notifySubagents = false
    clock += 1_300
    h.emit('child')
    assert.equal(h.sounds.length, 1)
  } finally {
    Date.now = now
    h.dispose()
  }
})
