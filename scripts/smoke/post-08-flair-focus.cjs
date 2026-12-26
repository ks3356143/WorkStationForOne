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
      const waitFor = async (fn, timeout = 3000) => {
        const started = Date.now()
        while (Date.now() - started < timeout) { try { if (await fn()) return true } catch {} await sleep(120) }
        return false
      }
      const navToday = all('.w1-navitem').find((el) => el.querySelector('.w1-navtext b')?.textContent?.trim() === '今日')
      navToday?.click()
      await sleep(500)
      const rings = all('.w1-timeprog .w1-tpring')
      check('今日进度环渲染（今日/今年）', rings.length === 2 && (one('.w1-timeprog')?.getAttribute('aria-label') ?? '').includes('%'), rings.length + ' 环')
      check('卡片聚光描边层存在', !!one('.w1-card .w1-spotborder'), one('.w1-card .w1-spotborder') ? 'ok' : 'missing')
      const tiltCard = one('.w1-bento .w1-card')
      if (tiltCard) tiltCard.style.animation = 'none'
      await sleep(80)
      const cardTransform = tiltCard ? getComputedStyle(tiltCard).transform : ''
      check('今日卡片不再 3D 微倾', !cardTransform.includes('matrix3d'), cardTransform.slice(0, 30))
      const shiftLayer = one('.w1-card .w1-shiftlayer')
      const shiftTransform = shiftLayer ? getComputedStyle(shiftLayer).transform : 'none'
      const shiftSkewed = shiftTransform.startsWith('matrix(') && !shiftTransform.startsWith('matrix(1, 0, 0, 1,')
      check('Shift 错层不旋转（内框不歪）', !!shiftLayer && !shiftSkewed, shiftTransform.slice(0, 30))
      const fxLayers = !!one('.w1-fx') && !!one('.w1-aurora') && !!one('.w1-grid') && !!one('.w1-grain')
      check('全局氛围特效层渲染', fxLayers, fxLayers ? 'ok' : 'missing')
      const grainOk = !!one('.w1-grain') && getComputedStyle(one('.w1-grain')).pointerEvents === 'none'
      check('胶片颗粒层存在且不拦交互', grainOk, grainOk ? 'ok' : 'missing')

      one('.w1-acts .w1-btn.pri')?.click()
      const focusOpen = await waitFor(() => !!one('.w1-focus-box'), 2000)
      check('专注盒全息箔光层存在', focusOpen && !!one('.w1-focus-foil'), one('.w1-focus-foil') ? 'ok' : 'missing')
      const soundBtn = byText('.w1-focus-acts .w1-pb', '环境音')
      check('专注环境音开关存在', !!soundBtn, soundBtn?.textContent ?? 'missing')
      soundBtn?.click()
      const cycled = await waitFor(() => (byText('.w1-focus-acts .w1-pb', '白噪音') ?? null) !== null, 1500)
      check('环境音可切换白噪音', cycled, byText('.w1-focus-acts .w1-pb', '白噪音')?.textContent ?? 'missing')
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
      await waitFor(() => !one('.w1-focus-box'), 2000)
      return { checks }
    })()`
