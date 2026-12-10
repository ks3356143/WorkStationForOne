// 冒烟渲染层脚本片段（5728–6135 行）。整体按顺序拼接后一次注入，改动时不要在这里引入反引号或 ${}。
module.exports = `    // ---------- 学习域 ----------
    await navTo('学习')
    check('导航切换到学习', activeNav() === '学习' && !!one('.w1-learn'), activeNav())
    check(
      '学习与其他视图互斥',
      !one('.w1-main') && !one('.w1-todos') && !one('.w1-agent') && !one('.w1-notesview'),
      activeNav()
    )
    check('学习左栏列出科目', all('.w1-learnrail .w1-todorow').length >= 3, String(all('.w1-learnrail .w1-todorow').length))
    check(
      '学习科目按卡片数降序（全部/英语二/管综…/…/已停用）',
      (() => {
        const labels = all('.w1-learnrail .w1-todolabel').map((node) => node.textContent)
        if (labels[0] !== '全部' || labels.at(-1) !== '已停用') return false
        // 中间是科目：数量必须单调不增（前面刚把一条笔记转成了卡，可能多出一个科目）
        const counts = all('.w1-learnrail .w1-todocount')
          .slice(1, -1)
          .map((node) => Number(node.textContent))
        return counts.every((value, index) => index === 0 || counts[index - 1] >= value)
      })(),
      all('.w1-learnrail .w1-todolabel').map((node) => node.textContent).join('/')
    )
    check(
      '学习默认列出全部卡片',
      all('.w1-litem').length >= 20,
      String(all('.w1-litem').length)
    )
    check(
      '学习顶部显示到期数与时长',
      one('.w1-learnmain .w1-todosub')?.textContent?.includes('分钟') ?? false,
      one('.w1-learnmain .w1-todosub')?.textContent ?? ''
    )
    check(
      '学习页有每日新卡上限',
      one('.w1-lnewlimit select')?.value === '20',
      one('.w1-lnewlimit select')?.value ?? 'missing'
    )

    byText('.w1-lfilebtn', '统计')?.click()
    await waitFor(() => Boolean(one('.w1-lstats')) && all('.w1-lstatday').length === 7, 2500)
    check(
      '学习统计弹层显示 7 天预测',
      !!one('.w1-lstats') && all('.w1-lstatday').length === 7,
      String(all('.w1-lstatday').length)
    )
    check(
      '学习统计显示保持率与掌握分布',
      (one('.w1-lstatgrid')?.textContent ?? '').includes('记忆保持率') &&
        all('.w1-lstatlegend span').length === 3,
      one('.w1-lstatgrid')?.textContent ?? ''
    )
    check(
      '学习统计无限额时显示今天到期',
      (one('.w1-lstatgrid')?.textContent ?? '').includes('今天到期'),
      one('.w1-lstatgrid')?.textContent ?? ''
    )
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
    await waitFor(() => !one('.w1-lstats'), 2000)
    check('Esc 关闭学习统计', !one('.w1-lstats'))

    const learnSearch = one('.w1-learnmain .w1-todosearch input')
    setValue(learnSearch, 'analyze')
    // 先让出一次事件循环：auto-animate 才会把被过滤掉的行插回 DOM 做 220ms 退场，否则等待会在它处理前就命中。
    await sleep(0)
    const searchHit = await waitFor(
      () =>
        all('.w1-litem').length === 1 &&
        all('.w1-litem').every((el) => el.style.position !== 'absolute') &&
        one('.w1-ltitle')?.textContent === 'analyze',
      2500
    )
    check(
      '卡片搜索命中正面',
      searchHit && all('.w1-litem').length === 1 && one('.w1-ltitle')?.textContent === 'analyze',
      String(all('.w1-litem').length)
    )
    learnSearch.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
    const learnSearchCleared = await waitFor(
      () => learnSearch.value === '' && all('.w1-litem').length >= 20,
      2500
    )
    check(
      '卡片搜索 Esc 清空',
      learnSearchCleared && learnSearch.value === '' && all('.w1-litem').length >= 20,
      learnSearch.value
    )

    // CSV 导入：用 File + DataTransfer 驱动隐藏 input，覆盖预览与提交
    const importInput = one('#learn-import-file')
    check(
      '学习视图有 CSV 导入导出入口',
      Boolean(importInput) && !!byText('.w1-lfilebtn', '导入') && !!byText('.w1-lfilebtn', '导出')
    )
    const csv = '科目,正面,背面,来源,类型,挖空原文\\n管综逻辑,冒烟导入卡,导入测试,,基础,\\n'
    const file = new File([csv], 'smoke.csv', { type: 'text/csv' })
    const transfer = new DataTransfer()
    transfer.items.add(file)
    importInput.files = transfer.files
    importInput.dispatchEvent(new Event('change', { bubbles: true }))
    await waitFor(
      () =>
        Boolean(one('.w1-limport')) &&
        (one('.w1-limportstats')?.textContent ?? '').includes('1'),
      2500
    )
    check(
      'CSV 导入弹出预览',
      !!one('.w1-limport') && (one('.w1-limportstats')?.textContent ?? '').includes('1'),
      one('.w1-limportstats')?.textContent ?? ''
    )
    byText('.w1-limport .w1-pb.pri', '导入 1 张')?.click()
    await waitFor(
      () =>
        !one('.w1-limport') &&
        all('.w1-litem').some((el) => el.textContent?.includes('冒烟导入卡')),
      2500
    )
    check(
      'CSV 导入写入卡片',
      !one('.w1-limport') && all('.w1-litem').some((el) => el.textContent?.includes('冒烟导入卡')),
      one('.w1-lnotice')?.textContent ?? ''
    )

    byText('.w1-learnrail .w1-todorow', '管综数学')?.click()
    // 同上：切科目会删掉一批行，退场期间 DOM 仍是旧行数。
    await sleep(0)
    const subjectNarrowed = await waitFor(
      () =>
        all('.w1-litem').length === 3 &&
        all('.w1-litem').every((el) => el.style.position !== 'absolute'),
      2500
    )
    check(
      '按科目收窄卡片',
      subjectNarrowed && all('.w1-litem').length === 3,
      String(all('.w1-litem').length)
    )
    byText('.w1-learnrail .w1-todorow', '全部')?.click()
    await waitFor(() => all('.w1-litem').length >= 20, 2500)

    byText('.w1-learnrail button', '新建')?.click()
    await waitFor(() => Boolean(one('.w1-lnew')), 2000)
    check('新建卡片表单内联展开', !!one('.w1-lnew'))
    setValue(one('#learn-new-subject'), '管综逻辑')
    setValue(one('#learn-new-title'), '幂等键')
    setValue(one('#learn-new-notes'), '用于支付类接口去重')
    byText('.w1-lnew button', '保存卡片')?.click()
    await waitFor(
      () =>
        all('.w1-litem').some((el) => el.textContent?.includes('幂等键')) && !one('.w1-lnew'),
      2500
    )
    check(
      '新建卡片出现在列表',
      all('.w1-litem').some((el) => el.textContent?.includes('幂等键')) && !one('.w1-lnew'),
      String(all('.w1-litem').length)
    )

    // 挖空卡：切到挖空卡型，用 {{c1::}} 标记建一张
    byText('.w1-learnrail button', '新建')?.click()
    await waitFor(() => Boolean(one('#learn-new-title')), 2000)
    byText('.w1-lkindtabs button', '挖空')?.click()
    await waitFor(() => Boolean(one('#learn-new-cloze')), 2000)
    const clozeField = one('#learn-new-cloze')
    check('挖空卡型切出原文输入框', Boolean(clozeField))
    setValue(one('#learn-new-subject'), '管综逻辑')
    setValue(clozeField, '冒烟：{{c1::TCP}} 是面向连接的')
    await waitFor(
      () => (one('.w1-lclozehint')?.textContent ?? '').includes('[1] 是面向连接的'),
      2000
    )
    check(
      '挖空正面预览隐藏答案',
      (one('.w1-lclozehint')?.textContent ?? '').includes('[1] 是面向连接的'),
      one('.w1-lclozehint')?.textContent ?? ''
    )
    byText('.w1-lnew button', '保存卡片')?.click()
    await waitFor(
      () => all('.w1-litem').some((el) => el.textContent?.includes('[1] 是面向连接的')),
      2500
    )
    const clozeRow = all('.w1-litem').find((el) => el.textContent?.includes('[1] 是面向连接的'))
    check(
      '挖空卡进入卡片库并带标记',
      Boolean(clozeRow) && clozeRow?.textContent?.includes('挖空'),
      clozeRow?.textContent?.slice(0, 40) ?? ''
    )

    byText('.w1-learnrail button', '新建')?.click()
    await waitFor(() => Boolean(one('#learn-new-title')), 2000)
    byText('.w1-lkindtabs button', '基础')?.click()
    setValue(one('#learn-new-subject'), '管综逻辑')
    setValue(one('#learn-new-title'), '限额补卡')
    byText('.w1-lnew button', '保存卡片')?.click()
    const limitFixture = await waitFor(
      () => Number(one('.w1-learnmain .w1-todosub b')?.textContent) === 11,
      2500
    )
    check('限额用例补一张新卡', limitFixture, one('.w1-learnmain .w1-todosub')?.textContent ?? '')
    const dueBeforeCap = Number(one('.w1-learnmain .w1-todosub b')?.textContent ?? -1)
    const limitSelect = one('.w1-lnewlimit select')
    if (limitSelect) setValue(limitSelect, '10')
    const cappedCount = await waitFor(
      () => Number(one('.w1-learnmain .w1-todosub b')?.textContent) === 10,
      2500
    )
    check(
      '每日新卡上限立即收窄队列',
      cappedCount && dueBeforeCap > 10,
      dueBeforeCap + ' -> ' + (one('.w1-learnmain .w1-todosub b')?.textContent ?? 'missing')
    )
    const deferredHint = one('.w1-lnewdefer')?.textContent ?? ''
    check(
      '超出上限的新卡提示留到明天',
      cappedCount && deferredHint.includes('留到明天'),
      deferredHint || 'missing'
    )
    const learningNavMeta =
      all('.w1-navitem')
        .find((el) => el.querySelector('.w1-navtext b')?.textContent?.trim() === '学习')
        ?.querySelector('small')?.textContent ?? ''
    check(
      '导航同步新卡上限后的到期数',
      learningNavMeta.includes('10 张到期'),
      learningNavMeta || 'missing'
    )
    byText('.w1-lfilebtn', '统计')?.click()
    const limitStats = await waitFor(() => Boolean(one('.w1-lstatlimit')), 2000)
    check(
      '学习统计显示限额后的今日队列',
      limitStats &&
        (one('.w1-lstatgrid')?.textContent ?? '').includes('今日队列') &&
        (one('.w1-lstatlimit')?.textContent ?? '').includes('留到明天'),
      one('.w1-lstatlimit')?.textContent ?? 'missing'
    )
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
    const limitStatsClosed = await waitFor(() => !one('.w1-lstats'), 1500)
    check('学习统计关闭后回到卡片库', limitStatsClosed, String(limitStatsClosed))
    const restoreLimit = one('.w1-lnewlimit select')
    if (restoreLimit) setValue(restoreLimit, '20')
    const restoredCount = await waitFor(
      () => Number(one('.w1-learnmain .w1-todosub b')?.textContent) === dueBeforeCap,
      2500
    )
    check('恢复新卡上限后队列恢复', restoredCount, String(restoredCount))
    const dueBefore = Number(one('.w1-learnmain .w1-todosub b')?.textContent ?? -1)
    const reviewBtn = one('.w1-lrevbtn')
    check('卡片库有开始复习入口', Boolean(reviewBtn))
    reviewBtn?.click()
    await waitFor(() => Boolean(one('.w1-lreview')) && Boolean(one('.w1-lcard')), 2500)
    check('进入复习态', !!one('.w1-lreview') && !!one('.w1-lcard'))
    check(
      '复习卡默认显示正面',
      one('.w1-lfront')?.textContent?.includes('正面') ?? false,
      one('.w1-lfront')?.textContent?.slice(0, 40) ?? ''
    )
    check(
      '复习进度显示当前张数',
      /\\d+\\s*\\/\\s*\\d+/.test(one('.w1-lrevcount')?.textContent ?? ''),
      one('.w1-lrevcount')?.textContent ?? ''
    )
    check(
      '未翻面时评分禁用',
      all('.w1-lrate').every((el) => el.disabled),
      String(all('.w1-lrate').filter((el) => el.disabled).length)
    )

    one('.w1-lcard')?.click()
    await waitFor(
      () => one('.w1-lcard')?.classList.contains('flipped') && !!one('.w1-lcardnotes'),
      2000
    )
    const flippedTransform = one('.w1-lcardinner')
      ? getComputedStyle(one('.w1-lcardinner')).transform
      : 'none'
    check(
      '点击翻面显示背面',
      one('.w1-lcard')?.classList.contains('flipped') &&
        !!one('.w1-lcardnotes') &&
        flippedTransform !== 'none',
      flippedTransform
    )
    check(
      '翻面后评分可用并显示间隔',
      all('.w1-lrate').every((el) => !el.disabled) &&
        all('.w1-lrate span').every((el) => /\\d+\\s*天|今天/.test(el.textContent ?? '')),
      all('.w1-lrate span').map((el) => el.textContent).join('/')
    )

    const queueSizeBefore = all('.w1-lrate').length
    const revPositionBefore = one('.w1-lrevcount b')?.textContent ?? ''
    byText('.w1-lrate', '良好')?.click()
    const ratedNext = await waitFor(
      () =>
        (one('.w1-lrevcount b')?.textContent ?? '') !== revPositionBefore &&
        !one('.w1-lcard')?.classList.contains('flipped'),
      2500
    )
    const advanced = one('.w1-lrevcount')?.textContent ?? ''
    check('评分后进入下一张', queueSizeBefore === 4 && ratedNext && advanced.length > 0, advanced)
    const limitTodayKey = (() => {
      const d = new Date()
      const pad = (n) => String(n).padStart(2, '0')
      return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
    })()
    const introducedLanded = await waitFor(
      async () => (await window.ws.learning.newIntroduced(limitTodayKey)) === 1,
      2500
    )
    const introducedToday = await window.ws.learning.newIntroduced(limitTodayKey)
    check(
      '今日首次复习计数落库',
      introducedLanded && introducedToday === 1,
      String(introducedToday)
    )

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
    await waitFor(
      () =>
        !one('.w1-lreview') &&
        Number(one('.w1-learnmain .w1-todosub b')?.textContent ?? -1) === dueBefore - 1,
      2500
    )
    check(
      'Esc 退出复习回到卡片库',
      !one('.w1-lreview') && !!one('.w1-learn') && activeNav() === '学习',
      activeNav()
    )

    let dueAfter = Number(one('.w1-learnmain .w1-todosub b')?.textContent ?? -1)
    check('评分后到期数减少', dueAfter === dueBefore - 1, dueBefore + ' -> ' + dueAfter)

    byText('.w1-lfilebtn', '统计')?.click()
    await waitFor(
      () =>
        Boolean(one('.w1-lstats')) &&
        all('.w1-lreviewday').length === 14 &&
        (one('.w1-lreviewchart')?.textContent ?? '').includes('1'),
      2500
    )
    check(
      '统计显示 14 天复习历史',
      all('.w1-lreviewday').length === 14 &&
        (one('.w1-lreviewchart')?.textContent ?? '').includes('1'),
      String(all('.w1-lreviewday').length)
    )
    check(
      '统计显示评分分布',
      all('.w1-lratestack i').length === 4 &&
        (one('.w1-lstats')?.textContent ?? '').includes('良好 1'),
      one('.w1-lstats')?.textContent?.slice(0, 80) ?? ''
    )
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
    await waitFor(() => !one('.w1-lstats'), 2000)

    const deleteCardRow = all('.w1-litem').find((el) => el.textContent?.includes('幂等键'))
    deleteCardRow?.querySelector('.w1-lbody')?.click()
    const deleteCardEntry = await waitFor(
      () =>
        [...(one('.w1-litem.open .w1-todoactions')?.querySelectorAll('button') ?? [])].some(
          (el) => el.textContent?.trim() === '删除卡片'
        ),
      2000
    )
    check('学习卡编辑区有删除入口', deleteCardEntry, deleteCardEntry ? 'ready' : 'missing')
    const deleteCardActions = one('.w1-litem.open .w1-todoactions')
    const deleteCardButton = deleteCardActions
      ? [...deleteCardActions.querySelectorAll('button')].find(
          (el) => el.textContent?.trim() === '删除卡片'
        )
      : undefined
    deleteCardButton?.click()
    const deleteArmed = await waitFor(
      () => byText('.w1-litem.open .w1-tododelete', '再次点击确认删除') !== undefined,
      1500
    )
    check('学习卡删除需要二次确认', deleteArmed, '')
    byText('.w1-litem.open .w1-tododelete', '再次点击确认删除')?.click()
    const cardGone = await waitFor(
      () => !all('.w1-litem').some((el) => el.textContent?.includes('幂等键')),
      2500
    )
    const cardDbGone = await waitFor(async () => {
      const cards = await window.ws.learning.list()
      return !cards.some((card) => card.title === '幂等键')
    }, 2500)
    check(
      '学习卡删除后从列表与数据库消失',
      cardGone && cardDbGone,
      cardGone + ' / ' + cardDbGone
    )
    dueAfter = Number(one('.w1-learnmain .w1-todosub b')?.textContent ?? -1)

    await navTo('今日')
    check(
      '今日学习卡显示真实到期数',
      one('.w1-review .w1-big')?.textContent === String(dueAfter),
      (one('.w1-review .w1-big')?.textContent ?? '') + ' vs ' + dueAfter
    )
    one('.w1-review .w1-rbtn')?.click()
    await waitFor(() => Boolean(one('.w1-lreview')) && activeNav() === '学习', 2500)
    check('今日卡可开始复习', !!one('.w1-lreview') && activeNav() === '学习', activeNav())
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
    await waitFor(() => !one('.w1-lreview'), 2500)
    await navTo('今日')

    one('.w1-motion')?.focus()
    await openPalette()
    const sendInput = one('.w1-paletteinput')
    setValue(sendInput, '帮我拟一条周报提醒')
    await waitFor(
      () => (one('.w1-paletteitem[data-selected="true"]')?.textContent ?? '').includes('发送给 Claude'),
      1500
    )
    const selectedSend = one('.w1-paletteitem[data-selected="true"]')?.textContent ?? ''
    check(
      '无匹配命令时回退为发送',
      selectedSend.includes('发送给 Claude') && !selectedSend.includes('测一下多会话'),
      selectedSend
    )
    sendInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }))
    await waitFor(
      () =>
        activeNav() === 'Agent' &&
        (one('.w1-thread')?.textContent ?? '').includes('帮我拟一条周报提醒') &&
        !!one('.w1-typing, .w1-streamwaiting, .w1-atext-streaming'),
      1500
    )
    check(
      '命令面板发送后切到 Agent',
      activeNav() === 'Agent' && one('.w1-thread')?.textContent?.includes('帮我拟一条周报提醒') && !!one('.w1-typing, .w1-streamwaiting, .w1-atext-streaming'),
      activeNav()
    )
    await waitFor(() => !one('.w1-palette'), 1500)

    await openPalette(150)
    const busyInput = one('.w1-paletteinput')
    setValue(busyInput, '再发一条')
    await waitFor(() => byText('.w1-paletteitem', '发送给') !== undefined, 1000)
    const sendItem = byText('.w1-paletteitem', '发送给')
    check(
      '等待回复时禁用发送',
      !!sendItem && sendItem.getAttribute('data-disabled') === 'true',
      sendItem?.getAttribute('data-disabled') ?? 'missing'
    )
    busyInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
    await waitFor(() => !one('.w1-palette'), 1500)
    await openPalette()
    const backupInput = one('.w1-paletteinput')
    setValue(backupInput, '立即备份数据')
    await waitFor(
      () => (one('.w1-paletteitem[data-selected="true"]')?.textContent ?? '').includes('立即备份'),
      2000
    )
    backupInput.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
    )
    const backupToast = await waitFor(
      () => (one('.w1-toast')?.textContent ?? '').includes('已备份'),
      3000
    )
    check(
      '命令面板可立即备份',
      backupToast && one('.w1-toast')?.textContent?.includes('已备份') === true,
      one('.w1-toast')?.textContent ?? 'no toast'
    )

    const paletteClosed = await waitFor(() => !one('.w1-palette'), 2000)
    const paletteFocusReturned = await waitFor(
      () => document.activeElement?.classList.contains('w1-motion') === true,
      2000
    )
    check('Esc 关闭命令面板', paletteClosed)
    check(
      'Esc 后焦点归位',
      paletteFocusReturned,
      document.activeElement?.className?.toString?.() ?? ''
    )
    const replyDone = await waitFor(
      () => !one('.w1-typing, .w1-streamwaiting, .w1-atext-streaming'),
      5000
    )
    check('命令面板发送后收到回复', replyDone, one('.w1-typing, .w1-streamwaiting, .w1-atext-streaming') ? '等待动画未结束' : '')
`
