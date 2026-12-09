// 冒烟渲染层脚本片段（4122–4762 行）。整体按顺序拼接后一次注入，改动时不要在这里引入反引号或 ${}。
module.exports = `    // 数据桥与能力中心解耦：11 个数据工具在基础设置里断言
    byText('.w1-settabs button', '基础')?.click()
    await waitFor(() => all('.w1-caprow.builtin').length === 11, 3000)

    const basePane = all('.w1-setpane').at(-1)
    check(
      '基础设置数据桥展示 11 个数据工具',
      all('.w1-caprow.builtin').length === 11 &&
        (basePane?.textContent ?? '').includes('tasks_list') &&
        (basePane?.textContent ?? '').includes('notes_create'),
      String(all('.w1-caprow.builtin').length)
    )

    // 内置工具开关：关闭后桥不再列出该工具，重新打开恢复
    byText('.w1-caprow', 'notes_create')?.querySelector('.w1-setbtn')?.click()
    const toolOff = await waitFor(async () => {
      const list = await window.ws.capability.builtinTools()
      if (list.find((tool) => tool.name === 'notes_create')?.enabled !== false) return false
      // IPC 返回与 React 重渲染是两条路径，等行本身也变成关闭态再判定
      return (byText('.w1-caprow', 'notes_create')?.className ?? '').includes('off')
    }, 3000)
    check(
      '内置工具可单独关闭',
      toolOff,
      byText('.w1-caprow', 'notes_create')?.className ?? 'missing'
    )
    byText('.w1-caprow', 'notes_create')?.querySelector('.w1-setbtn')?.click()
    const toolOn = await waitFor(async () => {
      const list = await window.ws.capability.builtinTools()
      if (list.find((tool) => tool.name === 'notes_create')?.enabled !== true) return false
      return !(byText('.w1-caprow', 'notes_create')?.className ?? '').includes('off')
    }, 3000)
    check(
      '内置工具可重新启用',
      toolOn,
      byText('.w1-caprow', 'notes_create')?.className ?? 'missing'
    )

    // MCP 页反馈：未启用的 Server 点 ☆、跨首选组的 ↑↓ 都要有可见说明，不能静默无反应
    await window.ws.capability.mcp.add({
      name: '未启用 MCP',
      transport: 'http',
      url: 'http://127.0.0.1:9/mcp',
      auth: 'headers',
      headers: {}
    })
    // 能力中心读的是面板挂载时的快照；从基础切回来让它重新读库
    byText('.w1-settabs button', '能力中心')?.click()
    await waitFor(() => !!one('.w1-cap'), 3000)
    byText('.w1-capnav button', 'MCP')?.click()
    await waitFor(() => Boolean(byText('.w1-caprow', '未启用 MCP')), 3000)
    check(
      'MCP 行标注来源与依赖',
      Boolean(one('.w1-capsrc')) &&
        ['本机', '外部'].some((tag) => (one('.w1-capsrc')?.textContent ?? '').includes(tag)),
      one('.w1-capsrc')?.textContent ?? 'missing'
    )

    // 内置工具页：按 Agent 切换原生开关，落库后进入下一次会话的注入参数
    const surfaceInitial = await window.ws.capability.toolSurface()
    check(
      '工具面按 Agent 返回原生 / MCP / 技能 / 数据桥',
      surfaceInitial.claude.native.length >= 4 &&
        surfaceInitial.codex.native.some((tool) => tool.id === 'computer-use') &&
        surfaceInitial.claude.builtin.length === 11 &&
        surfaceInitial.claude.mcp.some((server) => server.name === 'HTTP MCP') &&
        surfaceInitial.claude.skills.some((skill) => skill.enabled),
      JSON.stringify({
        native: surfaceInitial.claude.native.length,
        mcp: surfaceInitial.claude.mcp.length,
        skills: surfaceInitial.claude.skills.length
      })
    )
    byText('.w1-capnav button', '内置工具')?.click()
    await waitFor(() => Boolean(byText('.w1-caprow', '访问网络')), 3000)
    // 环境自检要 spawn 六次 --version，机器繁忙时返回慢；等它落盘再断言，不要立刻读 DOM
    const envReady = await waitFor(() => all('.w1-capenvitem').length === 6, 15000)
    check(
      '内置工具页环境自检显示本机命令',
      envReady && (one('.w1-capenv')?.textContent ?? '').includes('node'),
      String(all('.w1-capenvitem').length) +
        ' · ' +
        (one('.w1-capenv')?.textContent?.slice(0, 80) ?? 'missing')
    )
    const nativeText = one('.w1-cap')?.textContent ?? ''
    check(
      'Claude 原生目录覆盖问答技能计划场景',
      nativeText.includes('交互问答') &&
        nativeText.includes('技能加载') &&
        nativeText.includes('计划模式'),
      nativeText.slice(0, 120)
    )
    const claudeWebRow = byText('.w1-caprow', '访问网络')
    claudeWebRow?.querySelector('.w1-setbtn')?.click()
    const claudeWebOff = await waitFor(async () => {
      const bundle = await window.ws.capability.toolSurface()
      return (
        bundle.claude.native.find((tool) => tool.id === 'web')?.enabled === false &&
        (byText('.w1-caprow', '访问网络')?.className ?? '').includes('off')
      )
    }, 3000)
    check(
      'Claude 原生工具可关闭并落库',
      claudeWebOff,
      byText('.w1-caprow', '访问网络')?.className ?? 'missing'
    )

    // 首选：MCP 页 ☆ → ★ 落库、置顶；注入预览在内置工具页
    byText('.w1-capnav button', 'MCP')?.click()
    await waitFor(() => Boolean(byText('.w1-caprow', 'HTTP MCP')), 3000)
    const httpRow = byText('.w1-caprow', 'HTTP MCP')
    httpRow?.querySelector('.w1-capprefbtn')?.click()
    const preferredSaved = await waitFor(async () => {
      const bundle = await window.ws.capability.toolSurface()
      const top = bundle.claude.mcp[0]
      return (
        bundle.claude.mcp.find((server) => server.name === 'HTTP MCP')?.preferred === true &&
        top?.name === 'HTTP MCP' &&
        (byText('.w1-caprow', 'HTTP MCP')?.querySelector('.w1-capprefbtn')?.textContent ?? '') ===
          '★'
      )
    }, 3000)
    byText('.w1-capnav button', '内置工具')?.click()
    const capPreviewReady = await waitFor(() => Boolean(one('.w1-capprompt')), 3000)
    const promptPreview = one('.w1-capprompt')?.textContent ?? ''
    check(
      '首选落库并置顶，注入文本单独成组',
      preferredSaved &&
        capPreviewReady &&
        promptPreview.includes('首选：HTTP MCP') &&
        promptPreview.includes('CLI 原生工具'),
      promptPreview.slice(0, 160)
    )

    // 用途说明：MCP 页首选行出现输入框，失焦保存后进入内置工具页的注入预览
    byText('.w1-capnav button', 'MCP')?.click()
    await sleep(250)
    const findNoteInput = () =>
      [...document.querySelectorAll('.w1-capnoteedit input')].find((input) =>
        (input.closest('.w1-caprow')?.textContent ?? '').includes('HTTP MCP')
      )
    const fillNote = async () => {
      const input = findNoteInput()
      if (!input) return ''
      input.focus()
      input.value = '需要窗口截图时先调用'
      input.dispatchEvent(new Event('input', { bubbles: true }))
      await sleep(60)
      const live = findNoteInput() ?? input
      live.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
      return live.value
    }
    const noteReady = await waitFor(() => Boolean(findNoteInput()), 3000)
    // 首选刚触发过一次 surface 重渲染；等它提交完再输入，避免撞上节点替换
    if (noteReady) await sleep(250)
    let noteSaved = false
    let noteDraft = ''
    for (let attempt = 0; attempt < 2 && !noteSaved; attempt += 1) {
      noteDraft = await fillNote()
      noteSaved = await waitFor(async () => {
        const bundle = await window.ws.capability.toolSurface()
        const server = bundle.claude.mcp.find((item) => item.name === 'HTTP MCP')
        return server?.note === '需要窗口截图时先调用'
      }, 2500)
    }
    byText('.w1-capnav button', '内置工具')?.click()
    const notePreview = await waitFor(
      () => (one('.w1-capprompt')?.textContent ?? '').includes('用途：需要窗口截图时先调用'),
      3000
    )
    check(
      '首选用途说明落库并进入注入文本',
      noteReady && noteSaved && notePreview,
      String(noteReady) +
        '/' +
        String(noteDraft) +
        ' | ' +
        (one('.w1-capprompt')?.textContent ?? 'missing').slice(0, 180)
    )

    // 未启用：☆ 仍可点击，点击后说明原因（禁用按钮不会显示 title）
    byText('.w1-capnav button', 'MCP')?.click()
    await waitFor(() => Boolean(byText('.w1-caprow', '未启用 MCP')), 3000)
    const disabledRow = byText('.w1-caprow', '未启用 MCP')
    const disabledStar = disabledRow?.querySelector('.w1-capprefbtn')
    const starClickable =
      Boolean(disabledStar) &&
      disabledStar.disabled === false &&
      disabledStar.getAttribute('aria-disabled') === 'true'
    disabledStar?.click()
    const starBlocked = await waitFor(
      () => (one('.w1-toast')?.textContent ?? '').includes('先启用并信任'),
      2000
    )
    // 设置页开着时 toast 不能被遮罩盖住：用命中测试确认它真的在可见层
    const toastHit = (() => {
      const toast = one('.w1-toast')
      if (!toast) return false
      const rect = toast.getBoundingClientRect()
      const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
      return Boolean(hit && (hit === toast || toast.contains(hit)))
    })()
    check(
      '未启用的 MCP 点 ☆ 会说明原因',
      starClickable && starBlocked && toastHit,
      String(starClickable) + ' / ' + (one('.w1-toast')?.textContent ?? 'missing') + ' / 可见 ' + toastHit
    )

    // 首选行与非首选行之间不能换位；↓ 仍可点击，点击后说明原因
    const preferredRow = byText('.w1-caprow', 'HTTP MCP')
    const blockedDown = [...(preferredRow?.querySelectorAll('.w1-capmini') ?? [])].find(
      (button) => button.textContent === '↓'
    )
    const orderBeforeBlocked = (await window.ws.capability.toolSurface()).claude.mcp.map(
      (server) => server.name
    )
    const downClickable = Boolean(blockedDown) && blockedDown.disabled === false
    blockedDown?.click()
    const moveBlocked = await waitFor(
      () => (one('.w1-toast')?.textContent ?? '').includes('首选分组固定置顶'),
      2000
    )
    const orderAfterBlocked = (await window.ws.capability.toolSurface()).claude.mcp.map(
      (server) => server.name
    )
    check(
      '跨首选组的 ↓ 不再静默禁用',
      downClickable && moveBlocked && orderAfterBlocked.join('|') === orderBeforeBlocked.join('|'),
      orderBeforeBlocked.join('|') + ' -> ' + orderAfterBlocked.join('|')
    )
    // 反馈用例的临时 Server 用完即删，后续「落库数量」断言仍按原基线
    const transientMcp = (await window.ws.capability.mcp.list()).find(
      (server) => server.name === '未启用 MCP'
    )
    if (transientMcp) await window.ws.capability.mcp.remove(transientMcp.id)
    // 面板快照还留着已删的 Server；重挂载刷新列表与工具面，再测 Codex 排序
    byText('.w1-settabs button', '基础')?.click()
    await sleep(150)
    byText('.w1-settabs button', '能力中心')?.click()
    await waitFor(
      () =>
        all('.w1-setpane').some(
          (pane) => getComputedStyle(pane).position !== 'absolute' && pane.querySelector('.w1-cap')
        ),
      3000
    )
    const codexSurfacePane = all('.w1-setpane').find(
      (pane) => getComputedStyle(pane).position !== 'absolute' && pane.querySelector('.w1-cap')
    )
    const mcpTab = [...(codexSurfacePane?.querySelectorAll('.w1-capnav button') ?? [])].find(
      (button) => button.textContent === 'MCP'
    )
    mcpTab?.click()
    await sleep(250)

    const codexSegment = [
      ...(codexSurfacePane?.querySelectorAll('.w1-capseg button') ?? [])
    ].find((button) => button.textContent === 'Codex')
    codexSegment?.click()
    await waitFor(
      () =>
        [
          ...(codexSurfacePane?.querySelectorAll('.w1-capseg button') ?? [])
        ].some(
          (button) =>
            button.textContent === 'Codex' && button.getAttribute('aria-pressed') === 'true'
        ),
      3000
    )
    const mcpOrderBefore = (await window.ws.capability.toolSurface()).codex.mcp.map(
      (server) => server.name
    )
    const codexSurfaceMcp = [...(codexSurfacePane?.querySelectorAll('.w1-caprow') ?? [])].find(
      (row) => row.querySelector('.w1-capcopy b')?.textContent.includes('HTTP MCP')
    )
    const downButton = [...(codexSurfaceMcp?.querySelectorAll('.w1-capmini') ?? [])].find(
      (button) => button.textContent === '↓'
    )
    downButton?.click()
    const mcpOrderChanged = await waitFor(async () => {
      const names = (await window.ws.capability.toolSurface()).codex.mcp.map(
        (server) => server.name
      )
      return names.join('|') !== mcpOrderBefore.join('|')
    }, 3000)
    const mcpOrderAfter = (await window.ws.capability.toolSurface()).codex.mcp.map(
      (server) => server.name
    )
    check(
      'MCP 页可调整 Codex 工具顺序',
      mcpOrderChanged && mcpOrderAfter.length === mcpOrderBefore.length,
      JSON.stringify({
        before: mcpOrderBefore.join('|'),
        after: mcpOrderAfter.join('|'),
        codexActive: codexSegment?.getAttribute('aria-pressed') === 'true',
        downLabel: downButton?.textContent ?? 'missing',
        downDisabled: downButton?.disabled ?? null,
        toast: one('.w1-toast')?.textContent ?? '',
        codexPreferred: (await window.ws.capability.toolSurface()).codex.mcp.map(
          (server) => ({ name: server.name, preferred: server.preferred })
        )
      })
    )

    byText('.w1-capnav button', '内置工具')?.click()
    await waitFor(() => Boolean(byText('.w1-caprow', 'Computer Use')), 2000)
    const alwaysOnRows = all('.w1-caprow.alwayson')
    check(
      'Codex 沙箱工具标常开且不给开关',
      alwaysOnRows.length === 3 &&
        alwaysOnRows.every((row) => !row.querySelector('.w1-setbtn')) &&
        (one('.w1-cap')?.textContent ?? '').includes('read_file'),
      String(alwaysOnRows.length)
    )
    byText('.w1-caprow', 'Computer Use')?.querySelector('.w1-setbtn')?.click()
    const codexComputerOff = await waitFor(async () => {
      const bundle = await window.ws.capability.toolSurface()
      if (bundle.codex.native.find((tool) => tool.id === 'computer-use')?.enabled !== false) {
        return false
      }
      // IPC 回包与 React 重渲染是两条路径，等行本身也变成关闭态
      return (byText('.w1-caprow', 'Computer Use')?.className ?? '').includes('off')
    }, 3000)
    check(
      'Codex 原生工具可关闭',
      codexComputerOff && (byText('.w1-caprow', 'Computer Use')?.className ?? '').includes('off'),
      byText('.w1-caprow', 'Computer Use')?.className ?? 'missing'
    )

    // Codex 也要能标首选，并进入它的 developerInstructions
    const codexFirst = (await window.ws.capability.toolSurface()).codex.mcp.find(
      (server) => server.enabled
    )
    const codexPreferredBundle = codexFirst
      ? await window.ws.capability.setPreferredTool('codex', codexFirst.id, true)
      : null
    if (codexFirst) {
      await window.ws.capability.setToolNote('codex', codexFirst.id, '窗口操作时')
    }
    check(
      'Codex MCP 可设为首选',
      Boolean(codexPreferredBundle) &&
        codexPreferredBundle.codex.mcp[0]?.preferred === true &&
        codexPreferredBundle.codex.mcp[0]?.name === codexFirst.name,
      codexFirst ? codexFirst.name : 'missing'
    )
    if (window.__WS_SMOKE_TOOLS_SHOT__) {
      // 第一张：MCP 页的首选 ★ 与用途说明；第二张：内置工具页的注入预览
      const previousToolsTheme = document.documentElement.dataset.theme
      const previousStoredToolsTheme = localStorage.getItem('workstation.theme')
      if (window.__WS_SMOKE_TOOLS_THEME__ === 'light') {
        document.documentElement.dataset.theme = 'light'
        localStorage.setItem('workstation.theme', 'light')
        await sleep(400)
      }
      byText('.w1-capnav button', 'MCP')?.click()
      byText('.w1-capseg button', 'Claude')?.click()
      await waitFor(() => Boolean(byText('.w1-caprow', 'HTTP MCP')), 3000)
      one('.w1-caphead .w1-capkicker')?.scrollIntoView({ block: 'start' })
      await sleep(500)
      console.log('SMOKE_TOOLS_SHOT')
      await sleep(1200)
      if (window.__WS_SMOKE_TOOLS_SHOT2__) {
        byText('.w1-capnav button', '内置工具')?.click()
        await waitFor(() => Boolean(one('.w1-capprompt')), 3000)
        one('.w1-capprompt')?.scrollIntoView({ block: 'center' })
        await sleep(500)
        console.log('SMOKE_TOOLS_SHOT2')
      }
      await sleep(5000)
      if (window.__WS_SMOKE_TOOLS_THEME__ === 'light') {
        if (previousToolsTheme) document.documentElement.dataset.theme = previousToolsTheme
        else document.documentElement.removeAttribute('data-theme')
        if (previousStoredToolsTheme === null) localStorage.removeItem('workstation.theme')
        else localStorage.setItem('workstation.theme', previousStoredToolsTheme)
        await sleep(300)
      }
    }
    if (window.__WS_SMOKE_REC_SHOT__) {
      const recPrevTheme = document.documentElement.dataset.theme
      const recPrevStored = localStorage.getItem('workstation.theme')
      if (window.__WS_SMOKE_TOOLS_THEME__ === 'light') {
        document.documentElement.dataset.theme = 'light'
        localStorage.setItem('workstation.theme', 'light')
        await sleep(400)
      }
      byText('.w1-capnav button', '推荐')?.click()
      await waitFor(() => all('.w1-caprow.mcp-rec').length === 3, 4000)
      const recPane = document.querySelector('.w1-setpane')
      if (recPane) recPane.scrollTop = 0
      await sleep(500)
      console.log('SMOKE_REC_SHOT')
      await sleep(900)
      if (window.__WS_SMOKE_TOOLS_THEME__ === 'light') {
        if (recPrevTheme) document.documentElement.dataset.theme = recPrevTheme
        else document.documentElement.removeAttribute('data-theme')
        if (recPrevStored === null) localStorage.removeItem('workstation.theme')
        else localStorage.setItem('workstation.theme', recPrevStored)
        await sleep(300)
      }
    }
    byText('.w1-capseg button', 'Claude')?.click()
    await sleep(200)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
    await waitFor(() => !one('.w1-settings-sheet'), 2000)

    await navTo('Agent')
    byText('.w1-sess', '测一下多会话回复')?.click()
    await sleep(400)
    const capabilityInput = one('#composer-input')
    setValue(capabilityInput, '能力中心检查')
    await sleep(80)
    capabilityInput.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
    )
    const capabilityReply = await waitFor(
      () => (one('.w1-thread')?.textContent ?? '').includes('能力中心：插件'),
      3000
    )
    const capabilityText = one('.w1-thread')?.textContent ?? ''
    check(
      '私有插件与 MCP 注入 Claude 会话',
      capabilityReply &&
        capabilityText.includes('claude-plugins') &&
        capabilityText.includes('memory') &&
        capabilityText.includes('workstationforone=http') &&
        capabilityText.includes('http-mcp=http') &&
        capabilityText.includes('审批 mcp__workstationforone__approval_request') &&
        capabilityText.includes('严格 true'),
      capabilityText.slice(-180)
    )
    check(
      '工具面关闭项与优先级提示进入 Claude 会话',
      capabilityText.includes('禁用 ') &&
        capabilityText.includes('WebFetch') &&
        capabilityText.includes('WebSearch') &&
        capabilityText.includes('优先级 有') &&
        capabilityText.includes('首选 首选') &&
        capabilityText.includes('说明 有'),
      capabilityText.slice(-260)
    )

    one('.w1-aworkspacefiles')?.click()
    const workspaceSheet = await waitFor(() => !!one('.w1-wssheet'), 2000)
    const workspaceTree = one('.w1-wstree')?.textContent ?? ''
    check(
      'Agent 工作区文件树可打开',
      workspaceSheet && workspaceTree.includes('smoke-note.txt') && workspaceTree.includes('src'),
      workspaceTree.slice(0, 100)
    )
    byText('.w1-wsfile', 'smoke-note.txt')?.click()
    const workspacePreview = await waitFor(
      () => (one('.w1-wspreview pre')?.textContent ?? '').includes('workspace smoke preview'),
      3000
    )
    check(
      '工作区文件可只读预览',
      workspacePreview,
      one('.w1-wspreview')?.textContent?.slice(0, 100) ?? 'missing'
    )
    one('.w1-wssheet')?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })
    )
    await waitFor(() => !one('.w1-wssheet'), 2000)

    await navTo('Agent')
    byText('.w1-sess', '读一下入口')?.click()
    await sleep(350)
    check(
      'Codex Provider 激活后显示 app-server 审批模式',
      (one('.w1-term')?.textContent ?? '').includes('app-server') &&
        (one('.w1-perms')?.textContent ?? '').includes('写入 需审批'),
      one('.w1-term')?.textContent ?? ''
    )
    const providerLabelShown = await waitFor(
      () => (one('.w1-model')?.textContent ?? '').includes('Smoke Codex Provider'),
      3000
    )
    const providerLabelText = one('.w1-model')?.textContent ?? ''
    check(
      '输入栏显示当前 Provider 与模型',
      providerLabelShown && providerLabelText.includes('smoke-codex-model'),
      providerLabelText || 'missing'
    )
    const codexWriteInput = one('#composer-input')
    setValue(codexWriteInput, '写一个文件')
    await sleep(80)
    codexWriteInput.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
    )
    const approvalShown = await waitFor(
      () =>
        (one('.w1-toolperm')?.textContent ?? '').includes('Shell') &&
        (one('.w1-toolperm')?.textContent ?? '').includes('Set-Content'),
      5000
    )
    check(
      'Codex 工作区审批卡出现',
      approvalShown,
      one('.w1-toolperm')?.textContent?.slice(0, 140) ?? 'missing'
    )
    check(
      'Codex 敏感工具卡没有此工作区允许',
      approvalShown && !(one('.w1-toolperm')?.textContent ?? '').includes('此工作区允许'),
      one('.w1-toolperm')?.textContent?.slice(0, 140) ?? 'missing'
    )
    byText('.w1-toolperm .w1-pb', '本会话允许')?.click()
    const codexWriteDone = await waitFor(
      () =>
        !one('.w1-toolperm') &&
        (one('.w1-thread')?.textContent ?? '').includes('已允许写入。'),
      6000
    )
    check(
      'Codex 本会话允许后继续本轮',
      codexWriteDone &&
        (all('.w1-amsg').at(-1)?.textContent ?? '').includes('已允许写入。'),
      all('.w1-amsg').at(-1)?.textContent?.slice(-120) ?? 'missing'
    )

    const codexRepeatInput = one('#composer-input')
    const codexBefore = all('.w1-amsg').length
    await waitFor(() => !one('.w1-typing, .w1-streamwaiting, .w1-atext-streaming'), 6000)
    setValue(codexRepeatInput, '写一个文件')
    await sleep(80)
    codexRepeatInput.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
    )
    const codexRepeatDone = await waitFor(
      () =>
        all('.w1-amsg').length > codexBefore &&
        (all('.w1-amsg').at(-1)?.textContent ?? '').includes('已允许写入。') &&
        !one('.w1-toolperm'),
      5000
    )
    check('Codex Shell 会话规则命中后无卡', codexRepeatDone, all('.w1-amsg').at(-1)?.textContent?.slice(-120) ?? 'missing')

    const codexPermInput = one('#composer-input')
    await waitFor(() => !one('.w1-typing, .w1-streamwaiting, .w1-atext-streaming'), 6000)
    setValue(codexPermInput, '额外权限')
    await sleep(80)
    codexPermInput.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
    )
    const codexPermCard = await waitFor(
      () => (one('.w1-toolperm')?.textContent ?? '').includes('Permissions'),
      5000
    )
    check(
      'Codex Permissions 卡没有此工作区允许',
      codexPermCard && !(one('.w1-toolperm')?.textContent ?? '').includes('此工作区允许'),
      one('.w1-toolperm')?.textContent?.slice(0, 140) ?? 'missing'
    )
    byText('.w1-toolperm .w1-pb', '允许一次')?.click()
    await waitFor(
      () => (one('.w1-thread')?.textContent ?? '').includes('已授予额外权限'),
      5000
    )

    // Codex 的 request_user_input 走同一张问题卡，答案按问题 id 回写
    const codexQuestionInput = one('#composer-input')
    await waitFor(() => !one('.w1-typing, .w1-streamwaiting, .w1-atext-streaming'), 6000)
    setValue(codexQuestionInput, '提问检查')
    await sleep(80)
    codexQuestionInput.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
    )
    const codexQuestionCard = await waitFor(
      () => (one('.w1-question')?.textContent ?? '').includes('你喜欢猫还是狗？'),
      5000
    )
    const codexQuestionOpt = all('.w1-question .w1-qopt').find((button) =>
      (button.textContent ?? '').includes('狗')
    )
    codexQuestionOpt?.click()
    await sleep(200)
    byText('.w1-question button', '提交回答')?.click()
    const codexQuestionDone = await waitFor(
      () => !one('.w1-question') && (one('.w1-thread')?.textContent ?? '').includes('提问答案：狗'),
      6000
    )
    check(
      'Codex 提问卡可作答并回写',
      codexQuestionCard && Boolean(codexQuestionOpt) && codexQuestionDone,
      one('.w1-thread')?.textContent?.slice(-140) ?? 'missing'
    )

    const codexMcpInput = one('#composer-input')
    await waitFor(() => !one('.w1-typing, .w1-streamwaiting, .w1-atext-streaming'), 6000)
    setValue(codexMcpInput, 'MCP 写入')
    await sleep(80)
    codexMcpInput.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
    )
    const mcpApproval = await waitFor(
      () =>
        (one('.w1-toolperm')?.textContent ?? '').includes(
          'MCP · workstationforone/tasks_create'
        ),
      5000
    )
    check(
      'Codex MCP 工具进入审批卡',
      mcpApproval,
      one('.w1-toolperm')?.textContent?.slice(0, 180) ?? 'missing'
    )
    byText('.w1-toolperm .w1-pb', '此工作区允许')?.click()
    const mcpAllowed = await waitFor(
      () =>
        !one('.w1-toolperm') &&
        (one('.w1-thread')?.textContent ?? '').includes('已允许 MCP 调用。'),
      6000
    )
    check(
      'Codex MCP 允许后继续',
      mcpAllowed,
      all('.w1-amsg').at(-1)?.textContent?.slice(-120) ?? 'missing'
    )

    const codexMcpRepeat = one('#composer-input')
    const codexMcpBefore = all('.w1-amsg').length
    await waitFor(() => !one('.w1-typing, .w1-streamwaiting, .w1-atext-streaming'), 6000)
    setValue(codexMcpRepeat, 'MCP 写入')
    await sleep(80)
    codexMcpRepeat.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
    )
    const codexMcpRepeatDone = await waitFor(
      () =>
        all('.w1-amsg').length > codexMcpBefore &&
        (all('.w1-amsg').at(-1)?.textContent ?? '').includes('已允许 MCP 调用。') &&
        !one('.w1-toolperm'),
      5000
    )
    check(
      'Codex MCP 工作区规则命中后无卡',
      codexMcpRepeatDone,
      all('.w1-amsg').at(-1)?.textContent?.slice(-120) ?? 'missing'
    )
`
