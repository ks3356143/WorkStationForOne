// 冒烟渲染层脚本片段（1605–2506 行）。整体按顺序拼接后一次注入，改动时不要在这里引入反引号或 ${}。
module.exports = `    // 头部 Agent 标签页不能是死按钮：目标 Agent 没有会话时应直接新建一个
    const codexTab = all('.w1-dhead .w1-tab').find((tab) =>
      (tab.textContent ?? '').includes('Codex')
    )
    codexTab?.click()
    const tabCreated = await waitFor(async () => {
      const bundle = await window.ws.agent.sessions()
      return (
        bundle.sessions.some((session) => session.agent === 'codex') &&
        (one('.w1-dhead .w1-tab.on')?.textContent ?? '').includes('Codex')
      )
    }, 3000)
    check(
      '点头部 Codex 标签新建 Codex 会话',
      tabCreated,
      one('.w1-dhead')?.textContent?.slice(0, 60) ?? 'missing'
    )
    one('.w1-adelete')?.click()
    await waitFor(() => (one('.w1-adelete')?.textContent ?? '') === '确认删除', 2000)
    one('.w1-adelete')?.click()
    const tabBackToEmpty = await waitFor(() => !!one('.w1-agentempty'), 3000)
    check('删除唯一 Codex 会话后回到空态', tabBackToEmpty, String(tabBackToEmpty))
    one('.w1-agentempty .w1-pb.pri')?.click()
    await waitFor(
      () => all('.w1-sess').length === 1 && (one('.w1-tdiv')?.textContent ?? '').includes('新会话'),
      3000
    )
    check(
      '新建真实会话',
      all('.w1-sess').length === 1 && (one('.w1-tdiv')?.textContent ?? '').includes('新会话'),
      one('.w1-tdiv')?.textContent ?? ''
    )
    check(
      '未选择工作区时输入禁用',
      !!one('.w1-aworkspacegate') && one('#composer-input')?.disabled === true,
      one('.w1-aworkspace')?.getAttribute('title') ?? 'missing'
    )
    one('.w1-aworkspacegate .w1-pb')?.click()
    const workspaceReady = await waitFor(
      () => !one('.w1-aworkspacegate') && one('#composer-input')?.disabled === false,
      3000
    )
    const workspaceTitle = one('.w1-aworkspace')?.getAttribute('title') ?? ''
    check(
      '选择工作区后启用对话',
      workspaceReady && workspaceTitle.includes('workspace'),
      workspaceTitle
    )
    const workspacePersisted = await waitFor(async () => {
      const bundle = await window.ws.agent.threads()
      return bundle.sessions.some((session) => session.workspace?.endsWith('workspace'))
    }, 3000)
    check(
      '工作区已落库',
      workspacePersisted,
      one('.w1-aworkspace')?.textContent?.trim() ?? 'missing'
    )

    const input = one('#composer-input')
    setValue(input, '测一下多会话回复')
    await sleep(80)
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }))
    await waitFor(() => !!one('.w1-typing, .w1-streamwaiting, .w1-atext-streaming'), 2000)
    check('发送后出现等待动画', !!one('.w1-typing, .w1-streamwaiting, .w1-atext-streaming'))
    await waitFor(
      () => Boolean(one('.w1-statusisland[data-kind="agent"]')),
      2000
    )
    const agentIsland = one('.w1-statusisland[data-kind="agent"]')
    check(
      'Agent 运行状态岛使用真实 DOM 计数',
      agentIsland?.textContent?.includes('Agent 运行中') === true,
      agentIsland?.textContent ?? 'missing'
    )
    await navTo('今日')
    // 等这一轮在后台跑完（状态岛不再显示运行中），再切回 Agent 断言收到回复。
    await waitFor(() => !one('.w1-statusisland[data-kind="agent"]'), 8000)
    await navTo('Agent')
    check('切换视图后仍收到助手回复', all('.w1-amsg').length >= 1, String(all('.w1-amsg').length))
    check('等待动画结束', !one('.w1-typing, .w1-streamwaiting, .w1-atext-streaming'))
    check(
      '会话标题取首条消息',
      byText('.w1-sess', '测一下多会话回复') !== undefined,
      one('.w1-sess')?.textContent ?? ''
    )

    const streamedText = all('.w1-amsg').at(-1)?.querySelector('.w1-atext')?.textContent ?? ''
    check(
      '回复来自 CLI 的流式文本',
      streamedText.includes('先把当前看板读一遍') && streamedText.includes('读完了'),
      streamedText
    )
    // Markdown 渲染器按需加载；正文出现不代表 strong/code 子树已经就绪。
    await waitFor(() => {
      const message = all('.w1-amsg').at(-1)
      return Boolean(
        message?.querySelector('.w1-md strong') && message?.querySelector('.w1-md-code pre code')
      )
    }, 5000)
    const markdownStrong = all('.w1-amsg').at(-1)?.querySelector('.w1-atext .w1-md strong')
    check(
      '助手回复渲染 Markdown 加粗',
      markdownStrong?.textContent === '6 项待办',
      markdownStrong?.textContent ?? 'missing'
    )
    const codeCopy = all('.w1-amsg').at(-1)?.querySelector('.w1-md-copy')
    const codeBlock = all('.w1-amsg').at(-1)?.querySelector('.w1-md-code pre code')
    check(
      '代码块渲染并可复制',
      Boolean(codeBlock) && codeCopy?.textContent?.trim() === '复制',
      codeCopy?.textContent ?? 'missing'
    )
    codeCopy?.click()
    await waitFor(() => codeCopy?.textContent?.trim() === '已复制', 2000)
    check(
      '代码块复制反馈',
      codeCopy?.textContent?.trim() === '已复制',
      codeCopy?.textContent ?? 'missing'
    )

    const toolCard = all('.w1-amsg').at(-1)?.querySelector('.w1-tool')
    check(
      '工具调用渲染成卡片且状态已完成',
      toolCard?.textContent?.includes('Read') &&
        toolCard?.textContent?.includes('src/main/index.ts') &&
        toolCard?.textContent?.includes('完成'),
      toolCard?.textContent ?? 'missing'
    )
    check('真实回复不是演示文案', !streamedText.includes('我先读取今天的看板'), streamedText)

    const copyButton = all('.w1-amsg .w1-copy[aria-label="复制这条回复"]').at(-1)
    check('助手消息有复制按钮', Boolean(copyButton))
    copyButton?.click()
    await waitFor(() => (copyButton?.textContent ?? '') === '已复制', 2000)
    check(
      '复制后给出已复制反馈',
      (copyButton?.textContent ?? '') === '已复制',
      copyButton?.textContent ?? 'missing'
    )

    const contextInput = one('#composer-input')
    contextInput?.focus()
    const contextValue = '附件上下文 @smoke'
    const contextSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    contextSetter.call(contextInput, contextValue)
    contextInput?.setSelectionRange?.(contextValue.length, contextValue.length)
    contextInput?.dispatchEvent(new Event('input', { bubbles: true }))
    const contextReady = await waitFor(() => Boolean(one('.w1-ctxpick-row')), 3000)
    const contextRow = one('.w1-ctxpick-row')
    check(
      '输入 @ 弹出工作区文件选择器',
      contextReady &&
        Boolean(contextRow) &&
        (contextRow?.textContent ?? '').includes('smoke-note.txt'),
      contextRow?.textContent ?? 'missing'
    )
    contextRow?.click()
    await waitFor(() => (one('.w1-ctxchip')?.textContent ?? '').includes('smoke-note.txt'), 2000)
    const contextChip = one('.w1-ctxchip')
    check(
      '@ 选择后出现附件标签',
      (contextChip?.textContent ?? '').includes('smoke-note.txt'),
      contextChip?.textContent ?? 'missing'
    )
    if (window.__WS_SMOKE_SHOT__) {
      // 重新打开选择器，让截图同时看到附件标签与文件列表；仅由 WS_SMOKE_CONTEXT_SHOT 开启。
      await sleep(400)
      contextSetter.call(contextInput, '附件上下文  ')
      contextInput?.dispatchEvent(new Event('input', { bubbles: true }))
      await sleep(40)
      const reopenValue = '附件上下文  @'
      contextSetter.call(contextInput, reopenValue)
      contextInput?.setSelectionRange?.(reopenValue.length, reopenValue.length)
      contextInput?.dispatchEvent(new Event('input', { bubbles: true }))
      const reopened = await waitFor(() => Boolean(one('.w1-ctxpick-row')), 2000)
      check('@ 选择器在附加后可再次打开', reopened)
      const panel = one('.w1-pop')
      const panelRect = panel?.getBoundingClientRect()
      const stack = panelRect
        ? document
            .elementsFromPoint(panelRect.left + 40, panelRect.top + 60)
            .slice(0, 5)
            .map((el) => el.tagName.toLowerCase() + '.' + String(el.className).slice(0, 40))
        : []
      check(
        '@ 弹层层叠在聊天线程之上',
        stack[0]?.includes('w1-ctxpick') === true,
        String(getComputedStyle(panel ?? document.body).zIndex) + ' · ' + stack.join(' > ')
      )
      console.log('SMOKE_CONTEXT_SHOT')
      await sleep(10000)
      const closeValue = '附件上下文 '
      contextSetter.call(contextInput, closeValue)
      contextInput?.setSelectionRange?.(closeValue.length, closeValue.length)
      contextInput?.dispatchEvent(new Event('input', { bubbles: true }))
      await sleep(150)
    }
    contextInput?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
    )
    const contextReply = await waitFor(
      () => (all('.w1-amsg').at(-1)?.textContent ?? '').includes('已读取 smoke-note.txt'),
      4000
    )
    check(
      '@ 附件内容注入提示词',
      contextReply &&
        (all('.w1-amsg').at(-1)?.querySelector('.w1-atext')?.textContent ?? '').includes(
          '内容完整'
        ),
      all('.w1-amsg').at(-1)?.querySelector('.w1-atext')?.textContent ?? 'missing'
    )
    const contextUser = all('.w1-umsg').at(-1)
    check(
      '用户消息保留附件路径',
      (contextUser?.textContent ?? '').includes('@smoke-note.txt'),
      contextUser?.textContent ?? 'missing'
    )
    const contextPersisted = await waitFor(async () => {
      const bundle = await window.ws.agent.threads()
      return bundle.messages.some(
        (message) => message.text === '附件上下文' && message.contextFiles?.includes('smoke-note.txt')
      )
    }, 3000)
    check('附件路径已落库', contextPersisted)

    const questionInput = one('#composer-input')
    setValue(questionInput, '需要问答')
    await sleep(80)
    questionInput.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
    )
    const questionShown = await waitFor(() => Boolean(one('.w1-question')), 15000)
    check(
      'Agent 提问显示独立问题卡',
      questionShown && all('.w1-qgroup').length === 2 && !one('.w1-toolperm'),
      String(all('.w1-qgroup').length)
    )
    const otherOption = byText('.w1-qopt', '其它')
    otherOption?.querySelector('input')?.click()
    const otherInputReady = await waitFor(
      () => Boolean(one('.w1-question .w1-qotherinput')),
      1500
    )
    check(
      '提问其它输入通过连续展开区域显示',
      otherInputReady &&
        otherOption?.querySelector('input')?.getAttribute('aria-describedby') ===
          'question-other-0' &&
        Boolean(document.getElementById('question-other-0')),
      otherInputReady ? 'ready' : 'missing'
    )
    const staging = byText('.w1-qopt', 'Staging')
    staging?.querySelector('input')?.click()
    byText('.w1-qopt', '类型检查')?.querySelector('input')?.click()
    byText('.w1-qopt', '单元测试')?.querySelector('input')?.click()
    await waitFor(
      () =>
        staging?.querySelector('input')?.checked === true &&
        byText('.w1-qopt', '类型检查')?.querySelector('input')?.checked === true &&
        byText('.w1-qopt', '单元测试')?.querySelector('input')?.checked === true,
      2000
    )
    check(
      '问答单选与多选都可选择',
      staging?.querySelector('input')?.checked === true &&
        byText('.w1-qopt', '类型检查')?.querySelector('input')?.checked === true &&
        byText('.w1-qopt', '单元测试')?.querySelector('input')?.checked === true,
      all('.w1-qopt.on').length + ' selected'
    )
    byText('.w1-qacts .w1-pb.pri', '提交回答')?.click()
    const questionAnswered = await waitFor(
      () =>
        !one('.w1-question') &&
        (all('.w1-atext').at(-1)?.textContent ?? '').includes(
          '问答完成：Staging / 类型检查, 单元测试'
        ),
      5000
    )
    check(
      '问答提交后回写答案并继续',
      questionAnswered,
      all('.w1-atext').at(-1)?.textContent ?? ''
    )

    const failInput = one('#composer-input')
    setValue(failInput, '这次注定失败')
    await sleep(80)
    failInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }))
    const failReported = await waitFor(
      () =>
        (all('.w1-amsg .w1-atext.error').at(-1)?.textContent ?? '').includes('模拟失败'),
      4000
    )
    const failedText = all('.w1-amsg').at(-1)?.querySelector('.w1-atext')
    check(
      'CLI 失败时明确报错',
      failReported && failedText?.classList.contains('error') === true,
      failedText?.textContent ?? 'missing'
    )
    const failIdle = await waitFor(() => !one('.w1-typing, .w1-streamwaiting, .w1-atext-streaming'), 2000)
    check('失败后不残留等待动画', failIdle && !one('.w1-typing, .w1-streamwaiting, .w1-atext-streaming'))

    const errorsBefore = all('.w1-atext.error').length
    const userMessagesBefore = all('.w1-umsg').length
    all('.w1-amsg .w1-retry').at(-1)?.click()
    const retried = await waitFor(() => all('.w1-atext.error').length === errorsBefore + 1, 5000)
    check(
      '失败回合可手动重试且不重复用户消息',
      retried && all('.w1-umsg').length === userMessagesBefore,
      (errorsBefore + 1) + ' errors · ' + all('.w1-umsg').length + '/' + userMessagesBefore
    )

    const askInput = one('#composer-input')
    setValue(askInput, '需要审批')
    await sleep(80)
    askInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }))
    await waitFor(
      () =>
        !!one('.w1-toolperm') &&
        (one('.w1-toolperm')?.textContent ?? '').includes('tmp/stub.txt'),
      2000
    )
    check(
      '工具审批卡出现并显示目标',
      !!one('.w1-toolperm') &&
        (one('.w1-toolperm')?.textContent ?? '').includes('Write') &&
        (one('.w1-toolperm')?.textContent ?? '').includes('tmp/stub.txt'),
      one('.w1-toolperm')?.textContent?.slice(0, 80) ?? ''
    )
    await waitFor(
      () => Boolean(one('.w1-statusisland[data-kind="approval"]')),
      2000
    )
    const approvalIsland = one('.w1-statusisland[data-kind="approval"]')
    check(
      '审批状态岛使用真实 DOM 计数',
      approvalIsland?.textContent?.includes('待审批') === true,
      approvalIsland?.textContent ?? 'missing'
    )
    const approvalDiff = await waitFor(
      () =>
        !!one('.w1-toolperm .w1-diffview') &&
        (one('.w1-toolperm .w1-diffview')?.textContent ?? '').includes('tmp/stub.txt') &&
        (one('.w1-toolperm .w1-diffview')?.textContent ?? '').includes('ok'),
      3000
    )
    check(
      '审批卡展示文件改动 diff',
      approvalDiff && (one('.w1-toolperm .w1-diffview-kind')?.textContent ?? '') === '新增',
      one('.w1-toolperm .w1-diffview')?.textContent?.slice(0, 100) ?? 'missing'
    )
    const approvalActionsVisible = await waitFor(() => {
      const card = one('.w1-toolperm .w1-pb.pri')
      const thread = one('.w1-thread')
      if (!card || !thread) return false
      const action = card.getBoundingClientRect()
      const viewport = thread.getBoundingClientRect()
      return action.top >= viewport.top && action.bottom <= viewport.bottom
    }, 3000)
    check(
      '审批卡操作按钮随 diff 展开保持可见',
      approvalActionsVisible,
      one('.w1-toolperm .w1-pb.pri')?.getBoundingClientRect().top + ' / ' +
        one('.w1-thread')?.getBoundingClientRect().bottom
    )
    byText('.w1-toolperm .w1-pb.pri', '允许一次')?.click()
    await waitFor(
      () =>
        !one('.w1-toolperm') &&
        (one('.w1-thread')?.textContent ?? '').includes('已写入临时文件'),
      2500
    )
    check(
      '允许后 CLI 继续并写入工具卡',
      !one('.w1-toolperm') &&
        (one('.w1-thread')?.textContent ?? '').includes('已写入临时文件') &&
        (one('.w1-thread')?.textContent ?? '').includes('tmp/stub.txt'),
      one('.w1-thread')?.textContent?.slice(-80) ?? ''
    )
    const diffToggle = all('.w1-tool .w1-tooldiff').at(-1)
    diffToggle?.click()
    const toolDiff = await waitFor(
      () =>
        !!one('.w1-toolwrap .w1-diffview') &&
        (one('.w1-toolwrap .w1-diffview')?.textContent ?? '').includes('tmp/stub.txt'),
      3000
    )
    check(
      '工具卡可展开查看改动',
      toolDiff && (diffToggle?.textContent ?? '').includes('收起改动'),
      one('.w1-toolwrap .w1-diffview')?.textContent?.slice(0, 100) ?? 'missing'
    )
    check(
      '工具卡 Diff 展开按钮指向连续区域',
      Boolean(
        diffToggle?.getAttribute('aria-controls') &&
          document.getElementById(diffToggle.getAttribute('aria-controls'))
      ),
      diffToggle?.getAttribute('aria-controls') ?? 'missing'
    )

    setValue(askInput, '需要审批')
    await sleep(80)
    askInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }))
    await waitFor(() => !!one('.w1-toolperm'), 2000)
    byText('.w1-toolperm .w1-pb', '拒绝')?.click()
    await waitFor(
      () => !one('.w1-toolperm') && (one('.w1-thread')?.textContent ?? '').includes('权限被拒绝'),
      2500
    )
    check(
      '拒绝后 CLI 停止写入',
      !one('.w1-toolperm') && (one('.w1-thread')?.textContent ?? '').includes('权限被拒绝'),
      one('.w1-thread')?.textContent?.slice(-80) ?? ''
    )

    const sessionAskInput = one('#composer-input')
    setValue(sessionAskInput, '连续审批')
    await sleep(80)
    sessionAskInput.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
    )
    const firstWriteCard = await waitFor(
      () => (one('.w1-toolperm')?.textContent ?? '').includes('连续审批第一次'),
      2500
    )
    check(
      '敏感工具卡没有此工作区允许',
      firstWriteCard && !(one('.w1-toolperm')?.textContent ?? '').includes('此工作区允许'),
      one('.w1-toolperm')?.textContent?.slice(0, 140) ?? 'missing'
    )
    byText('.w1-toolperm .w1-pb', '本会话允许')?.click()
    const sessionAllowed = await waitFor(
      () =>
        (one('.w1-thread')?.textContent ?? '').includes('连续审批：两次均允许') &&
        !one('.w1-toolperm'),
      3000
    )
    check(
      '本会话允许后第二次 Write 自动放行',
      sessionAllowed,
      one('.w1-thread')?.textContent?.slice(-120) ?? ''
    )

    const checkpointInput = one('#composer-input')
    setValue(checkpointInput, '检查点写入')
    await sleep(80)
    checkpointInput.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
    )
    const checkpointCard = await waitFor(
      () => (one('.w1-toolperm')?.textContent ?? '').includes('checkpoint.txt'),
      3000
    )
    check('检查点样例弹出写入审批', checkpointCard, one('.w1-toolperm')?.textContent ?? 'missing')
    byText('.w1-toolperm .w1-pb', '允许一次')?.click()
    const checkpointWritten = await waitFor(
      () => (one('.w1-thread')?.textContent ?? '').includes('检查点写入完成'),
      4000
    )
    const checkpointSession = (await window.ws.agent.threads()).sessions.find(
      (session) => session.title === '测一下多会话回复'
    )
    let writtenText = ''
    if (checkpointSession) {
      const file = await window.ws.agent.readWorkspaceFile(checkpointSession.id, 'checkpoint.txt')
      writtenText = file.text
    }
    check(
      '允许后文件被改写',
      checkpointWritten && writtenText === '改后内容',
      writtenText || 'missing'
    )
    const checkpointStored = checkpointSession
      ? await waitFor(async () => {
          const list = await window.ws.agent.checkpoints(checkpointSession.id)
          return list.length > 0
        }, 3000)
      : false
    check('检查点已落库', checkpointStored)
    const checkpointTurnText = () =>
      all('.w1-turnchanges').find((el) => el.textContent?.includes('checkpoint.txt'))
        ?.textContent ?? ''
    const turnSummary = await waitFor(
      () =>
        checkpointTurnText().includes('1 个文件') &&
        checkpointTurnText().includes('+1') &&
        checkpointTurnText().includes('−1'),
      3000
    )
    check(
      '回合改动摘要显示文件与行数',
      turnSummary && checkpointTurnText().includes('checkpoint.txt'),
      checkpointTurnText().slice(0, 160) || 'missing'
    )
    const turnRollback = await waitFor(() => Boolean(one('.w1-tc-rollback')), 3000)
    check('最新回合有回退入口', turnRollback, one('.w1-tc-rollback')?.textContent ?? 'missing')
    if (window.__WS_SMOKE_TURN_SHOT__) {
      const previousTheme = document.documentElement.dataset.theme
      const previousStoredTheme = localStorage.getItem('workstation.theme')
      if (window.__WS_SMOKE_TURN_THEME__ === 'light') {
        document.documentElement.dataset.theme = 'light'
        localStorage.setItem('workstation.theme', 'light')
        await sleep(400)
      }
      const turnThread = one('.w1-thread')
      if (turnThread) turnThread.scrollTop = turnThread.scrollHeight
      await sleep(200)
      console.log('SMOKE_TURN_SHOT')
      await sleep(1200)
      if (window.__WS_SMOKE_TURN_THEME__ === 'light') {
        if (previousTheme) document.documentElement.dataset.theme = previousTheme
        else document.documentElement.removeAttribute('data-theme')
        if (previousStoredTheme === null) localStorage.removeItem('workstation.theme')
        else localStorage.setItem('workstation.theme', previousStoredTheme)
        await sleep(300)
      }
    }
    one('.w1-tc-rollback')?.click()
    await waitFor(() => (one('.w1-tc-rollback')?.textContent ?? '').includes('再次点击确认'), 2000)
    check(
      '回合回退需要二次确认',
      (one('.w1-tc-rollback')?.textContent ?? '').includes('再次点击确认'),
      one('.w1-tc-rollback')?.textContent ?? 'missing'
    )
    byText('.w1-aworkspacefiles', '检查点')?.click()
    const checkpointRow = await waitFor(() => Boolean(one('.w1-cprow')), 3000)
    check('检查点面板列出快照', checkpointRow, one('.w1-cprow')?.textContent ?? 'missing')
    const checkpointSheet = one('.w1-wssheet')
    const sheetTop = checkpointSheet
      ? (() => {
          const rect = checkpointSheet.getBoundingClientRect()
          return document.elementFromPoint(rect.left + 40, rect.top + 40)
        })()
      : null
    check(
      '检查点面板在聊天线程之上',
      Boolean(checkpointSheet) && Boolean(sheetTop) && checkpointSheet.contains(sheetTop),
      sheetTop?.className ?? 'missing'
    )
    if (window.__WS_SMOKE_CHECKPOINT_SHOT__) {
      console.log('SMOKE_CHECKPOINT_SHOT')
      await sleep(6000)
    }
    one('.w1-cprollback')?.click()
    await waitFor(() => (one('.w1-cprollback')?.textContent ?? '').includes('确认回退'), 2000)
    check(
      '回退需要二次确认',
      (one('.w1-cprollback')?.textContent ?? '').includes('确认回退'),
      one('.w1-cprollback')?.textContent ?? 'missing'
    )
    one('.w1-cprollback')?.click()
    const rollbackDone = await waitFor(
      () => (one('.w1-toast')?.textContent ?? '').includes('已回退'),
      4000
    )
    let restoredText = ''
    if (checkpointSession) {
      const file = await window.ws.agent.readWorkspaceFile(checkpointSession.id, 'checkpoint.txt')
      restoredText = file.text
    }
    check(
      '回退恢复写入前内容',
      rollbackDone && restoredText === '原始内容',
      restoredText || 'missing'
    )
    one('.w1-wssheet .w1-fleetclose')?.click()
    await waitFor(() => !one('.w1-wssheet'), 2000)
    const turnRestored = await waitFor(
      () => checkpointTurnText().includes('已回退'),
      4000
    )
    check(
      '回合摘要同步已回退状态',
      turnRestored && !one('.w1-tc-rollback'),
      checkpointTurnText().slice(0, 160) || 'missing'
    )

    const planInput = one('#composer-input')
    byText('.w1-planmode', '计划模式')?.click()
    await waitFor(() => one('.w1-planmode')?.getAttribute('aria-pressed') === 'true', 2000)
    check(
      '计划模式按钮切换为执行',
      one('.w1-planmode')?.getAttribute('aria-pressed') === 'true',
      one('.w1-planmode')?.textContent ?? 'missing'
    )
    setValue(planInput, '计划模式 看入口')
    await sleep(80)
    planInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }))
    const planReplied = await waitFor(
      () => (one('.w1-thread')?.textContent ?? '').includes('计划模式：只读'),
      4000
    )
    check('计划模式传递到 CLI', planReplied)
    setValue(planInput, '需要审批')
    await sleep(80)
    planInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }))
    const planDenied = await waitFor(
      () => (one('.w1-thread')?.textContent ?? '').includes('权限被拒绝'),
      4000
    )
    check(
      '计划模式不发写入审批卡',
      planDenied && !one('.w1-toolperm'),
      one('.w1-thread')?.textContent?.slice(-80) ?? 'missing'
    )
    await waitFor(() => one('.w1-planmode:not([disabled])') !== null, 3000)
    byText('.w1-planmode', '切到执行')?.click()
    const backToAct = await waitFor(
      () => one('.w1-planmode')?.getAttribute('aria-pressed') === 'false',
      3000
    )
    check('切回执行模式', backToAct, one('.w1-planmode')?.getAttribute('aria-pressed') ?? 'missing')

    const imageInput = one('#composer-input')
    const imageB64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
    const imageBytes = Uint8Array.from(atob(imageB64), (char) => char.charCodeAt(0))
    const imageTransfer = new DataTransfer()
    imageTransfer.items.add(new File([imageBytes], 'shot.png', { type: 'image/png' }))
    imageInput?.dispatchEvent(
      new ClipboardEvent('paste', {
        clipboardData: imageTransfer,
        bubbles: true,
        cancelable: true
      })
    )
    const imageChip = await waitFor(() => Boolean(one('.w1-imgchip')), 4000)
    check('粘贴图片生成附件标签', imageChip, one('.w1-imgchip')?.textContent ?? 'missing')
    setValue(imageInput, '图片上下文')
    await sleep(80)
    imageInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }))
    const imageReply = await waitFor(
      () => (one('.w1-thread')?.textContent ?? '').includes('图片：已收到 1 张 image/png'),
      4000
    )
    const imageThumb = await waitFor(() => Boolean(one('.w1-umsgimage')), 3000)
    check('图片以 base64 注入 Claude', imageReply)
    check(
      '用户消息显示图片缩略图',
      imageThumb && (one('.w1-umsgimage')?.getAttribute('src') ?? '').startsWith('data:image/png'),
      one('.w1-umsgimage')?.getAttribute('src')?.slice(0, 30) ?? 'missing'
    )
    const imagePersisted = checkpointSession
      ? await waitFor(async () => {
          const bundle = await window.ws.agent.threads()
          return bundle.messages.some(
            (message) => message.text === '图片上下文' && message.images?.length === 1
          )
        }, 3000)
      : false
    check('图片引用已落库', imagePersisted)

    const cleanupImage = await window.ws.agent.saveImage({
      mime: 'image/png',
      data: imageB64,
      name: 'cleanup.png'
    })
    const cleanupA = await window.ws.agent.createSession({
      id: 's-smoke-img-a',
      agent: 'claude',
      title: '图片清理 A'
    })
    const cleanupB = await window.ws.agent.createSession({
      id: 's-smoke-img-b',
      agent: 'claude',
      title: '图片清理 B'
    })
    const cleanupNow = Date.now()
    await window.ws.agent.saveMessage({
      id: 'smoke-img-a-msg',
      sessionId: cleanupA.id,
      role: 'user',
      text: 'A',
      timeLabel: '刚刚',
      images: [cleanupImage],
      createdAt: cleanupNow
    })
    await window.ws.agent.saveMessage({
      id: 'smoke-img-b-msg',
      sessionId: cleanupB.id,
      role: 'user',
      text: 'B',
      timeLabel: '刚刚',
      images: [cleanupImage],
      createdAt: cleanupNow + 1
    })
    await window.ws.agent.deleteSession(cleanupA.id)
    let sharedImageAlive = true
    try {
      await window.ws.agent.imageData(cleanupImage)
    } catch {
      sharedImageAlive = false
    }
    check('共享图片在删除一个会话后保留', sharedImageAlive)
    await window.ws.agent.deleteSession(cleanupB.id)
    let orphanImageRemoved = false
    try {
      await window.ws.agent.imageData(cleanupImage)
    } catch {
      orphanImageRemoved = true
    }
    check('最后一个引用删除后图片文件被清理', orphanImageRemoved)

    const mcpInput = one('#composer-input')
    setValue(mcpInput, 'MCP 概览')
    await sleep(80)
    mcpInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }))
    await waitFor(
      () => (one('.w1-thread')?.textContent ?? '').includes('MCP 概览：读取成功'),
      2500
    )
    const mcpText = all('.w1-amsg').at(-1)?.querySelector('.w1-atext')?.textContent ?? ''
    const mcpTool = all('.w1-amsg').at(-1)?.querySelector('.w1-tool')
    check('MCP 读工具可被 Claude 调用', mcpText.includes('MCP 概览：读取成功'), mcpText)
    check(
      'MCP 工具调用显示为已完成',
      mcpTool?.textContent?.includes('today_overview') && mcpTool?.textContent?.includes('完成'),
      mcpTool?.textContent ?? 'missing'
    )

    const mcpWriteInput = one('#composer-input')
    setValue(mcpWriteInput, 'MCP 写任务')
    await sleep(80)
    mcpWriteInput.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
    )
    await waitFor(
      () => (one('.w1-thread')?.textContent ?? '').includes('MCP 写任务：已创建'),
      2500
    )
    const mcpWriteText = all('.w1-amsg').at(-1)?.querySelector('.w1-atext')?.textContent ?? ''
    const mcpWriteTool = all('.w1-amsg').at(-1)?.querySelector('.w1-tool')
    check('MCP 任务写入返回成功', mcpWriteText.includes('MCP 写任务：已创建'), mcpWriteText)
    check(
      'MCP 写入工具卡显示完成',
      mcpWriteTool?.textContent?.includes('tasks_create') &&
        mcpWriteTool?.textContent?.includes('完成'),
      mcpWriteTool?.textContent ?? 'missing'
    )

    await window.ws.mcp.setPolicy('task', 'ask')
    await sleep(150)
    const mcpAskInput = one('#composer-input')
    setValue(mcpAskInput, 'MCP 审批写入')
    await waitFor(() => one('#composer-input')?.value === 'MCP 审批写入', 1000)
    mcpAskInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }))
    await waitFor(() => !!one('.w1-mcpapprove'), 6000)
    check(
      '询问模式弹出 MCP 写入审批卡',
      !!one('.w1-mcpapprove') &&
        (one('.w1-mcpapprove')?.textContent ?? '').includes('tasks_create') &&
        (one('.w1-mcpapprove')?.textContent ?? '').includes('MCP 审批写入'),
      one('.w1-mcpapprove')?.textContent?.slice(0, 100) ?? 'missing'
    )
    const mcpDeadline = one('.w1-mcpapprove .w1-deadlinering')
    const mcpExpiresAt = Number(mcpDeadline?.dataset.expiresAt)
    check(
      'MCP 审批超时环与共享 60 秒窗口一致',
      Number.isFinite(mcpExpiresAt) && Math.abs(mcpExpiresAt - Date.now() - 60000) < 2000,
      mcpDeadline?.getAttribute('aria-label') ?? 'missing'
    )
    byText('.w1-mcpapprove .w1-pb.pri', '允许一次')?.click()
    await waitFor(
      () =>
        !one('.w1-mcpapprove') &&
        (one('.w1-thread')?.textContent ?? '').includes('MCP 审批写入：已创建'),
      3000
    )
    check(
      '允许一次后写入完成',
      !one('.w1-mcpapprove') &&
        (one('.w1-thread')?.textContent ?? '').includes('MCP 审批写入：已创建'),
      one('.w1-thread')?.textContent?.slice(-100) ?? ''
    )

    const claudeRuleInput = one('#composer-input')
    setValue(claudeRuleInput, 'MCP 规则写入')
    await waitFor(() => one('#composer-input')?.value === 'MCP 规则写入', 1000)
    claudeRuleInput.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
    )
    await waitFor(() => !!one('.w1-mcpapprove'), 6000)
    check(
      'MCP 卡出现此工作区允许',
      (one('.w1-mcpapprove')?.textContent ?? '').includes('此工作区允许'),
      one('.w1-mcpapprove')?.textContent?.slice(0, 120) ?? 'missing'
    )
    byText('.w1-mcpapprove .w1-pb', '此工作区允许')?.click()
    const ruleWriteDone = await waitFor(
      () => (one('.w1-thread')?.textContent ?? '').includes('MCP 规则写入：已创建'),
      3000
    )
    check('MCP 工作区规则允许后写入完成', ruleWriteDone, one('.w1-thread')?.textContent?.slice(-100) ?? '')
    // 规则落库是异步的（落库失败也不阻塞这次允许）：等它真的进了审批规则表再发下一条，
    // 否则下一条写入会照常弹卡，后面的「无卡」与落库断言一起失败。
    await waitFor(async () => {
      const rules = await window.ws.agent.approvalRules()
      return Array.isArray(rules) && rules.length > 0
    }, 3000)

    const autoWriteInput = one('#composer-input')
    setValue(autoWriteInput, 'MCP 自动写入')
    await waitFor(() => one('#composer-input')?.value === 'MCP 自动写入', 1000)
    autoWriteInput.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
    )
    const autoWriteDone = await waitFor(
      () =>
        (one('.w1-thread')?.textContent ?? '').includes('MCP 自动写入：已创建') &&
        !one('.w1-mcpapprove'),
      6000
    )
    check(
      '工作区规则命中后第二次 MCP 写入无卡',
      autoWriteDone,
      one('.w1-thread')?.textContent?.slice(-100) ?? ''
    )

    one('.w1-settings')?.click()
    await waitFor(() => !!one('.w1-settings-sheet'), 2000)
    const ruleShown = await waitFor(
      () => (one('.w1-setrules')?.textContent ?? '').includes('tasks_create'),
      2000
    )
    check('设置页显示审批规则', ruleShown, one('.w1-setrules')?.textContent?.slice(0, 120) ?? 'missing')
    byText('.w1-setrule .w1-setbtn', '撤销')?.click()
    const ruleRevoked = await waitFor(
      () => !(one('.w1-setrules')?.textContent ?? '').includes('tasks_create'),
      2000
    )
    check('设置页可撤销审批规则', ruleRevoked, one('.w1-setrules')?.textContent ?? 'empty')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
    await waitFor(() => !one('.w1-settings-sheet'), 2000)

    const revokedInput = one('#composer-input')
    setValue(revokedInput, 'MCP 审批写入')
    await sleep(80)
    revokedInput.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
    )
    const cardBack = await waitFor(() => !!one('.w1-mcpapprove'), 2500)
    check('撤销后 MCP 写入重新弹卡', cardBack, one('.w1-mcpapprove')?.textContent?.slice(0, 120) ?? 'missing')
    byText('.w1-mcpapprove .w1-pb', '拒绝')?.click()
    await waitFor(() => !one('.w1-mcpapprove'), 2000)

    await window.ws.mcp.setPolicy('task', 'write')
    await sleep(150)

    await navTo('今日')
    await waitFor(() => (one('.w1-main')?.textContent ?? '').includes('MCP 写入测试'), 3000)
    check(
      'MCP 写入后任务出现在今日',
      (one('.w1-main')?.textContent ?? '').includes('MCP 写入测试'),
      one('.w1-main')?.textContent?.slice(0, 120) ?? ''
    )
    await navTo('Agent')
    await waitFor(() => !!document.querySelector('[aria-label="新建 Codex 会话"]'), 3000)

    document.querySelector('[aria-label="新建 Codex 会话"]')?.click()
    await waitFor(
      () =>
        all('.w1-sess').length === 2 &&
        (one('.w1-term')?.textContent ?? '').includes('codex') &&
        (one('.w1-term')?.textContent ?? '').includes('read-only'),
      3000
    )
    check(
      '新建 Codex 会话（继承 CLI 时只读）',
      all('.w1-sess').length === 2 &&
        (one('.w1-term')?.textContent ?? '').includes('codex') &&
        (one('.w1-term')?.textContent ?? '').includes('read-only'),
      one('.w1-term')?.textContent ?? ''
    )
    check(
      '新 Codex 会话先要求工作区',
      !!one('.w1-aworkspacegate') && one('#composer-input')?.disabled === true,
      one('.w1-aworkspace')?.getAttribute('title') ?? 'missing'
    )
    one('.w1-aworkspacegate .w1-pb')?.click()
    const codexWorkspaceReady = await waitFor(
      () => !one('.w1-aworkspacegate') && one('#composer-input')?.disabled === false,
      3000
    )
    check(
      'Codex 工作区选择后启用',
      codexWorkspaceReady && (one('.w1-aworkspace')?.getAttribute('title') ?? '').includes('workspace'),
      one('.w1-aworkspace')?.getAttribute('title') ?? 'missing'
    )
    await waitFor(async () => {
      const bundle = await window.ws.agent.threads()
      return bundle.sessions.filter((session) => session.workspace).length >= 2
    }, 3000)

    const codexInput = one('#composer-input')
    setValue(codexInput, '读一下入口')
    await waitFor(() => one('#composer-input')?.value === '读一下入口', 1000)
    codexInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }))
    await waitFor(
      () =>
        (all('.w1-amsg').at(-1)?.querySelector('.w1-atext')?.textContent ?? '').includes(
          'Codex 只读回复'
        ),
      6000
    )
    await waitFor(() => Boolean(all('.w1-amsg').at(-1)?.querySelector('.w1-tool')), 3000)
    const codexText = all('.w1-amsg').at(-1)?.querySelector('.w1-atext')?.textContent ?? ''
    check('Codex 回复来自 JSONL 流', codexText.includes('Codex 只读回复'), codexText)
    check(
      'Codex 子进程使用会话工作区',
      codexText.includes('工作目录：') && codexText.includes('workspace'),
      codexText.slice(-120)
    )
    const codexTool = all('.w1-amsg').at(-1)?.querySelector('.w1-tool')
    check(
      'Codex 命令渲染成工具卡',
      codexTool?.textContent?.includes('Shell') &&
        codexTool?.textContent?.includes('Get-Content') &&
        codexTool?.textContent?.includes('完成'),
      codexTool?.textContent ?? 'missing'
    )

    byText('.w1-sess', '测一下多会话回复')?.click()
    await waitFor(() => (one('.w1-term')?.textContent ?? '').includes('claude'), 3000)
    check(
      '可切回 Claude 会话',
      (one('.w1-term')?.textContent ?? '').includes('claude'),
      one('.w1-term')?.textContent ?? ''
    )
`
