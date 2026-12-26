// 冒烟后置独立注入片段：由 smoke.cjs 在主模板之后单独 executeJavaScript 执行（Node 侧参数插值）。
module.exports = (expertSrcJson) => `(async () => {
      const EXPERT_SRC = ${expertSrcJson};
      const checks = []
      const check = (name, ok, detail = '') => checks.push({ name, ok, detail })
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
      const all = (sel) => [...document.querySelectorAll(sel)]
      const one = (sel) => document.querySelector(sel)
      const byText = (sel, text) =>
      all(sel).find(
        (el) => el.textContent.includes(text) && !el.closest('[data-active="false"]')
      )
      const setValue = (el, value) => {
        const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value)
        el.dispatchEvent(new Event('input', { bubbles: true }))
      }
      const waitFor = async (fn, timeout = 3000) => {
        const started = Date.now()
        while (Date.now() - started < timeout) {
          try { if (await fn()) return true } catch {}
          await sleep(120)
        }
        return false
      }
      one('.w1-st-fleet')?.click()
      await waitFor(() => !!one('.w1-fleetsheet'), 2000)
      byText('.w1-fleetheadmeta .w1-capmini', '专家')?.click()
      const expertsReady = await waitFor(() => all('.w1-explist .w1-exprow').length >= 4, 3000)
      check(
        '专家区渲染内置专家',
        expertsReady &&
          (one('.w1-experts')?.textContent ?? '').includes('前端专家') &&
          (one('.w1-experts')?.textContent ?? '').includes('Go/Rust 后端专家'),
        String(all('.w1-explist .w1-exprow').length) + ' 行'
      )
      const expRow1 = one('.w1-explist .w1-exprow')
      const expRow2 = all('.w1-explist .w1-exprow')[1]
      const expAnim = expRow1 ? getComputedStyle(expRow1).animationName : ''
      const expD1 = expRow1 ? parseFloat(getComputedStyle(expRow1).animationDelay) : 0
      const expD2 = expRow2 ? parseFloat(getComputedStyle(expRow2).animationDelay) : 0
      check('专家行错峰入场', expAnim === 'w1-item-in' && expD2 > expD1, expAnim + ' / ' + expD1 + ',' + expD2)
      const expShell = one('.w1')
      expShell.classList.add('motion-off')
      const expOff = expRow1 ? getComputedStyle(expRow1).animationName : ''
      expShell.classList.remove('motion-off')
      check('专家行入场受动效总闸控制', expOff === 'none', expOff)
      byText('.w1-experts .w1-capmini', '新建专家')?.click()
      const formReady = await waitFor(() => !!one('.w1-expform'), 2000)
      setValue(one('.w1-expform .w1-expfield input'), '冒烟专家')
      setValue(one('.w1-expform textarea'), '你是冒烟测试专家。')
      byText('.w1-expformops .w1-capmini', '保存专家')?.click()
      const saved = await waitFor(
        () => all('.w1-explist .w1-exprow').some((r) => r.textContent?.includes('冒烟专家')),
        3000
      )
      const persisted = (await window.ws.experts.list()).find((e) => e.name === '冒烟专家')
      check(
        '自定义专家新建并落库',
        formReady && saved && !!persisted && persisted.builtin === false,
        persisted ? persisted.id : 'missing'
      )
      byText('.w1-experts .w1-capmini', '市场')?.click()
      const marketReady = await waitFor(() => !!one('.w1-expmarket'), 2000)
      await waitFor(() => {
        const btn = byText('.w1-expsrcform .w1-capmini', '添加源')
        return !!btn && !btn.disabled
      }, 3000)
      const srcInputs = all('.w1-expsrcform input')
      setValue(srcInputs[0], 'smoke-src')
      setValue(srcInputs[1], EXPERT_SRC)
      byText('.w1-expsrcform .w1-capmini', '添加源')?.click()
      const listed = await waitFor(
        () => all('.w1-expentrylist .w1-exprow').some((r) => r.textContent?.includes('smoke-reviewer')),
        4000
      )
      check(
        '市场源添加并扫描出条目（跳过非专家 md）',
        marketReady && listed && all('.w1-expentrylist .w1-exprow').length === 1,
        String(all('.w1-expentrylist .w1-exprow').length) +
          ' 条目 / ' +
          String(all('.w1-expsrcrow').length) +
          ' 源 / global=' +
          String(EXPERT_SRC) +
          ' / url=' +
          (all('.w1-expsrcform input')[1]?.value ?? '') +
          ' / name=' +
          (all('.w1-expsrcform input')[0]?.value ?? '')
      )
      const entryAnim = one('.w1-expentrylist .w1-exprow')
        ? getComputedStyle(one('.w1-expentrylist .w1-exprow')).animationName
        : ''
      const srcAnim = one('.w1-expsrcrow') ? getComputedStyle(one('.w1-expsrcrow')).animationName : ''
      check('市场条目与源行入场动效', entryAnim === 'w1-item-in' && srcAnim === 'w1-item-in', entryAnim + ' / ' + srcAnim)
      all('.w1-expentrylist .w1-exprow')
        .find((r) => r.textContent?.includes('smoke-reviewer'))
        ?.querySelector('.w1-fleetopen')?.click()
      const imported = await waitFor(
        async () => (await window.ws.experts.list()).some((e) => e.id === 'smoke-reviewer'),
        3000
      )
      check('市场专家一键导入落库', imported, String(imported))
      all('.w1-explist .w1-exprow')
        .find((r) => r.textContent?.includes('冒烟专家'))
        ?.querySelector('.w1-expops .w1-fleetopen')?.click()
      const personaSession = await waitFor(
        async () =>
          (await window.ws.agent.sessions()).sessions.some((s) => s.persona === '你是冒烟测试专家。'),
        3000
      )
      check('专家新建会话携带人设快照', personaSession, String(personaSession))
      // 等舰队退出动画结束再重开，避免复用旧实例把「专家」开关反向关掉
      await waitFor(() => !one('.w1-fleetsheet'), 3000)
      one('.w1-st-fleet')?.click()
      await waitFor(() => !!one('.w1-fleetsheet'), 2000)
      // 重开仍可能复用退出动画里的旧实例（专家 tab 还开着），单击会反向关掉；确保 tab 激活后再断言
      for (let i = 0; i < 2; i += 1) {
        const btn = byText('.w1-fleetheadmeta .w1-capmini', '专家')
        if (btn?.classList.contains('pri')) break
        btn?.click()
        await waitFor(
          () => byText('.w1-fleetheadmeta .w1-capmini', '专家')?.classList.contains('pri'),
          1500
        )
      }
      await waitFor(() => all('.w1-explist .w1-exprow').length >= 4, 3000)
      all('.w1-explist .w1-exprow')
        .find((r) => r.textContent?.includes('冒烟专家'))
        ?.querySelector('.w1-fleetarchive')?.click()
      await waitFor(
        () =>
          all('.w1-explist .w1-exprow')
            .find((r) => r.textContent?.includes('冒烟专家'))
            ?.querySelector('.w1-fleetarchive')
            ?.textContent?.includes('确认删除'),
        2000
      )
      all('.w1-explist .w1-exprow')
        .find((r) => r.textContent?.includes('冒烟专家'))
        ?.querySelector('.w1-fleetarchive')?.click()
      const removed = await waitFor(
        async () => !(await window.ws.experts.list()).some((e) => e.name === '冒烟专家'),
        3000
      )
      const delNames = (await window.ws.experts.list()).map((e) => e.name).join(',')
      check(
        '自定义专家两段确认删除',
        removed,
        String(removed) +
          ' / db=' +
          delNames +
          ' / panel=' +
          all('.w1-explist .w1-exprow')
            .map((r) => (r.textContent ?? '').slice(0, 10))
            .join('|')
      )
      one('.w1-fleetclose')?.click()
      return { checks }
    })()`
