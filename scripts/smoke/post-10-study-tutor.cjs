// 学习助手冒烟：真实主进程直连本地 Provider 探针（HTTP 非流式），读写独立 DB v58 表，不进工作 Agent 会话。
module.exports = (probeUrl) => `(async () => {
      const PROBE_URL = ${probeUrl};
      const checks = []
      const check = (name, ok, detail = '') => checks.push({ name, ok, detail })
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
      const all = (sel) => [...document.querySelectorAll(sel)]
      const one = (sel) => document.querySelector(sel)
      const byText = (sel, text) => all(sel).find((el) => (el.textContent ?? '').includes(text))
      const waitFor = async (fn, timeout = 5000) => {
        const started = Date.now()
        while (Date.now() - started < timeout) {
          try { if (await fn()) return true } catch {}
          await sleep(120)
        }
        return false
      }

      // 先保存并激活指向本地探针的 Provider（保存会自动激活）
      await window.ws.provider.save({
        name: '学习助手探针', target: 'claude', wireApi: 'chat',
        baseUrl: PROBE_URL + '/anthropic-tutor', model: 'tutor-probe-model', apiKey: 'tutor-smoke-key'
      })
      const sessionsBefore = (await window.ws.agent.sessions()).sessions.length

      all('.w1-navitem').find((el) => el.querySelector('.w1-navtext b')?.textContent?.trim() === '学习')?.click()
      await waitFor(() => Boolean(one('.w1-ltutortoggle')) && all('.w1-litem').length > 0, 5000)
      await waitFor(() => Boolean(one('.w1-learnmain')), 5000)
      one('.w1-ltutortoggle')?.click()
      const panelReady = await waitFor(
        () => Boolean(one('.w1-tutor')) && (one('.w1-tutortitle b')?.textContent ?? '').includes('tutor-probe-model'),
        4000
      )
      check('学习页打开学习助手并识别直连 Provider 模型', panelReady, one('.w1-tutortitle b')?.textContent ?? 'missing')

      // 展开第一张卡并点「问学习助手」带上这张卡
      const expandBtn = one('.w1-litem .w1-lbody')
      expandBtn?.click()
      await waitFor(() => Boolean(byText('button', '问学习助手')), 3000)
      byText('button', '问学习助手')?.click()
      const ctxBound = await waitFor(
        () => (one('.w1-tutorctxchip')?.textContent ?? '').startsWith('当前卡片：'),
        3000
      )
      byText('.w1-tutorsuggest button', '用大白话解释')?.click()
      const replyShown = await waitFor(
        () => (one('.w1-tutor')?.textContent ?? '').includes('学习辅导冒烟回复：鉴权通过，已收到卡片上下文。'),
        8000
      )
      check('点卡片问学习助手并收到带上下文的真实 HTTP 回复', ctxBound && replyShown, 'ctx=' + String(ctxBound) + ' reply=' + String(replyShown) + ' err=' + String(one('.w1-tutorerror')?.textContent ?? 'none') + ' text=' + String(one('.w1-tutor')?.textContent ?? '').slice(-160))

      const threads = await window.ws.learning.tutor.threads()
      const msgs = threads[0] ? await window.ws.learning.tutor.messages(threads[0].id) : []
      const persisted = msgs.length === 2 && msgs[0].role === 'user' && msgs[1].role === 'assistant'
      const sessionsAfter = (await window.ws.agent.sessions()).sessions.length
      check('学习助手对话落独立表且不进入工作 Agent 会话', persisted && sessionsAfter === sessionsBefore, 'msgs=' + msgs.length + ' sessions ' + sessionsBefore + '->' + sessionsAfter)

      const tagBeforeRows = await window.ws.notes.tags()
      const tagBefore = tagBeforeRows.tags.find((t) => t.tag === '学习')?.count ?? 0
      byText('.w1-tutorsave', '存为笔记')?.click()
      const noteSaved = await waitFor(async () => {
        const rows = (await window.ws.notes.tags()).tags
        return (rows.find((t) => t.tag === '学习')?.count ?? 0) === tagBefore + 1
      }, 3000)
      check('学习助手回复可一键存为学习笔记', noteSaved, 'tag count ' + tagBefore)

      // 0.97.53：问答题加入卡片库 + 复习态抽屉与键盘守卫
      const comp = one('.w1-tutorcomposer textarea')
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(comp, '请出练习卡')
      comp.dispatchEvent(new Event('input', { bubbles: true }))
      await waitFor(() => one('.w1-tutorsend')?.disabled === false, 2000)
      one('.w1-tutorsend')?.click()
      const qaButtonReady = await waitFor(() => Boolean(one('.w1-tutoraddcards')), 8000)
      const learningBeforeQa = (await window.ws.learning.list()).length
      one('.w1-tutoraddcards')?.click()
      const qaAdded = await waitFor(async () => (await window.ws.learning.list()).length === learningBeforeQa + 1, 5000)
      check('助手回复中的问答对一键加入卡片库', qaButtonReady && qaAdded, 'btn=' + String(qaButtonReady) + ' delta=' + String((await window.ws.learning.list()).length - learningBeforeQa))

      // 退出当前卡库展开回干净态，进入复习态测试抽屉与键盘守卫
      one('.w1-todocancel')?.click()
      byText('.w1-lrevbtn', '开始复习')?.click()
      const reviewOpen = await waitFor(() => Boolean(one('.w1-lreview')), 4000)
      one('.w1-lrevask')?.click()
      const drawerOpen = await waitFor(
        () => Boolean(one('.w1-tutor.drawer')) && (one('.w1-tutorctxchip')?.textContent ?? '').startsWith('当前卡片：'),
        4000
      )
      // 抽屉输入框内敲 Space 不应触发卡片翻面
      const dtInput = one('.w1-tutor.drawer textarea')
      dtInput?.focus()
      dtInput?.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true }))
      await sleep(120)
      const notFlippedInInput = !(one('.w1-lcard')?.classList.contains('flipped'))
      check('复习态打开学习助手抽屉且输入框打字不误触翻面', reviewOpen && drawerOpen && notFlippedInInput, 'open=' + String(drawerOpen) + ' notFlipped=' + String(notFlippedInInput))
      one('.w1-tutor.drawer [aria-label="关闭学习助手"]')?.click()
      await waitFor(() => !one('.w1-tutor.drawer'), 2000)
      one('.w1-lrevquit')?.click()
      await waitFor(() => !one('.w1-lreview'), 2000)

      one('[aria-label="关闭学习助手"]')?.click()
      await waitFor(() => !one('.w1-tutor'), 2000)
      await window.ws.provider.setActive('claude', null)
      return { checks }
    })()`
