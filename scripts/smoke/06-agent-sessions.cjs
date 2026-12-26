// 冒烟渲染层脚本片段（2507–3115 行）。整体按顺序拼接后一次注入，改动时不要在这里引入反引号或 ${}。
module.exports = `    // 搜索框随会话栏挂载，切会话时可能还没渲染，固定 sleep 会偶发 target missing
    await waitFor(() => Boolean(one('.w1-railsearch input')), 2000)
    const sessionSearch = one('.w1-railsearch input')
    setValue(sessionSearch, 'Codex 只读回复')
    const contentHit = await waitFor(
      () =>
        Boolean(one('.w1-sess.search')) &&
        (one('.w1-sess.search .w1-sm')?.textContent ?? '').includes('Codex 只读回复'),
      4000
    )
    check(
      '会话搜索命中正文',
      contentHit && (one('.w1-sess.search .w1-srhit')?.textContent ?? '') === '正文',
      one('.w1-sess.search')?.textContent?.slice(0, 100) ?? 'missing'
    )
    one('.w1-sess.search')?.click()
    const jumped = await waitFor(() => Boolean(one('.w1-msg-jump')), 3000)
    check(
      '搜索跳转到命中消息',
      jumped && (one('.w1-msg-jump')?.textContent ?? '').includes('Codex 只读回复'),
      one('.w1-msg-jump')?.textContent?.slice(0, 80) ?? 'missing'
    )
    setValue(sessionSearch, '测一下多会话回复')
    const titleHit = await waitFor(
      () => (one('.w1-sess.search .w1-st')?.textContent ?? '').includes('测一下多会话回复'),
      4000
    )
    check(
      '会话搜索命中标题',
      titleHit,
      one('.w1-sess.search')?.textContent?.slice(0, 80) ?? 'missing'
    )
    sessionSearch.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })
    )
    const searchCleared = await waitFor(
      () => !one('.w1-railsearch input')?.value && !one('.w1-sess.search'),
      3000
    )
    check(
      'Esc 清空会话搜索',
      searchCleared && all('.w1-sess').length >= 2,
      String(all('.w1-sess').length)
    )

    const renameTarget = [...document.querySelectorAll('.w1-sessrow')].find((row) =>
      row.textContent?.includes('测一下多会话回复')
    )
    renameTarget?.querySelector('.w1-sessrenameicon')?.click()
    await waitFor(() => Boolean(one('.w1-sessrename')), 2000)
    const sessionRenameInput = one('.w1-sessrename')
    setValue(sessionRenameInput, '重命名验证')
    sessionRenameInput.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
    )
    const renamed = await waitFor(async () => {
      const bundle = await window.ws.agent.threads()
      return bundle.sessions.some((session) => session.title === '重命名验证')
    }, 3000)
    check(
      '会话重命名写入数据库',
      renamed && Boolean(byText('.w1-sess', '重命名验证')),
      one('.w1-sess')?.textContent?.slice(0, 80) ?? 'missing'
    )

    const revertTarget = [...document.querySelectorAll('.w1-sessrow')].find((row) =>
      row.textContent?.includes('重命名验证')
    )
    revertTarget?.querySelector('.w1-sessrenameicon')?.click()
    await waitFor(() => Boolean(one('.w1-sessrename')), 2000)
    const sessionRevertInput = one('.w1-sessrename')
    setValue(sessionRevertInput, '测一下多会话回复')
    sessionRevertInput.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
    )
    const reverted = await waitFor(
      () => Boolean(byText('.w1-sess', '测一下多会话回复')),
      3000
    )
    check(
      '会话重命名可改回原标题',
      reverted,
      one('.w1-sess')?.textContent?.slice(0, 80) ?? 'missing'
    )

    const exportButton = byText('.w1-aworkspacefiles', '导出')
    exportButton?.click()
    const exported = await waitFor(
      () => Boolean(byText('.w1-aworkspacefiles', '已导出')),
      3000
    )
    check(
      '会话可导出 Markdown',
      exported,
      one('.w1-term')?.textContent?.slice(-40) ?? 'missing'
    )

    const pinRow = [...document.querySelectorAll('.w1-sessrow')].find((row) =>
      row.textContent?.includes('测一下多会话回复')
    )
    pinRow?.querySelector('.w1-sesspinicon')?.click()
    const pinned = await waitFor(async () => {
      const bundle = await window.ws.agent.threads()
      return bundle.sessions.some(
        (session) => session.title === '测一下多会话回复' && session.pinned === true
      )
    }, 3000)
    const pinnedRow = [...document.querySelectorAll('.w1-sessrow')].find((row) =>
      row.textContent?.includes('测一下多会话回复')
    )
    check(
      '会话置顶写入数据库并显示标记',
      pinned &&
        pinnedRow?.classList.contains('pinned') === true &&
        (pinnedRow?.querySelector('.w1-spinmark')?.textContent ?? '') === '置顶' &&
        pinnedRow?.querySelector('.w1-sesspinicon')?.getAttribute('aria-pressed') === 'true',
      pinnedRow?.textContent?.slice(0, 80) ?? 'missing'
    )

    pinnedRow?.querySelector('.w1-sesspinicon')?.click()
    const unpinned = await waitFor(async () => {
      const bundle = await window.ws.agent.threads()
      return bundle.sessions.some(
        (session) => session.title === '测一下多会话回复' && !session.pinned
      )
    }, 3000)
    check('会话可取消置顶', unpinned && !document.querySelector('.w1-spinmark'), String(unpinned))

    const beforeDelete = await window.ws.agent.threads()
    const beforeIds = new Set(beforeDelete.sessions.map((session) => session.id))
    document.querySelector('[aria-label="新建 Claude 会话"]')?.click()
    const createdNew = await waitFor(async () => {
      const bundle = await window.ws.agent.threads()
      return bundle.sessions.some((session) => !beforeIds.has(session.id))
    }, 3000)
    const createdBundle = await window.ws.agent.threads()
    const doomed = createdBundle.sessions.find((session) => !beforeIds.has(session.id))
    one('.w1-adelete')?.click()
    const armed = await waitFor(
      () => (one('.w1-adelete')?.textContent ?? '') === '确认删除',
      2000
    )
    one('.w1-adelete')?.click()
    const deleted = await waitFor(async () => {
      const bundle = await window.ws.agent.threads()
      return (
        !bundle.sessions.some((session) => session.id === doomed?.id) &&
        all('.w1-sess').length === beforeIds.size
      )
    }, 3000)
    check(
      '会话删除二次确认并写库',
      createdNew && armed && deleted && Boolean(one('.w1-sess.on')),
      createdNew + ' / ' + armed + ' / ' + deleted + ' / ' + (doomed?.id ?? 'missing')
    )

    document.querySelector('[aria-label="新建 Claude 会话"]')?.click()
    await waitFor(() => Boolean(one('.w1-aworkspacegate .w1-pb')), 3000)
    one('.w1-aworkspacegate .w1-pb')?.click()
    await waitFor(
      () => !one('.w1-aworkspacegate') && one('#composer-input')?.disabled === false,
      3000
    )
    await sendAgentPrompt('并发慢会话一号')
    await waitFor(
      () =>
        Boolean(one('.w1-typing, .w1-streamwaiting, .w1-atext-streaming')) &&
        one('.w1-adelete')?.disabled === true,
      2500
    )
    check('慢会话开始运行', !!one('.w1-typing, .w1-streamwaiting, .w1-atext-streaming'))
    check(
      '运行中的会话禁用删除',
      one('.w1-adelete')?.disabled === true,
      String(one('.w1-adelete')?.disabled)
    )

    document.querySelector('[aria-label="新建 Claude 会话"]')?.click()
    await waitFor(() => Boolean(one('.w1-aworkspacegate .w1-pb')), 3000)
    one('.w1-aworkspacegate .w1-pb')?.click()
    await waitFor(
      () => !one('.w1-aworkspacegate') && one('#composer-input')?.disabled === false,
      3000
    )
    await sendAgentPrompt('第二个并发会话')
    const fastDone = await waitFor(
      () =>
        (one('.w1-thread')?.textContent ?? '').includes('读完了') &&
        !one('.w1-typing, .w1-streamwaiting, .w1-atext-streaming'),
      3000
    )
    check(
      '另一个会话在前一个运行中正常完成',
      fastDone,
      one('.w1-thread')?.textContent?.slice(-80) ?? 'missing'
    )

    const slowIslandVisible = await waitFor(
      () => isVisible(one('.w1-statusisland[data-kind="agent"]')),
      1500
    )
    one('.w1-statusisland[data-kind="agent"]')?.click()
    const slowIslandRouted = await waitFor(
      () => (one('.w1-sess.on')?.textContent ?? '').includes('并发慢会话一号'),
      1500
    )
    check(
      '运行状态岛可见并点击回到慢会话',
      slowIslandVisible && slowIslandRouted,
      one('.w1-sess.on')?.textContent ?? 'missing'
    )

    byText('.w1-sess', '并发慢会话一号')?.click()
    await waitFor(() => !!one('.w1-typing, .w1-streamwaiting, .w1-atext-streaming'), 1500)
    check('切回慢会话仍在等待', !!one('.w1-typing, .w1-streamwaiting, .w1-atext-streaming'), one('.w1-term')?.textContent ?? '')
    const slowDone = await waitFor(
      () =>
        (one('.w1-thread')?.textContent ?? '').includes('慢会话结束') &&
        !one('.w1-typing, .w1-streamwaiting, .w1-atext-streaming'),
      5000
    )
    check(
      '慢会话稍后独立完成',
      slowDone,
      one('.w1-thread')?.textContent?.slice(-80) ?? 'missing'
    )

    document.querySelector('[aria-label="新建 Claude 会话"]')?.click()
    await waitFor(() => Boolean(one('.w1-aworkspacegate .w1-pb')), 3000)
    one('.w1-aworkspacegate .w1-pb')?.click()
    await waitFor(
      () => !one('.w1-aworkspacegate') && one('#composer-input')?.disabled === false,
      3000
    )
    const composerActionNode = one('.w1-icright .w1-send')
    check(
      'Composer 发送文案完整可见',
      Boolean(composerActionNode) &&
        (composerActionNode?.textContent ?? '').includes('发送') &&
        (composerActionNode?.scrollWidth ?? 0) <= (composerActionNode?.clientWidth ?? 0) + 1,
      composerActionNode
        ? composerActionNode.clientWidth + '/' + composerActionNode.scrollWidth
        : 'missing'
    )
    await sendAgentPrompt('并发慢会话二号')
    const stopReady = await waitFor(
      () => Boolean(one('.w1-stop')) && one('.w1-stop')?.disabled === false && !!one('.w1-typing, .w1-streamwaiting, .w1-atext-streaming'),
      3000
    )
    check('运行中可停止当前回复', stopReady, one('.w1-stop')?.disabled === false ? 'ready' : 'missing')
    check(
      'Composer 发送停止按钮保持同一节点',
      Boolean(composerActionNode) && one('.w1-icright .w1-stop') === composerActionNode,
      composerActionNode?.getAttribute('data-morph-root') ?? 'missing'
    )
    one('.w1-stop')?.click()
    const stopDone = await waitFor(() => !one('.w1-typing, .w1-streamwaiting, .w1-atext-streaming') && !one('.w1-stop'), 4000)
    const stopThread = one('.w1-thread')?.textContent ?? ''
    check(
      '停止后回到空闲且不写入后续文本',
      stopDone && !stopThread.includes('慢会话结束'),
      stopThread.slice(-80)
    )

    document.querySelector('[aria-label="新建 Claude 会话"]')?.click()
    await waitFor(() => Boolean(one('.w1-aworkspacegate .w1-pb')), 3000)
    one('.w1-aworkspacegate .w1-pb')?.click()
    await waitFor(
      () => !one('.w1-aworkspacegate') && one('#composer-input')?.disabled === false,
      3000
    )
    await sendAgentPrompt('并发审批甲')
    const approvalAVisible = await waitFor(() => !!one('.w1-toolperm'), 2500)
    check(
      '会话甲出现审批卡',
      approvalAVisible && (one('.w1-toolperm')?.textContent ?? '').includes('tmp/concurrent.txt'),
      one('.w1-toolperm')?.textContent?.slice(0, 80) ?? 'missing'
    )

    const approvalIslandVisible = await waitFor(
      () => isVisible(one('.w1-statusisland[data-kind="approval"]')),
      1500
    )
    one('.w1-statusisland[data-kind="approval"]')?.click()
    const approvalIslandRouted = await waitFor(
      () =>
        (one('.w1-sess.on')?.textContent ?? '').includes('并发审批甲') &&
        (one('.w1-toolperm')?.textContent ?? '').includes('tmp/concurrent.txt'),
      1500
    )
    check(
      '审批状态岛可见并点击回到待审批会话工具卡',
      approvalIslandVisible && approvalIslandRouted,
      (one('.w1-sess.on')?.textContent ?? 'missing') +
        ' · ' +
        (one('.w1-toolperm')?.textContent?.slice(0, 60) ?? 'missing')
    )

    document.querySelector('[aria-label="新建 Claude 会话"]')?.click()
    await waitFor(() => Boolean(one('.w1-aworkspacegate .w1-pb')), 3000)
    one('.w1-aworkspacegate .w1-pb')?.click()
    await waitFor(
      () => !one('.w1-aworkspacegate') && one('#composer-input')?.disabled === false,
      3000
    )
    await sendAgentPrompt('并发审批乙')
    const approvalBVisible = await waitFor(
      () =>
        !!one('.w1-toolperm') &&
        (one('.w1-thread')?.textContent ?? '').includes('等待并发审批'),
      2500
    )
    check(
      '会话乙出现自己的审批卡',
      approvalBVisible,
      one('.w1-toolperm')?.textContent?.slice(0, 80) ?? 'missing'
    )
    check(
      '后台审批入口提示另一会话',
      (one('.w1-queue')?.textContent ?? '').includes('1 项待审批'),
      one('.w1-queue')?.textContent ?? 'missing'
    )

    byText('.w1-sess', '并发审批甲')?.click()
    await waitFor(
      () =>
        (one('.w1-sess.on')?.textContent ?? '').includes('并发审批甲') &&
        (one('.w1-toolperm')?.textContent ?? '').includes('tmp/concurrent.txt'),
      2500
    )
    check(
      '切到会话甲仍看到自己的审批卡',
      (one('.w1-toolperm')?.textContent ?? '').includes('tmp/concurrent.txt'),
      one('.w1-toolperm')?.textContent?.slice(0, 80) ?? 'missing'
    )
    byText('.w1-toolperm .w1-pb.pri', '允许一次')?.click()
    const approvalADone = await waitFor(
      () =>
        !one('.w1-toolperm') &&
        (one('.w1-thread')?.textContent ?? '').includes('并发审批已允许'),
      2500
    )
    check(
      '允许会话甲后它单独完成',
      approvalADone && (one('.w1-queue')?.textContent ?? '').includes('1 项待审批'),
      one('.w1-thread')?.textContent?.slice(-80) ?? 'missing'
    )

    byText('.w1-sess', '并发审批乙')?.click()
    await waitFor(
      () =>
        (one('.w1-sess.on')?.textContent ?? '').includes('并发审批乙') &&
        (one('.w1-toolperm')?.textContent ?? '').includes('tmp/concurrent.txt'),
      2500
    )
    check(
      '会话乙的审批卡没有被误关',
      (one('.w1-toolperm')?.textContent ?? '').includes('tmp/concurrent.txt'),
      one('.w1-toolperm')?.textContent?.slice(0, 80) ?? 'missing'
    )
    byText('.w1-toolperm .w1-pb', '拒绝')?.click()
    const approvalBDone = await waitFor(
      () =>
        !one('.w1-toolperm') &&
        (one('.w1-thread')?.textContent ?? '').includes('并发审批已拒绝'),
      2500
    )
    check(
      '会话乙拒绝后独立完成',
      approvalBDone && (one('.w1-status')?.textContent ?? '').includes('无待审批'),
      one('.w1-thread')?.textContent?.slice(-80) ?? 'missing'
    )

    // 统一待确认收件箱：跨会话聚合、收件箱内直接处理一张、点「查看完整卡片」跨视图跳回另一张
    const newInboxSession = async (title) => {
      document.querySelector('[aria-label="新建 Claude 会话"]')?.click()
      await waitFor(() => Boolean(one('.w1-aworkspacegate .w1-pb')), 3000)
      one('.w1-aworkspacegate .w1-pb')?.click()
      await waitFor(
        () => !one('.w1-aworkspacegate') && one('#composer-input')?.disabled === false,
        3000
      )
      await sendAgentPrompt(title)
      await waitFor(() => Boolean(one('.w1-toolperm')), 3000)
      await waitFor(async () => (await window.ws.agent.sessions()).sessions.some((s) => s.status === 'wait'), 2000)
      const list = await window.ws.agent.sessions()
      const target = list.sessions.find((s) => s.title.includes(title) && s.status === 'wait')
      return target?.id ?? ''
    }
    await newInboxSession('并发审批收件箱甲')
    await newInboxSession('并发审批收件箱乙')
    // 切到今日视图测试跨视图入口与跳转
    byText('.w1-navitem', '今日')?.click()
    await waitFor(() => Boolean(one('.w1-tasks')), 3000)
    await waitFor(() => (one('.w1-st-pending')?.textContent ?? '').includes('2'), 3000)
    one('.w1-st-pending')?.click()
    const inboxOpened = await waitFor(() => Boolean(one('.w1-inboxsheet')), 3000)
    await waitFor(() => all('.w1-inboxrow').length === 2, 3000)
    const inboxRowCountSnapshot = all('.w1-inboxrow').length
    const inboxTwoRows = inboxRowCountSnapshot === 2
    const inboxRowA = all('.w1-inboxrow').find((row) =>
      (row.querySelector('.w1-inboxsession')?.textContent ?? '').includes('收件箱甲')
    )
    const inboxSessionA = inboxRowA?.getAttribute('data-session-id') ?? ''
    ;[...(inboxRowA?.querySelectorAll('button') ?? [])].find((b) => b.textContent?.trim() === '拒绝')?.click()
    const inboxDeniedOne = await waitFor(() => all('.w1-inboxrow').length === 1, 4000)
    const inboxSessionB = all('.w1-inboxrow')[0]?.getAttribute('data-session-id') ?? ''
    const inboxRemainingIsB = Boolean(inboxSessionB) && inboxSessionB !== inboxSessionA
    all('.w1-inboxrow .w1-inboxjump')[0]?.click()
    const inboxJumpedToB = await waitFor(
      () =>
        !one('.w1-inboxsheet') &&
        (one('.w1-sess.on')?.textContent ?? '').includes('并发审批收件箱乙') &&
        Boolean(one('.w1-toolperm')),
      5000
    )
    check(
      '状态栏待审批按钮打开收件箱并聚合多会话审批',
      inboxOpened && inboxTwoRows && Boolean(inboxSessionA) && Boolean(inboxSessionB),
      'opened=' + String(inboxOpened) + ' ids=' + String(Boolean(inboxSessionA) && Boolean(inboxSessionB)) + ' rows=' + String(inboxRowCountSnapshot)
    )
    check(
      '收件箱内直接拒绝后列表自动减少',
      inboxDeniedOne && inboxRemainingIsB,
      'remaining=' + all('.w1-inboxrow').length
    )
    check(
      '收件箱查看完整卡片跨视图跳到对应会话',
      inboxJumpedToB,
      (one('.w1-sess.on')?.textContent ?? 'none') + ' card=' + String(Boolean(one('.w1-toolperm')))
    )
    byText('.w1-toolperm .w1-pb', '拒绝')?.click()
    await waitFor(() => !one('.w1-toolperm'), 3000)

    const fleetButton = one('.w1-st-fleet')
    check(
      '状态栏有舰队入口',
      (fleetButton?.textContent ?? '').includes('舰队'),
      fleetButton?.textContent ?? 'missing'
    )
    fleetButton?.click()
    await waitFor(() => !!one('.w1-fleetsheet'), 2000)
    const fleetRows = all('.w1-fleetrow')
    check(
      '舰队控制台列出全部会话',
      fleetRows.length >= 6 &&
        (one('.w1-fleetsheet')?.textContent ?? '').includes('Claude Code') &&
        (one('.w1-fleetsheet')?.textContent ?? '').includes('Codex'),
      String(fleetRows.length) + ' 行 · ' + (one('.w1-fleetheadmeta')?.textContent ?? '')
    )
    check(
      '舰队汇总显示运行与审批',
      (one('.w1-fleetheadmeta')?.textContent ?? '').includes('会话') &&
        (one('.w1-fleetheadmeta')?.textContent ?? '').includes('待审批'),
      one('.w1-fleetheadmeta')?.textContent ?? 'missing'
    )

    byText('.w1-fleetheadmeta .w1-capmini', '存预设')?.click()
    const presetReady = await waitFor(() => !!one('.w1-fleetpreset'), 3000)
    check(
      '会话预设可保存',
      presetReady && (one('.w1-fleetpresets')?.textContent ?? '').includes('预设'),
      one('.w1-fleetpresets')?.textContent?.slice(0, 80) ?? 'missing'
    )
    one('.w1-fleetpresetdel')?.click()
    const presetRemoved = await waitFor(() => !one('.w1-fleetpreset'), 3000)
    check('会话预设可删除', presetRemoved)

    byText('.w1-fleetheadmeta .w1-capmini', '用量')?.click()
    const usageReady = await waitFor(() => !!one('.w1-fleetusage'), 3000)
    const usageRuns = await window.ws.agent.usage(7)
    check(
      '舰队用量统计可用',
      usageReady &&
        usageRuns.length > 0 &&
        (one('.w1-fleetusagesum')?.textContent ?? '').includes(String(usageRuns.length)),
      String(usageRuns.length) + ' 轮 · ' + (one('.w1-fleetusagesum')?.textContent ?? 'missing')
    )
    const fleetBarFill = one('.w1-fleetbar i')
    const barAnim = fleetBarFill ? getComputedStyle(fleetBarFill).animationName : ''
    check('舰队用量柱生长动效', barAnim === 'w1-bar-grow', barAnim)
    byText('.w1-fleetfilters button', '运行中')?.click()
    await waitFor(
      () =>
        byText('.w1-fleetfilters [role="tab"]', '运行中')?.getAttribute('aria-selected') ===
          'true' &&
        Boolean(one('.w1-fleetempty')) &&
        all('.w1-fleetrow').length === 0,
      2500
    )
    const fleetRunTab = byText('.w1-fleetfilters [role="tab"]', '运行中')
    check(
      '舰队筛选计数与选中态同步',
      fleetRunTab?.getAttribute('aria-selected') === 'true' && Boolean(fleetRunTab?.querySelector('b')),
      fleetRunTab?.textContent ?? 'missing'
    )
    check(
      '舰队筛选可切到运行中',
      !!one('.w1-fleetempty') && all('.w1-fleetrow').length === 0,
      one('.w1-fleetempty')?.textContent?.slice(0, 40) ?? 'missing'
    )
    const fleetEmptyAnim = one('.w1-fleetempty')
      ? getComputedStyle(one('.w1-fleetempty')).animationName
      : ''
    check('舰队空态入场动效', fleetEmptyAnim === 'w1-empty-in', fleetEmptyAnim)
    byText('.w1-fleetfilters button', '全部')?.click()
    await waitFor(() => all('.w1-fleetrow').length > 0, 2500)

    const archiveTarget = all('.w1-fleetrow').find((row) =>
      row.textContent?.includes('测一下多会话回复')
    )
    const archiveId = archiveTarget?.getAttribute('data-session-id')
    archiveTarget?.querySelector('.w1-fleetarchive')?.click()
    const archived = await waitFor(async () => {
      const bundle = await window.ws.agent.threads()
      return bundle.sessions.some(
        (session) => session.id === archiveId && session.archived === true
      )
    }, 3000)
    const hiddenFromRail = await waitFor(
      () =>
        !all('.w1-sess').some((el) => el.textContent?.includes('测一下多会话回复')) &&
        !all('.w1-fleetrow').some((row) => row.getAttribute('data-session-id') === archiveId),
      3000
    )
    check('会话可归档并从会话栏隐藏', archived && hiddenFromRail, archiveId ?? 'missing')

    byText('.w1-fleetfilters button', '已归档')?.click()
    await waitFor(
      () =>
        Boolean(archiveId) &&
        all('.w1-fleetrow').some((row) => row.getAttribute('data-session-id') === archiveId),
      2500
    )
    const archivedRow = all('.w1-fleetrow').find(
      (row) => row.getAttribute('data-session-id') === archiveId
    )
    archivedRow?.querySelector('.w1-fleetopen')?.click()
    const restored = await waitFor(async () => {
      const bundle = await window.ws.agent.threads()
      return bundle.sessions.some((session) => session.id === archiveId && !session.archived)
    }, 3000)
    byText('.w1-fleetfilters button', '全部')?.click()
    await waitFor(
      () =>
        all('.w1-sess').some((el) => el.textContent?.includes('测一下多会话回复')) &&
        all('.w1-fleetrow').some((row) => row.getAttribute('data-session-id') === archiveId),
      2500
    )
    check(
      '已归档会话可取消归档',
      restored &&
        all('.w1-sess').some((el) => el.textContent?.includes('测一下多会话回复')) &&
        all('.w1-fleetrow').some((row) => row.getAttribute('data-session-id') === archiveId),
      String(restored)
    )

    byText('.w1-fleetheadmeta .w1-capmini', '用量')?.click()
    await waitFor(() => Boolean(one('.w1-fleetusage')), 2000)
    byText('.w1-fleetheadmeta .w1-capmini', '导入本机')?.click()
    const importListed = await waitFor(() => all('.w1-fleetimportrow').length === 2, 3000)
    check(
      '舰队可只读扫描本机会话',
      importListed &&
        (one('.w1-fleetimport')?.textContent ?? '').includes('只读扫描') &&
        (one('.w1-fleetimport')?.textContent ?? '').includes('Claude 冒烟会话') &&
        (one('.w1-fleetimport')?.textContent ?? '').includes('导入 Codex 冒烟会话'),
      one('.w1-fleetimport')?.textContent?.slice(0, 120) ?? 'missing'
    )
    const rowsBeforeImport = all('.w1-fleetrow').length
    const claudeImport = all('.w1-fleetimportrow').find((el) =>
      el.textContent.includes('Claude 冒烟会话')
    )
    claudeImport?.querySelector('.w1-fleetimportbtn')?.click()
    const importedRow = await waitFor(
      () =>
        claudeImport?.classList.contains('on') &&
        (claudeImport?.textContent ?? '').includes('补历史'),
      3000
    )
    const importedThreads = await window.ws.agent.threads()
    const persistedImport = importedThreads.sessions.find(
      (session) => session.resumeId === 'smoke-claude-import'
    )
    check(
      '导入的本机会话进入舰队并落库',
      importedRow &&
        all('.w1-fleetrow').length === rowsBeforeImport + 1 &&
        !!persistedImport &&
        persistedImport.workspace === window.__WS_AGENT_WORKSPACE__ &&
        persistedImport.agent === 'claude',
      String(all('.w1-fleetrow').length) +
        ' 行 · ' +
        (persistedImport ? persistedImport.id : 'missing')
    )
    byText('.w1-fleetrow', 'Claude 冒烟会话')?.querySelector('.w1-fleetopen')?.click()
    const fleetClosed = await waitFor(() => !one('.w1-fleetsheet'), 2000)
    check(
      '舰队可打开并切回会话',
      fleetClosed && activeNav() === 'Agent' && !!one('.w1-dock'),
      activeNav()
    )
    const importHistoryReady = await waitFor(
      () =>
        !!one('.w1-importnote') &&
        (one('.w1-thread')?.textContent ?? '').includes('导入 Claude 冒烟会话') &&
        (one('.w1-thread')?.textContent ?? '').includes('Read') &&
        (one('.w1-thread')?.textContent ?? '').includes('smoke-note.txt'),
      2500
    )
    check(
      '导入会话显示只读历史与工具卡',
      importHistoryReady,
      one('.w1-thread')?.textContent?.slice(0, 160) ?? 'missing'
    )

    const forkButton = all('.w1-amsg .w1-fork').at(-1)
    const forkHint = forkButton?.getAttribute('title') ?? ''
    check('最新回复提供真分叉提示', forkHint.includes('真分叉'), forkHint)
    forkButton?.click()
    const forked = await waitFor(async () => {
      const bundle = await window.ws.agent.threads()
      return bundle.sessions.some(
        (session) =>
          session.title.includes('分叉') &&
          session.resumeId === persistedImport?.resumeId &&
          session.pendingFork === true &&
          bundle.messages.some((message) => message.sessionId === session.id)
      )
    }, 3000)
    check(
      '会话可从最新回复真分叉',
      forked && (one('.w1-sess.on .w1-st')?.textContent ?? '').includes('分叉'),
      one('.w1-sess.on .w1-st')?.textContent ?? 'missing'
    )

    await navTo('今日')
    check('返回今日后仍有任务', all('.w1-task').length > 0, String(all('.w1-task').length))

    const cardRow = all('.w1-task').find(
      (el) => el.dataset.taskId && !el.classList.contains('done')
    )
    const cardId = cardRow?.dataset.taskId ?? ''
    const timeline = one('.w1-tl')
    if (cardRow && timeline && cardId) {
      const dt = new DataTransfer()
      cardRow.dispatchEvent(
        new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt })
      )
      const rect = timeline.getBoundingClientRect()
      const dropX = rect.left + rect.width * 0.5
      timeline.dispatchEvent(
        new DragEvent('dragover', {
          bubbles: true,
          cancelable: true,
          dataTransfer: dt,
          clientX: dropX,
          clientY: rect.top + 10
        })
      )
      await waitFor(() => timeline.classList.contains('drop'), 2000)
      check('时间轴拖拽高亮', timeline.classList.contains('drop'))
      timeline.dispatchEvent(
        new DragEvent('drop', {
          bubbles: true,
          cancelable: true,
          dataTransfer: dt,
          clientX: dropX,
          clientY: rect.top + 10
        })
      )
      const timeCell = () =>
        document.querySelector('.w1-task[data-task-id="' + cardId + '"] .w1-time')
      await waitFor(() => timeCell()?.textContent?.trim() === '15:30', 2500)
      const draggedTime = timeCell()?.textContent?.trim()
      check('拖到时间轴写入 15:30', draggedTime === '15:30', String(draggedTime))
    }
    const undone = one('.w1-task:not(.done)')
    const undoneTitle = undone?.querySelector('.w1-ttext')?.textContent ?? ''
    const doneBefore = all('.w1-task.done').length
    undone?.click()`
