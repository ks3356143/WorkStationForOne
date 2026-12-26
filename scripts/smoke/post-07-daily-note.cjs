// 冒烟后置独立注入片段：由 smoke.cjs 在主模板之后单独 executeJavaScript 执行，勿并入 01–17 主模板。
module.exports = `(async () => {
      const checks = []
      const check = (name, ok, detail = '') => checks.push({ name, ok, detail: String(detail).slice(0, 100) })
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
      const all = (sel) => [...document.querySelectorAll(sel)]
      const one = (sel) => document.querySelector(sel)
      const waitFor = async (fn, timeout = 3000) => {
        const started = Date.now()
        while (Date.now() - started < timeout) { try { if (await fn()) return true } catch {} await sleep(120) }
        return false
      }
      const navToday = all('.w1-navitem').find((el) => el.querySelector('.w1-navtext b')?.textContent?.trim() === '今日')
      navToday?.click()
      await sleep(500)
      const btn = one('button[aria-label="打开今日日记"]')
      check('今日视图有今日日记入口', !!btn, btn ? 'ok' : 'missing')
      btn?.click()
      const opened = await waitFor(() => one('.w1-navitem.on .w1-navtext b')?.textContent?.trim() === '笔记', 2000)
      const key = new Date().toLocaleDateString('sv-SE')
      const title = key + ' 日记'
      const found = await waitFor(async () => (await window.ws.notes.search(title, 5, '日记')).some((n) => n.text.split('\\n')[0] === title), 2000)
      check('今日日记创建并打开', opened && found, title)
      return { checks }
    })()`
