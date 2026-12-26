// 冒烟后置独立注入片段：由 smoke.cjs 在主模板之后单独 executeJavaScript 执行（Node 侧参数插值）。
module.exports = (wsJson) => `(async () => {
      const checks = []
      const check = (name, ok, detail = '') => checks.push({ name, ok, detail })
      const WS = ${wsJson}
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
      const all = (sel) => [...document.querySelectorAll(sel)]
      const one = (sel) => document.querySelector(sel)
      const byText = (sel, text) =>
      all(sel).find(
        (el) => el.textContent.includes(text) && !el.closest('[data-active="false"]')
      )
      const waitFor = async (fn, timeout = 3000) => {
        const started = Date.now()
        while (Date.now() - started < timeout) {
          try { if (await fn()) return true } catch {}
          await sleep(120)
        }
        return false
      }
      const created = await window.ws.agent.createTeam({
        name: '冒烟小队',
        workspace: WS,
        workers: [
          { title: '冒烟 worker A', persona: '你是 A' },
          { title: '冒烟 worker B' }
        ]
      })
      check('建团队得到负责人与 worker', created.sessions.length === 3, String(created.sessions.length))
      const teams = await window.ws.agent.listTeams()
      const found = teams.find((t) => t.teamId === created.teamId)
      check(
        '团队会话共享 teamId 与工作区',
        !!found &&
          found.sessions.length === 3 &&
          found.sessions.every((s) => s.teamId === created.teamId && s.workspace === WS),
        String(found?.sessions.length ?? 0)
      )
      const leader = created.sessions[0]
      await window.ws.agent.postTeamNote(created.teamId, leader.id, 'user', '黑板第一条')
      await window.ws.agent.postTeamNote(created.teamId, created.sessions[1].id, 'assistant', '黑板第二条')
      const notes = await window.ws.agent.teamNotes(created.teamId)
      check(
        '团队黑板按时间读写',
        notes.length === 2 && notes[0].text === '黑板第一条' && notes[1].role === 'assistant',
        String(notes.length)
      )
      const lm0 = await window.ws.agent.getLocalModel()
      check('本地模型默认关闭', lm0.enabled === false && lm0.baseUrl === '', JSON.stringify(lm0))
      let rejected = false
      try {
        await window.ws.agent.setLocalModel({
          baseUrl: 'https://api.example.com',
          model: 'm',
          enabled: true
        })
      } catch {
        rejected = true
      }
      check('本地模型拒绝非回环地址', rejected, String(rejected))
      const lm1 = await window.ws.agent.setLocalModel({
        baseUrl: 'http://127.0.0.1:11434',
        model: 'qwen2.5:7b',
        enabled: true
      })
      check(
        '本地模型配置落库',
        lm1.enabled === true && lm1.model === 'qwen2.5:7b',
        JSON.stringify(lm1)
      )
      await window.ws.agent.setLocalModel({
        baseUrl: lm1.baseUrl,
        model: lm1.model,
        enabled: false
      })
      const threads = await window.ws.agent.threads()
      let source = null
      for (const session of threads.sessions) {
        const messages = await window.ws.agent.thread(session.id)
        const hit = messages.find(
          (m) => m.role === 'assistant' && !m.error && (m.tools?.length ?? 0) > 0
        )
        if (hit) {
          source = { sessionId: session.id, messageId: hit.id }
          break
        }
      }
      const evolved = source
        ? await window.ws.agent.evolveExpert(source.sessionId, source.messageId)
        : null
      const expertList = await window.ws.experts.list()
      check(
        '成功回合可提炼为专家',
        !!evolved && expertList.some((e) => e.id === evolved.id && !e.builtin),
        evolved ? evolved.name : 'missing'
      )
      // 舰队「团队」面板：列表 + 打开黑板
      if (one('.w1-fleetsheet')) {
        one('.w1-fleetclose')?.click()
        await waitFor(() => !one('.w1-fleetsheet'), 3000)
      }
      one('.w1-st-fleet')?.click()
      await waitFor(() => !!one('.w1-fleetsheet'), 3000)
      await new Promise((r) => setTimeout(r, 300))
      for (let i = 0; i < 2; i++) {
        const b = byText('.w1-fleetheadmeta .w1-capmini', '团队')
        if (b?.classList.contains('pri')) break
        b?.click()
        await waitFor(() => byText('.w1-fleetheadmeta .w1-capmini', '团队')?.classList.contains('pri'), 2000)
      }
      const teamRowSelector = '.w1-teamrow[data-team-id="' + created.teamId + '"]'
      let teamAnim = ''
      await waitFor(() => {
        const row = one(teamRowSelector)
        if (!row) return false
        teamAnim = getComputedStyle(row).animationName
        return true
      }, 60000)
      const teamRow = one(teamRowSelector)
      if (teamRow && !teamAnim) teamAnim = getComputedStyle(teamRow).animationName
      check(
        '团队面板列出团队',
        Boolean(teamRow),
        String(all('.w1-teamrow').length) + ' 行'
      )
      check('团队行入场动效', teamAnim === 'w1-item-in', teamAnim)
      teamRow?.click()
      const boardReady = await waitFor(
        () => !!one('.w1-teamboard') && (one('.w1-teamboard')?.textContent ?? '').includes('黑板'),
        2000
      )
      check(
        '团队黑板面板可打开',
        boardReady && (one('.w1-teammember')?.textContent ?? '').includes('负责人'),
        boardReady ? 'ok' : 'missing'
      )
      one('.w1-fleetclose')?.click()
      await waitFor(() => !one('.w1-fleetsheet'), 2000)
      return { checks }
    })()`
