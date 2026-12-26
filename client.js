window.__ModuleLoader__.load({
  id: 'dsh-astra-sound-notify',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const dictionaries = {
      en: {
        notifySubagents: 'Play a sound when a subagent finishes',
        help: 'This only controls the sound; subagent messages remain visible.',
        on: 'Subagent sounds enabled.',
        off: 'Subagent sounds disabled.',
        refused: 'Could not save this setting. Check whether another configuration layer overrides it.',
        failed: 'Could not save this setting. Please try again.',
        loading: 'Loading this setting…',
        unavailable: 'This setting is not available yet. Reopen this page to try again.',
      },
      zh: {
        notifySubagents: '子代理完成时播放提示音',
        help: '此选项只控制提示音；子代理消息仍会显示。',
        on: '已开启子代理提示音。',
        off: '已关闭子代理提示音。',
        refused: '无法保存此设置，请检查是否被其他配置层覆盖。',
        failed: '保存失败，请重试。',
        loading: '正在加载此设置…',
        unavailable: '此设置暂不可用，请重新打开此页面再试。',
      },
    }
    const UNAVAILABLE_STATE = Object.freeze({ status: 'unavailable', writable: false })

    function NotifySubagentsSetting({ control, t }) {
      const [busy, setBusy] = React.useState(false)
      const [message, setMessage] = React.useState('')
      const translate = typeof t === 'function'
        ? t
        : (key) => dictionaries.zh[key] ?? key
      const subscribe = React.useCallback(
        (listener) => control ? control.subscribe(listener) : () => {},
        [control],
      )
      const getSnapshot = React.useCallback(
        () => control ? control.getSnapshot() : UNAVAILABLE_STATE,
        [control],
      )
      const state = React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
      const checked = state?.value?.notifySubagents === true
      const ready = state?.status === 'ready' && state?.writable
        && Number.isFinite(state?.revision) && typeof control?.mutate === 'function'

      async function change(event) {
        const next = event.currentTarget.checked
        setBusy(true)
        setMessage('')
        try {
          const accepted = await control.mutate([
            { op: 'set', path: ['notifySubagents'], value: next },
          ], state.revision)
          setMessage(accepted ? translate(next ? 'on' : 'off') : translate('refused'))
        } catch {
          setMessage(translate('failed'))
        } finally {
          setBusy(false)
        }
      }

      return h('div', { style: { display: 'grid', gap: 8, padding: '12px 0' } },
        h('label', { style: { display: 'flex', alignItems: 'center', gap: 12 } },
          h('button', {
            type: 'button',
            role: 'switch',
            'aria-checked': checked,
            'aria-label': translate('notifySubagents'),
            disabled: !ready || busy,
            onClick: (event) => { void change({ currentTarget: { checked: !checked } }) },
            style: {
              width: 40,
              height: 24,
              border: 0,
              borderRadius: 999,
              padding: 3,
              background: checked ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-border-l1)',
              opacity: ready && !busy ? 1 : 0.55,
              cursor: ready && !busy ? 'pointer' : 'not-allowed',
            },
          }, h('span', {
            style: {
              display: 'block',
              width: 18,
              height: 18,
              borderRadius: '50%',
              background: 'var(--dsw-alias-bg-layer-1)',
              transform: checked ? 'translateX(16px)' : 'translateX(0)',
              transition: 'transform 120ms ease',
            },
          })),
          h('span', null, translate('notifySubagents')),
        ),
        h('small', { 'aria-live': 'polite', style: { opacity: 0.75 } },
          message || (ready ? translate('help') : translate(state?.status === 'unavailable' ? 'unavailable' : 'loading'))),
      )
    }

    return {
      inject: ['slots', 'locale', 'configForms'],
      apply(ctx) {
        ctx.effect(() => {
          const disposers = Object.entries(dictionaries)
            .map(([locale, dict]) => ctx.locale.register('soundNotify', locale, dict))
          return () => { for (const dispose of disposers) dispose() }
        }, 'sound-notify: locale')
        // Read the shared form controller directly: it owns the live value for
        // this entry and is the same controller the Plugins page gives a row.
        const control = ctx.get('configForms').get('sound-notify')
        const render = ({ view, t }) => view === 'page'
          ? h(NotifySubagentsSetting, { control, t })
          : null
        ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
          name: 'plugins.bundle.config',
          key: 'dsh-astra-sound-notify',
          locale: 'soundNotify',
        }, render))
        ctx.slots.inject('plugins.row.config', () => ctx.slots.register({
          name: 'plugins.row.config',
          key: 'dsh-astra-sound-notify#sound-notify',
          locale: 'soundNotify',
        }, render))
      },
    }
  },
})
