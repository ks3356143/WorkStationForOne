// 面板加载错误态 runPage 包装：body 为 post-12 里的步骤脚本，拼接后与拆分前逐字一致。
module.exports = (body) =>
  `(async () => {
        const checks = []
        const check = (name, ok, detail = '') => checks.push({ name, ok, detail })
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
        const all = (sel) => [...document.querySelectorAll(sel)]
        const one = (sel) => document.querySelector(sel)
        const byText = (sel, text) =>
      all(sel).find(
        (el) => el.textContent.includes(text) && !el.closest('[data-active="false"]')
      )
        const waitFor = async (fn, timeout = 6000) => {
          const started = Date.now()
          while (Date.now() - started < timeout) {
            try { if (await fn()) return true } catch {}
            await sleep(120)
          }
          return false
        }
        const currentLocalModel = () =>
          all('.w1-setpane')
            .find((pane) => getComputedStyle(pane).position !== 'absolute')
            ?.querySelector('.w1-localmodel') ?? null
        const esc = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
        const closeFleet = async () => {
          if (one('.w1-fleetsheet')) { one('.w1-fleetclose')?.click(); await waitFor(() => !one('.w1-fleetsheet')) }
        }
        const openFleet = async () => {
          await closeFleet()
          one('.w1-st-fleet')?.click()
          await waitFor(() => !!one('.w1-fleetsheet'))
          await sleep(300)
        }
        const activateTab = async (label) => {
          for (let i = 0; i < 2; i++) {
            const b = byText('.w1-fleetheadmeta .w1-capmini', label)
            if (b?.classList.contains('pri')) return
            b?.click()
            await waitFor(() => byText('.w1-fleetheadmeta .w1-capmini', label)?.classList.contains('pri'), 2000)
          }
        }
        const closeSettings = async () => {
          // App 的全局 Esc 是 if/else 链：舰队 / 提醒面板开着时，Esc 先关它们。循环按几次，
          // 仍关不掉就直接点遮罩（SettingsSheet 的遮罩 mousedown 会关闭自己）。
          for (let i = 0; i < 3; i++) {
            if (!one('.w1-settings-sheet')) return
            esc()
            await waitFor(() => !one('.w1-settings-sheet'), 1200)
          }
          if (one('.w1-settings-sheet')) {
            // 只点「包着设置面板的那个遮罩」，避免点掉别处先匹配到的弹层遮罩。
            const sheet = one('.w1-settings-sheet')
            const backdrop = all('.w1-modalbackdrop').find((el) => el.contains(sheet))
            backdrop?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
            await waitFor(() => !one('.w1-settings-sheet'), 2000)
          }
        }
        const openSettings = async () => {
          // 反复「关→开」直到真的出现错误态卡片：旧实例不会重新读取（探针已确认 handler 生效）。
          for (let attempt = 0; attempt < 3; attempt++) {
            await closeSettings()
            // 关掉后等退场动画结束再开：还在退场的同一个 key 会被 AnimatePresence 复用，状态不重置。
            await sleep(80)
            one('.w1-settings')?.click()
            await waitFor(() => !!one('.w1-settings-sheet'))
            const errored = await waitFor(
              () => all('.w1-localmodel').some((card) => !!card.querySelector('.w1-loaderr')),
              1500
            )
            if (errored) return
          }
          await waitFor(() => Boolean(currentLocalModel()), 3000)
          await sleep(300)
        }
        ` +
  body +
  `
        return { checks }
      })()`
