// 冒烟后置独立注入片段：由 smoke.cjs 在主模板之后单独 executeJavaScript 执行，勿并入 01–17 主模板。
module.exports = `(async () => {
      const checks = []
      const check = (name, ok, detail = '') => checks.push({ name, ok, detail: String(detail).slice(0, 100) })
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
      const all = (sel) => [...document.querySelectorAll(sel)]
      const one = (sel) => document.querySelector(sel)
      const byText = (sel, text) =>
      all(sel).find(
        (el) => el.textContent.includes(text) && !el.closest('[data-active="false"]')
      )
      const waitFor = async (fn, timeout = 4000) => {
        const started = Date.now()
        while (Date.now() - started < timeout) { try { if (await fn()) return true } catch {} await sleep(120) }
        return false
      }
      const esc = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
      const navRoots = { 今日: '.w1-main', 任务: '.w1-todos' }
      const navTo = async (label) => {
        all('.w1-navitem').find((el) => el.querySelector('.w1-navtext b')?.textContent?.trim() === label)?.click()
        await waitFor(() => {
          const activeLabel = document.querySelector('.w1-navitem.on .w1-navtext b')?.textContent?.trim()
          return activeLabel === label && Boolean(one(navRoots[label] ?? '.w1-main'))
        })
      }

      await navTo('今日')
      const breathBtn = one('button[aria-label="打开呼吸引导"]')
      check('今日有呼吸引导入口', !!breathBtn, breathBtn ? 'ok' : 'missing')
      breathBtn?.click()
      const breathOpen = await waitFor(() => !!one('.w1-breath-box'))
      check('呼吸引导可打开', breathOpen, one('.w1-breath-orb') ? 'orb' : 'missing')
      esc()
      await waitFor(() => !one('.w1-breath-box'))

      const anyBtn = one('.w1-btn')
      const easing = anyBtn ? getComputedStyle(anyBtn).transitionTimingFunction : ''
      check('按钮弹簧回弹缓动', easing.includes('1.56'), easing.slice(0, 40))

      await navTo('任务')
      const scrollBehavior = one('.w1-todoscroll') ? getComputedStyle(one('.w1-todoscroll')).scrollBehavior : ''
      check('任务列表平滑滚动', scrollBehavior === 'smooth', scrollBehavior)

      if (one('.w1-settings-sheet')) { esc(); await waitFor(() => !one('.w1-settings-sheet')) }
      one('.w1-settings')?.click()
      await waitFor(() => !!one('.w1-settings-sheet'))
      await sleep(300)
      const chimeRow = byText('.w1-setrow', '完成提示音')
      check('设置页有完成提示音开关', !!chimeRow, chimeRow ? 'ok' : 'missing')
      esc()
      await waitFor(() => !one('.w1-settings-sheet'))
      return { checks }
    })()`
