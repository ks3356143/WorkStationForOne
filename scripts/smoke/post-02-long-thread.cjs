// 冒烟后置独立注入片段：由 smoke.cjs 在主模板之后单独 executeJavaScript 执行（Node 侧参数插值）。
module.exports = (threadShotCode) => `(async () => {
      const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
      const all = (selector) => [...document.querySelectorAll(selector)]
      const byText = (selector, text) => all(selector).find((el) => el.textContent.includes(text))
      const waitFor = async (fn, timeout = 5000) => {
        const started = Date.now()
        while (Date.now() - started < timeout) {
          if (await fn()) return true
          await sleep(100)
        }
        return false
      }
      const nav = all('.w1-navitem').find(
        (el) => el.querySelector('.w1-navtext b')?.textContent?.trim() === 'Agent'
      )
      nav?.click()
      await waitFor(() => Boolean(byText('.w1-sess', '长会话验证')))
      byText('.w1-sess', '长会话验证')?.click()
      // 等增量窗口真正渲染出来（顶部「还有」入口 + 至少一条消息），不再靠固定 1.5 秒。
      await waitFor(
        () =>
          Boolean(document.querySelector('.w1-threadmore')) &&
          all('.w1-umsg, .w1-amsg').length > 0,
        5000
      )
      const countMessages = () => all('.w1-umsg, .w1-amsg').length
      const before = countMessages()
      const more = byText('.w1-threadmore', '还有')
      const moreText = more?.textContent ?? ''
      ${threadShotCode}
      const thread = document.querySelector('.w1-thread')
      if (thread) thread.scrollTop = 0
      thread?.dispatchEvent(new Event('scroll', { bubbles: true }))
      await waitFor(() => all('.w1-threadmore').length > 0, 1500)
      const loaderAfterScroll = all('.w1-threadmore').length > 0
      const loadedMore = await waitFor(() => countMessages() === 80)
      // 回复收进笔记 / 任务：按钮在助手消息的 meta 行
      const agentTagCount = async () => {
        const tags = await window.ws.notes.tags()
        return tags.tags.find((row) => row.tag === 'Agent')?.count ?? 0
      }
      const noteBefore = await agentTagCount()
      const tasksBefore = await window.ws.tasks.list()
      const beforeTaskIds = new Set(tasksBefore.map((task) => task.id))
      const noteButton = all('.w1-amsg .w1-capture').find((button) =>
        (button.textContent ?? '').includes('存为笔记')
      )
      noteButton?.click()
      const noteSaved = await waitFor(async () => (await agentTagCount()) === noteBefore + 1, 3000)
      const noteToast = document.querySelector('.w1-toast')?.textContent ?? ''
      const taskButton = all('.w1-amsg .w1-capture').find((button) =>
        (button.textContent ?? '').includes('建任务')
      )
      taskButton?.click()
      const taskSaved = await waitFor(
        async () => (await window.ws.tasks.list()).length === tasksBefore.length + 1,
        3000
      )
      const capturedTask = (await window.ws.tasks.list()).find((task) => !beforeTaskIds.has(task.id))
      // 任务 / 笔记交给 Agent：只预填输入栏，不自动发送
      const taskNav = all('.w1-navitem').find(
        (el) => el.querySelector('.w1-navtext b')?.textContent?.trim() === '任务'
      )
      taskNav?.click()
      await waitFor(() => all('.w1-todorowwrap').length > 0, 3000)
      // 懒加载的 Agent 视图可能还在退场；等它卸载后再读任务行，避免把手交接到旧 Composer。
      await waitFor(() => !document.querySelector('#composer-input'), 3000)
      const firstTaskRow = all('.w1-todorowwrap')[0]
      const firstTaskTitle =
        firstTaskRow?.querySelector('.w1-todotitletext')?.textContent?.trim() ?? ''
      firstTaskRow?.querySelector('.w1-todobody')?.click()
      let taskDetailOpened = await waitFor(() => Boolean(document.querySelector('.w1-todohand')), 2500)
      if (!taskDetailOpened) {
        // 列表可能还在 View Transition 里换节点，第一次点击落在旧行上：重新取第一行再点一次。
        const retryTaskRow = all('.w1-todorowwrap')[0]
        retryTaskRow?.querySelector('.w1-todobody')?.click()
        taskDetailOpened = await waitFor(() => Boolean(document.querySelector('.w1-todohand')), 2500)
      }
      document.querySelector('.w1-todohand')?.click()
      let taskHandoff = await waitFor(() => {
        const input = document.querySelector('#composer-input')
        return Boolean(input) && (input.value ?? '').includes('标题：' + firstTaskTitle)
      }, 3000)
      if (!taskHandoff) {
        // 懒加载的 Agent 视图切入较慢时第一次点击可能落空，重试一次再判定
        document.querySelector('.w1-todohand')?.click()
        taskHandoff = await waitFor(() => {
          const input = document.querySelector('#composer-input')
          return Boolean(input) && (input.value ?? '').includes('标题：' + firstTaskTitle)
        }, 4000)
      }
      const agentViewAfterTask = await waitFor(
        () =>
          document.querySelector('.w1-navitem.on .w1-navtext b')?.textContent?.trim() === 'Agent',
        5000
      )
      const taskHandoffError = document.querySelector('.w1-todohandofferror')?.textContent?.trim() ?? ''
      const taskHandoffButtonCount = all('.w1-todohand').length
      const taskHandoffButtonText = document.querySelector('.w1-todohand')?.textContent?.trim() ?? ''
      const taskHandoffButtonDisabled = document.querySelector('.w1-todohand')?.disabled === true
      // 选工作区会让 Composer 重挂载；提示词要能重新填回来
      const workspaceGate = document.querySelector('.w1-aworkspacegate .w1-pb')
      if (workspaceGate) workspaceGate.click()
      await waitFor(() => document.querySelector('#composer-input')?.disabled === false, 5000)
      const taskHandoffKept = await waitFor(() => {
        const input = document.querySelector('#composer-input')
        return Boolean(input) && (input.value ?? '').includes('标题：' + firstTaskTitle)
      }, 3000)
      const firstTaskId = firstTaskRow?.dataset.taskId ?? ''
      const linkedBundle = await window.ws.agent.sessions()
      const linked = linkedBundle.sessions.find((session) =>
        session.taskId === firstTaskId && session.title.includes(firstTaskTitle)
      )
      const linkedThreadBefore = linked ? await window.ws.agent.thread(linked.id) : []
      const noAutoSend = Boolean(linked) && linkedThreadBefore.length === 0
      const sourceChipEl = document.querySelector('.w1-agenttask')
      const sourceChip = Boolean(sourceChipEl)
      const sourceChipRect = sourceChipEl?.getBoundingClientRect()
      const sourceChipFits =
        Boolean(sourceChipRect) &&
        sourceChipRect.width > 0 &&
        sourceChipRect.left >= -0.5 &&
        sourceChipRect.right <= window.innerWidth + 0.5

      if (linked) {
        await window.ws.agent.saveMessage({
          id: 'smoke-task-agent-' + Date.now(),
          sessionId: linked.id,
          role: 'assistant',
          text: '任务推进完成，已更新 a.ts。',
          timeLabel: '刚刚',
          createdAt: Date.now(),
          tools: [{
            name: 'Write', meta: 'a.ts', status: 'ok',
            diffs: [{ path: 'a.ts', oldText: 'A' + String.fromCharCode(10), newText: 'B' + String.fromCharCode(10), kind: 'update' }]
          }]
        })
      }
      const trace = firstTaskId ? await window.ws.agent.taskTrace(firstTaskId) : []
      const traceReady = trace.some((item) => item.session.id === linked?.id && item.changes?.additions === 1)
      document.querySelector('.w1-agenttask')?.click()
      const returnedToTask = await waitFor(() => all('.w1-todorowwrap').length > 0, 4000)
      const traceRow = await waitFor(() => Boolean(document.querySelector('.w1-taskagentrow')), 4000)
      const traceStateText = document.querySelector('.w1-taskagentstate')?.textContent?.trim() ?? ''
      const traceStateReady = traceStateText.includes('空闲') && traceStateText.length > 2
      const traceRowsFit = all('.w1-taskagentrow').every((row) => {
        const rect = row.getBoundingClientRect()
        return (
          rect.width > 0 &&
          rect.left >= -0.5 &&
          rect.right <= window.innerWidth + 0.5 &&
          row.scrollWidth <= row.clientWidth + 1
        )
      })
      const taskStillOpen = (await window.ws.tasks.list()).find((task) => task.id === firstTaskId)?.done === false

      // 任务行 Agent 状态角标：关联会话写了新回复 → 行上出现「新结果」；点击跳对应会话且不勾选任务；已读后退回「Agent」
      const rowBadgeSel =
        '.w1-todorowwrap[data-task-id="' + firstTaskId + '"] .w1-taskagentbadge'
      const rowBadgeNew = await waitFor(
        () => document.querySelector(rowBadgeSel)?.getAttribute('data-badge-kind') === 'new',
        4000
      )
      const badgeNewKindBefore = document.querySelector(rowBadgeSel)?.getAttribute('data-badge-kind') ?? 'missing'
      document.querySelector(rowBadgeSel)?.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, view: window })
      )
      const badgeJumped = await waitFor(
        () =>
          Boolean(document.querySelector('.w1-sess.on[data-session-id="' + (linked?.id ?? '') + '"]')) &&
          Boolean(document.querySelector('#composer-input')),
        5000
      )
      const afterBadgeClickDone = (await window.ws.tasks.list()).find(
        (task) => task.id === firstTaskId
      )?.done
      // 等会话正文加载回来（AgentDock 会自动标已读），再走来源任务 chip 返回任务页
      await waitFor(() => Boolean(document.querySelector('.w1-umsg, .w1-amsg')), 5000)
      await waitFor(() => Boolean(document.querySelector('.w1-agenttask:not([disabled])')), 4000)
      document.querySelector('.w1-agenttask')?.click()
      await waitFor(() => Boolean(document.querySelector(rowBadgeSel)), 5000)
      const rowBadgeRead = await waitFor(
        () => document.querySelector(rowBadgeSel)?.getAttribute('data-badge-kind') === 'linked',
        5000
      )
      const badgeKindAfterReturn = document.querySelector(rowBadgeSel)?.getAttribute('data-badge-kind') ?? 'missing'
      const taskStillOpenAfterBadge = (await window.ws.tasks.list()).find(
        (task) => task.id === firstTaskId
      )?.done === false

      // 助手回复待办清单批量提取：切回 Agent 视图并选中关联会话 → 发送触发词 → 点「建任务」→ 弹勾选层 → 取消一项改标题 → 落库核对
      all('.w1-navitem').find((el) => el.querySelector('.w1-navtext b')?.textContent?.trim() === 'Agent')?.click()
      await waitFor(() => Boolean(document.querySelector('#composer-input')), 5000)
      if (linked) document.querySelector('.w1-sess[data-session-id="' + linked.id + '"]')?.click()
      await waitFor(
        () => document.querySelector('#composer-input') && document.querySelector('#composer-input').disabled === false,
        8000
      )
      const composerBox = document.querySelector('#composer-input')
      if (composerBox) {
        const proto = composerBox.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(composerBox, '请按批量建任务回复 给出计划')
        composerBox.dispatchEvent(new Event('input', { bubbles: true }))
      }
      await waitFor(() => document.querySelector('#composer-input')?.disabled === false, 5000)
      composerBox?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
      )
      const listReplyVisible = await waitFor(
        () => [...document.querySelectorAll('.w1-amsg')].some((el) => (el.textContent ?? '').includes('已经完成的旧项')),
        8000
      )
      const listReply = [...document.querySelectorAll('.w1-amsg')].filter((el) =>
        (el.textContent ?? '').includes('接下来分三步执行')
      ).at(-1)
      const listTaskBtn = [...(listReply?.querySelectorAll('.w1-capture') ?? [])].find((b) =>
        (b.textContent ?? '').includes('建任务')
      )
      listTaskBtn?.click()
      const sheetOpened = await waitFor(() => Boolean(document.querySelector('.w1-extractsheet')), 4000)
      const extractRows = () => [...document.querySelectorAll('.w1-extractrow')]
      const inputVal = (row) => row?.querySelector('input[type="text"]')?.value ?? ''
      const twoRowsOnly =
        extractRows().length === 2 &&
        inputVal(extractRows()[0]) === '整理批量周报' &&
        inputVal(extractRows()[1]) === '核对批量清单' &&
        !document.querySelector('.w1-extractsheet')?.textContent?.includes('已经完成的旧项')
      const twoRowsSnapshot =
        'count=' + extractRows().length + ' t0=' + inputVal(extractRows()[0]) + ' t1=' + inputVal(extractRows()[1])

      // 取消第 2 条勾选，把第 1 条标题改成自定义值
      extractRows()[1]?.querySelector('input[type="checkbox"]')?.click()
      const firstTitleInput = extractRows()[0]?.querySelector('input[type="text"]')
      if (firstTitleInput) {
        const titleSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
        titleSetter.call(firstTitleInput, '整理批量周报（已确认）')
        firstTitleInput.dispatchEvent(new Event('input', { bubbles: true }))
      }
      const submitLabelOk = await waitFor(
        () => document.querySelector('.w1-extractsubmit')?.textContent?.includes('创建所选（1）'),
        2000
      )
      const submitLabelText = document.querySelector('.w1-extractsubmit')?.textContent ?? 'missing'
      const beforeBatchTasks = await window.ws.tasks.list()
      const beforeBatchIds = new Set(beforeBatchTasks.map((task) => task.id))
      const submitBtn = document.querySelector('.w1-extractsubmit')
      submitBtn?.click()
      submitBtn?.click()
      const sheetClosed = await waitFor(() => !document.querySelector('.w1-extractsheet'), 3000)
      let createdTask = null
      const createdOk = await waitFor(async () => {
        const list = await window.ws.tasks.list()
        createdTask = list.find((task) => !beforeBatchIds.has(task.id) && task.title === '整理批量周报（已确认）') ?? null
        return Boolean(createdTask)
      }, 5000)
      const tomorrowKey = (() => {
        const d = new Date(Date.now() + 86400000)
        return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
      })()
      const batchFieldsOk = Boolean(
        createdTask &&
          createdTask.time === '14:00' &&
          createdTask.priority === 1 &&
          createdTask.list === '工作' &&
          createdTask.dueDate === tomorrowKey &&
          !(await window.ws.tasks.list()).some(
            (task) => !beforeBatchIds.has(task.id) && task.title === '核对批量清单'
          )
      )
      const newBatchOnlyOne =
        (await window.ws.tasks.list()).filter((task) => !beforeBatchIds.has(task.id)).length === 1
      if (createdTask) await window.ws.tasks.remove(createdTask.id)

      // 第四批：任务备注 [[双链]] 候选与跳转 + 追踪卡「改动 / 追问」直达
      const linkedNote = await window.ws.notes.create(
        '任务备注双链冒烟' + String.fromCharCode(10) + '正文内容',
        '笔记'
      )
      const gotoTasksAndExpand = async () => {
        all('.w1-navitem')
          .find((el) => el.querySelector('.w1-navtext b')?.textContent?.trim() === '任务')
          ?.click()
        await waitFor(() => all('.w1-todorowwrap').length > 0, 4000)
        const row = all('.w1-todorowwrap').find(
          (item) => item.getAttribute('data-task-id') === firstTaskId
        )
        row?.querySelector('.w1-todobody')?.click()
        await waitFor(() => Boolean(document.querySelector('#todo-notes-' + firstTaskId)), 3000)
      }
      await gotoTasksAndExpand()
      const notesTextarea = document.getElementById('todo-notes-' + firstTaskId)
      const setNotesValue = (value) => {
        const proto =
          notesTextarea.tagName === 'TEXTAREA'
            ? HTMLTextAreaElement.prototype
            : HTMLInputElement.prototype
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(notesTextarea, value)
        notesTextarea.dispatchEvent(new Event('input', { bubbles: true }))
      }
      setNotesValue('参考 [[任务备注双链')
      notesTextarea.dispatchEvent(new Event('input', { bubbles: true }))
      const suggestShown = await waitFor(
        () =>
          [...document.querySelectorAll('.w1-todonotesuggest button')].some((el) =>
            (el.textContent ?? '').includes('任务备注双链冒烟')
          ),
        4000
      )
      const suggestBtn = [...document.querySelectorAll('.w1-todonotesuggest button')].find((el) =>
        (el.textContent ?? '').includes('任务备注双链冒烟')
      )
      document.getElementById('todo-notes-' + firstTaskId)?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          code: 'Enter',
          keyCode: 229,
          isComposing: true,
          bubbles: true,
          cancelable: true
        })
      )
      await sleep(80)
      const imeGuarded =
        !(document.getElementById('todo-notes-' + firstTaskId)?.value ?? '').includes(
          '[[任务备注双链冒烟]]'
        ) && Boolean(document.querySelector('.w1-todonotesuggest button'))
      suggestBtn?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
      const noteLinkInserted = await waitFor(
        () =>
          (document.getElementById('todo-notes-' + firstTaskId)?.value ?? '').includes(
            '[[任务备注双链冒烟]]'
          ),
        3000
      )
      const chipShown = await waitFor(
        () =>
          [...document.querySelectorAll('.w1-todonotelink')].some((el) =>
            (el.textContent ?? '').includes('任务备注双链冒烟')
          ),
        3000
      )
      document.querySelector('.w1-todonotelink')?.click()
      const jumpedToNote = await waitFor(
        () => Boolean(document.querySelector('.w1-notedetail-text')) &&
          (document.querySelector('.w1-notedetail-text')?.value ?? '').includes('任务备注双链冒烟'),
        5000
      )

      // 追踪卡「改动」：先在关联会话真实发一轮（stub 输出带 diff 的 Edit 工具卡，同时进库与渲染层内存）
      all('.w1-navitem')
        .find((el) => el.querySelector('.w1-navtext b')?.textContent?.trim() === 'Agent')
        ?.click()
      await waitFor(() => Boolean(document.querySelector('#composer-input')), 5000)
      if (linked) document.querySelector('.w1-sess[data-session-id="' + linked.id + '"]')?.click()
      await waitFor(() => {
        const input = document.querySelector('#composer-input')
        return Boolean(input) && input.disabled === false
      }, 8000)
      const diffComposer = document.querySelector('#composer-input')
      if (diffComposer) {
        const proto =
          diffComposer.tagName === 'TEXTAREA'
            ? HTMLTextAreaElement.prototype
            : HTMLInputElement.prototype
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(diffComposer, '请生成文件改动预览')
        diffComposer.dispatchEvent(new Event('input', { bubbles: true }))
      }
      await waitFor(() => document.querySelector('#composer-input')?.disabled === false, 3000)
      document.querySelector('#composer-input')?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
      )
      await waitFor(
        () =>
          [...document.querySelectorAll('.w1-amsg')].some((el) =>
            (el.textContent ?? '').includes('已生成文件改动预览。')
          ) && Boolean(document.querySelector('.w1-toolwrap[data-has-diff="true"]')),
        8000
      )
      await gotoTasksAndExpand()
      await waitFor(() => Boolean(document.querySelector('.w1-taskagentrow')), 4000)
      await waitFor(
        () =>
          [...document.querySelectorAll('.w1-taskagentrow button')].some(
            (el) => el.textContent?.trim() === '改动'
          ),
        4000
      )
      const diffButton = [...document.querySelectorAll('.w1-taskagentrow button')].find(
        (el) => el.textContent?.trim() === '改动'
      )
      diffButton?.click()
      const diffLocated = await waitFor(
        () =>
          Boolean(document.querySelector('.w1-sess.on[data-session-id="' + (linked?.id ?? '') + '"]')) &&
          Boolean(document.querySelector('[data-has-diff="true"]')),
        6000
      )
      const diffFlashed = await waitFor(
        () => Boolean(document.querySelector('.w1-diff-flash[data-has-diff="true"]')),
        5000
      )
      const diffDebug =
        'view=' +
        String(document.querySelector('.w1-navitem.on .w1-navtext b')?.textContent ?? 'none') +
        ' diffCards=' +
        String(document.querySelectorAll('[data-has-diff="true"]').length)

      // 追踪卡「追问」：回到任务详情点追问 → 跳关联会话、输入框预填且不自动发送
      await gotoTasksAndExpand()
      await waitFor(() => Boolean(document.querySelector('.w1-taskagentrow')), 4000)
      const threadBeforeFollowUp = (await window.ws.agent.thread(linked?.id ?? '')).length
      const followUpButton = [...document.querySelectorAll('.w1-taskagentrow button')].find(
        (el) => el.textContent?.trim() === '追问'
      )
      followUpButton?.click()
      const followUpPrefilled = await waitFor(
        () =>
          (document.querySelector('#composer-input')?.value ?? '').includes('基于上次结果继续：'),
        5000
      )
      const followUpNotSent =
        (await window.ws.agent.thread(linked?.id ?? '')).length === threadBeforeFollowUp &&
        (await window.ws.agent.sessions()).sessions.find((s) => s.id === linked?.id)?.status === 'idle'
      const composer = document.querySelector('#composer-input')
      if (composer) {
        const proto =
          composer.tagName === 'TEXTAREA'
            ? HTMLTextAreaElement.prototype
            : HTMLInputElement.prototype
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(composer, '')
        composer.dispatchEvent(new Event('input', { bubbles: true }))
      }
      if (linkedNote) await window.ws.notes.remove(linkedNote.id)
      const notesNav = all('.w1-navitem').find(
        (el) => el.querySelector('.w1-navtext b')?.textContent?.trim() === '笔记'
      )
      notesNav?.click()
      await waitFor(() => !document.querySelector('#composer-input'), 3000)
      await waitFor(() => all('.w1-nvrowbtn').length > 0, 4000)
      const noteRow = all('.w1-nvrowbtn').find(
        (row) => (row.querySelector('.w1-nvtext')?.textContent ?? '').trim().length > 8
      ) ?? all('.w1-nvrowbtn')[0]
      noteRow?.click()
      const currentNoteDetail = () => all('.w1-notedetail').at(-1)
      const noteDetailButton = (text) =>
        [...(currentNoteDetail()?.querySelectorAll('.w1-pb') ?? [])].find((button) =>
          (button.textContent ?? '').includes(text)
        )
      const noteSummaryButton = () =>
        [...(currentNoteDetail()?.querySelectorAll('.w1-nlhandoff .w1-pb') ?? [])].find((button) =>
          (button.textContent ?? '').includes('总结')
        )
      const notePrefilled = () => {
        const input = document.querySelector('#composer-input')
        return Boolean(input) && (input.value ?? '').includes('请总结下面这篇笔记')
      }
      await waitFor(() => Boolean(currentNoteDetail()), 3000)
      let noteDetailOpened = Boolean(currentNoteDetail())
      if (!noteDetailOpened) {
        // 虚拟列表与转场会换掉行节点：重新取一行再点一次，仍不出现才判定失败。
        const retryNoteRow =
          all('.w1-nvrowbtn').find(
            (row) => (row.querySelector('.w1-nvtext')?.textContent ?? '').trim().length > 8
          ) ?? all('.w1-nvrowbtn')[0]
        retryNoteRow?.click()
        noteDetailOpened = await waitFor(() => Boolean(currentNoteDetail()), 3000)
      }
      const clickNoteButton = (button) =>
        button?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
      await waitFor(() => Boolean(noteDetailButton('交给 Agent')), 2000)
      clickNoteButton(noteDetailButton('交给 Agent'))
      let noteMenuShown = await waitFor(() => Boolean(noteSummaryButton()), 2500)
      if (!noteMenuShown) {
        clickNoteButton(noteDetailButton('交给 Agent'))
        noteMenuShown = await waitFor(() => Boolean(noteSummaryButton()), 2500)
      }
      clickNoteButton(noteSummaryButton())
      let noteHandoff = await waitFor(notePrefilled, 5000)
      if (!noteHandoff) {
        if (!noteSummaryButton()) {
          clickNoteButton(noteDetailButton('交给 Agent'))
          await waitFor(() => Boolean(noteSummaryButton()), 2500)
        }
        clickNoteButton(noteSummaryButton())
        noteHandoff = await waitFor(notePrefilled, 5000)
      }
      return {
        checks: [
          { name: '长会话只渲染最近窗口', ok: before === 60, detail: String(before) },
          {
            name: '顶部显示更早消息入口',
            ok: Boolean(more) && moreText.includes('还有 20 条'),
            detail: moreText
          },
          {
            name: '滚到顶部自动加载更早消息',
            ok: loadedMore,
            detail:
              String(countMessages()) +
              ' | top=' +
              String(thread?.scrollTop) +
              ' sh=' +
              String(thread?.scrollHeight) +
              ' ch=' +
              String(thread?.clientHeight) +
              ' loader=' +
              String(loaderAfterScroll)
          },
          {
            name: '回复可存为笔记',
            ok: noteSaved && noteToast.includes('已存为笔记'),
            detail: noteToast
          },
          {
            name: '回复可建任务',
            ok:
              taskSaved &&
              Boolean(capturedTask) &&
              capturedTask.title.length > 0 &&
              capturedTask.notes.length > 0,
            detail: capturedTask ? capturedTask.title.slice(0, 40) : 'missing'
          },
          {
            name: '任务可交给 Agent（只预填）',
            ok: taskHandoff && agentViewAfterTask && taskHandoffKept,
            detail:
              firstTaskTitle +
              ' | ' +
              agentViewAfterTask +
              ' | 保留 ' +
              taskHandoffKept +
              ' | err=' +
              (taskHandoffError || 'none') +
              ' | buttons=' +
              taskHandoffButtonCount +
              ' | text=' +
              (taskHandoffButtonText || 'none') +
              ' | disabled=' +
              taskHandoffButtonDisabled
          },
          { name: '任务交接创建专属关联会话且不自动发送', ok: Boolean(linked) && noAutoSend, detail: linked?.id ?? 'missing' },
          { name: 'Agent 页显示来源任务入口', ok: sourceChip && sourceChipFits, detail: String(sourceChip) + ' | fits=' + String(sourceChipFits) + ' | w=' + String(Math.round(sourceChipRect?.width ?? 0)) },
          {
            name: '任务追踪显示回复与文件改动',
            ok: traceReady && traceRow && traceStateReady && traceRowsFit,
            detail:
              JSON.stringify(trace[0]?.changes ?? null) +
              ' | state=' +
              (traceStateText || 'none') +
              ' | fits=' +
              String(traceRowsFit)
          },
          { name: '来源任务可返回且任务仍待手动完成', ok: returnedToTask && taskStillOpen, detail: String(returnedToTask) + ' / ' + String(taskStillOpen) },
          {
            name: '任务行显示关联 Agent 新结果角标',
            ok: rowBadgeNew && taskStillOpen,
            detail: 'badge=' + badgeNewKindBefore
          },
          {
            name: '点任务行角标跳到关联会话且不勾选任务',
            ok: badgeJumped && afterBadgeClickDone === false && taskStillOpenAfterBadge,
            detail: 'jump=' + String(badgeJumped) + ' done=' + String(afterBadgeClickDone)
          },
          {
            name: '查看会话后任务行角标退回已关联态',
            ok: rowBadgeRead && taskStillOpenAfterBadge,
            detail: 'kind=' + badgeKindAfterReturn
          },
          {
            name: '含列表回复建任务弹出批量勾选层',
            ok: listReplyVisible && sheetOpened,
            detail: 'reply=' + String(listReplyVisible) + ' sheet=' + String(sheetOpened)
          },
          {
            name: '批量建任务解析日期优先级清单并排除已完成项',
            ok: twoRowsOnly,
            detail: twoRowsSnapshot
          },
          {
            name: '取消勾选与编辑标题同步到创建按钮计数',
            ok: submitLabelOk,
            detail: submitLabelText
          },
          {
            name: '批量建任务所选条目按解析字段落库且未选项不建',
            ok: sheetClosed && createdOk && Boolean(createdTask) && batchFieldsOk,
            detail: JSON.stringify({
              closed: sheetClosed,
              title: createdTask?.title,
              dueDate: createdTask?.dueDate,
              expectDue: tomorrowKey,
              time: createdTask?.time,
              priority: createdTask?.priority,
              list: createdTask?.list
            })
          },
          {
            name: '双击批量建任务提交只建一批任务',
            ok: sheetClosed && createdOk && newBatchOnlyOne,
            detail: 'newBatchOne=' + String(newBatchOnlyOne)
          },
          {
            name: '任务备注 [[ 触发笔记候选并插入链接标记',
            ok: suggestShown && noteLinkInserted && chipShown,
            detail:
              'suggest=' + String(suggestShown) + ' inserted=' + String(noteLinkInserted) + ' chip=' + String(chipShown)
          },
          {
            name: '拼音组合输入期间回车不误触链接选择',
            ok: imeGuarded,
            detail: 'imeGuarded=' + String(imeGuarded)
          },
          {
            name: '任务备注链接 chip 跳转到唯一命中的笔记',
            ok: jumpedToNote,
            detail: 'jumped=' + String(jumpedToNote)
          },
          {
            name: '任务追踪改动按钮跳回会话并高亮带 diff 工具卡',
            ok: diffLocated && diffFlashed,
            detail: 'located=' + String(diffLocated) + ' flashed=' + String(diffFlashed) + ' ' + diffDebug
          },
          {
            name: '任务追踪追问按钮预填输入框且不自动发送',
            ok: followUpPrefilled && followUpNotSent,
            detail: 'prefilled=' + String(followUpPrefilled) + ' notSent=' + String(followUpNotSent)
          },
          {
            name: '笔记可交给 Agent（总结）',
            ok: noteHandoff,
            detail: noteHandoff
              ? '预填成功'
              : JSON.stringify({
                  detail: Boolean(currentNoteDetail()),
                  button: Boolean(noteDetailButton('交给 Agent')),
                  menu: Boolean(noteSummaryButton()),
                  composing: Boolean(document.querySelector('#composer-input')),
                  nav: all('.w1-navitem.on')
                    .map((item) => item.querySelector('.w1-navtext b')?.textContent?.trim())
                    .join(','),
                  gate: Boolean(document.querySelector('.w1-aworkspacegate')),
                  agent: Boolean(document.querySelector('.w1-agent')),
                  text: currentNoteDetail()?.querySelector('.w1-notedetail-text')?.value?.slice(0, 40)
                })
          }
        ]
      }
    })()`
