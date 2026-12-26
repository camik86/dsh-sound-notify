import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const React = {
  createElement(type, props, ...children) {
    return { type, props: props ?? {}, children }
  },
  useState(initial) {
    return [typeof initial === 'function' ? initial() : initial, () => {}]
  },
  useCallback(fn) {
    return fn
  },
  useSyncExternalStore(_subscribe, getSnapshot) {
    return getSnapshot()
  },
}

const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')
let moduleRecord
globalThis.window = {
  __ModuleLoader__: {
    load(record) {
      moduleRecord = record
    },
  },
}
await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)

function setup(snapshot) {
  const calls = []
  const controller = {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      calls.push(['subscribe', listener])
      return () => {}
    },
    async mutate(ops, expectedRevision) {
      calls.push(['mutate', ops, expectedRevision])
      snapshot = { ...snapshot, revision: snapshot.revision + 1, value: { notifySubagents: ops[0].value } }
      return true
    },
  }
  const slots = []
  const locales = []
  const ctx = {
    effect(fn) {
      fn()
    },
    locale: {
      register(ns, locale, dict) {
        locales.push([ns, locale, dict])
        return () => {}
      },
    },
    slots: {
      inject(name, fn) {
        fn()
      },
      register(options, component) {
        slots.push({ options, component })
        return () => {}
      },
    },
    get(name) {
      if (name !== 'configForms') return undefined
      return { get: (namespace) => namespace === 'sound-notify' ? controller : undefined }
    },
  }
  const plugin = moduleRecord.factory((name) => {
    if (name === 'react') return React
    throw new Error(`unexpected require: ${name}`)
  })
  assert.ok(plugin.inject.includes('configForms'))
  plugin.apply(ctx)
  return { calls, controller, slots, locales }
}

function findButton(node) {
  if (!node || typeof node !== 'object') return undefined
  if (typeof node.type === 'function') return findButton(node.type(node.props))
  if (node.type === 'button' && node.props.role === 'switch') return node
  for (const child of node.children ?? []) {
    const found = findButton(child)
    if (found) return found
  }
}

test('registers the switch on the bundle and row configuration pages', () => {
  const { slots, locales } = setup({ status: 'ready', writable: true, revision: 3, value: { notifySubagents: true } })
  assert.deepEqual(slots.map(({ options }) => [options.name, options.key]), [
    ['plugins.bundle.config', 'dsh-astra-sound-notify'],
    ['plugins.row.config', 'dsh-astra-sound-notify#sound-notify'],
  ])
  assert.deepEqual(locales.map(([ns, locale]) => [ns, locale]), [['soundNotify', 'en'], ['soundNotify', 'zh']])
})

test('renders an enabled switch and writes the new value with the current revision', async () => {
  const { calls, slots } = setup({ status: 'ready', writable: true, revision: 3, value: { notifySubagents: true } })
  const { component } = slots[0]
  const tree = component({ view: 'page', t: (key) => key })
  const button = findButton(tree)
  assert.ok(button)
  assert.equal(button.props['aria-checked'], true)
  assert.equal(button.props.disabled, false)
  button.props.onClick({})
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(calls.find(([kind]) => kind === 'mutate'), [
    'mutate', [{ op: 'set', path: ['notifySubagents'], value: false }], 3,
  ])
})

test('disables the switch until the settings form is ready', () => {
  const { slots } = setup({ status: 'loading', writable: false, revision: undefined, value: undefined })
  const tree = slots[1].component({ view: 'page', t: (key) => key })
  assert.equal(findButton(tree).props.disabled, true)
})
