// 冒烟后置独立注入片段：由 smoke.cjs 在主模板之后单独 executeJavaScript 执行（Node 侧参数插值）。
module.exports = (wsJson) => `(async () => {
      const WS = ${wsJson};
      const checks = []
      const check = (name, ok, detail = '') => checks.push({ name, ok, detail })
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
      const byText = (sel, text) =>
        [...document.querySelectorAll(sel)].find((el) => el.textContent.includes(text))
      const waitFor = async (fn, timeout = 4000) => {
        const started = Date.now()
        while (Date.now() - started < timeout) {
          try { if (await fn()) return true } catch {}
          await sleep(120)
        }
        return false
      }
      const list0 = await window.ws.provider.list()
      const claude0 = list0.filter((p) => p.target === 'claude')
      const second = await window.ws.provider.save({
        name: '备用冒烟', target: 'claude', wireApi: 'responses',
        baseUrl: 'https://api.deepseek.com', model: 'deepseek-chat', priority: 5
      })
      await window.ws.provider.setActive('claude', claude0[0]?.id ?? null)
      const fb = await window.ws.provider.fallbackFor('claude')
      check('fallbackFor 返回非激活备用', !!fb && fb.id === second.id, fb ? fb.name : 'null')
      const list1 = await window.ws.provider.list()
      const savedSecond = list1.find((p) => p.id === second.id)
      check('备用优先级落库', savedSecond?.priority === 5, String(savedSecond?.priority))
      await window.ws.provider.setActive('claude', null)
      return { checks }
    })()`
