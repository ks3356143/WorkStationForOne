// 冒烟渲染层脚本片段（698–1324 行）。整体按顺序拼接后一次注入，改动时不要在这里引入反引号或 ${}。
module.exports = `    // 到点提醒：建一条时间为「当前时刻」的今日任务，等主进程轮询命中。
    // 轮询按分钟精确匹配；这 1.4 秒内若跨过分钟边界就可能错过，此时删掉重建一次。
    const addReminderTask = async () => {
      const clock = new Date().toTimeString().slice(0, 5)
      const input = one('.w1-todoinput')
      setValue(input, '提醒测试 ' + clock)
      await sleep(120)
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
      )
      await sleep(1400)
      return new Date().toTimeString().slice(0, 5) === clock
    }
    const removeReminderTask = async () => {
      const row = all('.w1-todorowwrap').find((item) => item.textContent?.includes('提醒测试'))
      if (!row) return
      row.querySelector('.w1-todobody')?.click()
      await waitFor(() => !!one('.w1-todoedit'), 2500)
      byText('.w1-todoedit .w1-tododelete', '删除任务')?.click()
      await waitFor(() => Boolean(byText('.w1-todoedit .w1-tododelete', '再次点击确认删除')), 2000)
      byText('.w1-todoedit .w1-tododelete', '再次点击确认删除')?.click()
      await waitFor(() => !one('.w1-todoedit'), 2500)
    }
    let reminderSameMinute = false
    for (let attempt = 0; attempt < 3 && !reminderSameMinute; attempt += 1) {
      reminderSameMinute = await addReminderTask()
      if (!reminderSameMinute) await removeReminderTask()
    }
    check('提醒轮询期间同分钟未跨界', reminderSameMinute)
    await removeReminderTask()

    check(
      '循环任务两条都已清理',
      !all('.w1-todorowwrap').some((item) => item.textContent?.includes('每周复盘')),
      String(all('.w1-todorowwrap').length)
    )

    const planButton = byText('button', '计划今天')
    check('任务区有计划今天入口', Boolean(planButton))
    planButton?.click()
    await waitFor(() => all('.w1-plancol')[0]?.querySelector('.w1-planrow') !== undefined, 2500)
    check('计划面板与容量条', !!one('.w1-plan') && !!one('.w1-plan .w1-capbar'))
    const beforePlanned = all('.w1-plancol')[1]?.querySelectorAll('.w1-planrow').length ?? 0
    const movedPlanTaskId = all('.w1-plancol')[0]
      ?.querySelector('.w1-planrow[data-task-id]')
      ?.getAttribute('data-task-id')
    all('.w1-plancol')[0]?.querySelector('.w1-planrow')?.click()
    await waitFor(
      () =>
        (all('.w1-plancol')[1]?.querySelectorAll('.w1-planrow').length ?? 0) === beforePlanned + 1 &&
        Boolean(movedPlanTaskId) &&
        all('.w1-plancol')[1]?.querySelector('.w1-planrow[data-task-id="' + movedPlanTaskId + '"]') ===
          document.activeElement,
      3000
    )
    check(
      '计划跨列后焦点跟随 taskId',
      Boolean(movedPlanTaskId) &&
        all('.w1-plancol')[1]?.querySelector('.w1-planrow[data-task-id="' + movedPlanTaskId + '"]') ===
          document.activeElement,
      String(document.activeElement?.getAttribute('data-task-id'))
    )
    const afterPlanned = all('.w1-plancol')[1]?.querySelectorAll('.w1-planrow').length ?? 0
    check('加入今天后进入已计划列', afterPlanned === beforePlanned + 1, beforePlanned + '->' + afterPlanned)
    const planItems = all('.w1-planrowitem')
    check(
      '计划跨列后任务 id 不重复且两侧总数守恒',
      planItems.length > 0 &&
        planItems.every((row) => row.dataset.taskId) &&
        new Set(planItems.map((row) => row.dataset.taskId)).size === planItems.length
    )
    byText('.w1-planfoot button', '完成')?.click()
    await waitFor(() => !one('.w1-plan'), 2000)
    check('计划面板可关闭', !one('.w1-plan'))

    const scheduleButton = byText('button', '排程预览')
    check('任务区有排程预览入口', Boolean(scheduleButton))
    scheduleButton?.click()
    await waitFor(() => !!one('.w1-sched') && !!one('.w1-schedlist'), 3000)
    check('排程预览面板打开', !!one('.w1-sched') && !!one('.w1-schedlist'))
    check(
      '排程预览有结果或空态',
      !!one('.w1-schedempty') || all('.w1-schedblock').length > 0 || all('.w1-schedrow').length > 0,
      all('.w1-schedblock').length + '/' + all('.w1-schedrow').length
    )
    byText('.w1-schedfoot button', '取消')?.click()
    await waitFor(() => !one('.w1-sched'), 2000)
    check('排程预览可关闭', !one('.w1-sched'))

    check('View Transitions API 可用', typeof document.startViewTransition === 'function')
    const vtNames = all('.w1-todorowwrap').map(
      (el) => getComputedStyle(el).viewTransitionName ?? ''
    )
    check(
      '任务行有唯一过渡名',
      vtNames.length > 0 && new Set(vtNames).size === vtNames.length && vtNames.every((name) => name.startsWith('task-')),
      String(vtNames.length) + '/' + String(new Set(vtNames).size)
    )
    window.__vt = 0
    const originalVt = document.startViewTransition?.bind(document)
    document.startViewTransition = (callback) => {
      window.__vt += 1
      return originalVt(callback)
    }
    one('.w1-todorowwrap .w1-todobody')?.click()
    await waitFor(() => !!one('.w1-todoedit'), 2500)
    one('.w1-todosave')?.click()
    await waitFor(() => !one('.w1-todoedit'), 3000)
    document.startViewTransition = originalVt
    check('保存走 View Transition', window.__vt >= 1, String(window.__vt))
    setValue(taskSearch, 'auth')
    await waitFor(() => all('.w1-todorowwrap').length === 1, 2000)
    taskSearch.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
    await waitFor(() => taskSearch.value === '' && all('.w1-todorowwrap').length === 6, 2000)
    check(
      '任务搜索 Esc 清空',
      taskSearch.value === '' && all('.w1-todorowwrap').length === 6,
      taskSearch.value + ' · ' + all('.w1-todorowwrap').length
    )
    setValue(taskSearch, 'auth')
    await waitFor(() => all('.w1-todorowwrap').length === 1, 2000)
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'n', code: 'KeyN', ctrlKey: true, shiftKey: true, bubbles: true })
    )
    await waitFor(
      () => taskSearch.value === '' && document.activeElement === one('.w1-todoinput'),
      2500
    )
    check(
      '搜索中新建任务会清空搜索并聚焦',
      taskSearch.value === '' && document.activeElement === one('.w1-todoinput'),
      document.activeElement?.className?.toString?.() ?? ''
    )

    taskRow('周报收尾')?.querySelector('.w1-todobody')?.click()
    await waitFor(
      () => Boolean(one('.w1-todoedit input[id^="todo-title-"]')),
      2500
    )
    one('.w1-todoedit input[id^="todo-title-"]')?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })
    )
    await waitFor(
      () =>
        !one('.w1-todoedit') &&
        activeNav() === '任务' &&
        document.activeElement?.classList.contains('w1-todobody'),
      2000
    )
    check(
      'Esc 收起任务详情但不离开视图',
      !one('.w1-todoedit') &&
        activeNav() === '任务' &&
        document.activeElement?.classList.contains('w1-todobody'),
      document.activeElement?.className?.toString?.() ?? activeNav()
    )

    const railItem = (label) =>
      all('.w1-todorow').find(
        (el) => el.querySelector('.w1-todolabel')?.textContent?.trim() === label
      )
    const dragTo = async (fromRow, target, wait = 700) => {
      if (!fromRow || !target) return false
      const dt = new DataTransfer()
      fromRow
        .querySelector('.w1-tododrag')
        ?.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }))
      target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }))
      await waitFor(() => target.classList.contains('drop'), 2000)
      const highlighted = target.classList.contains('drop')
      target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }))
      await sleep(wait)
      return highlighted
    }

    railItem('今天')?.click()
    await waitFor(
      () => (one('.w1-todorow.on .w1-todolabel')?.textContent ?? '').includes('今天'),
      2500
    )
    const todayBefore = all('.w1-todorowwrap').length
    const dragRow = all('.w1-todorowwrap')[0]
    const dragTitle = dragRow?.querySelector('.w1-todotitletext')?.textContent?.trim() ?? ''

    const highlighted = await dragTo(dragRow, railItem('即将到来'))
    check('拖拽悬停高亮清单', highlighted)
    check(
      '拖到即将到来后离开今天',
      Boolean(dragTitle) && !taskRow(dragTitle) && all('.w1-todorowwrap').length === todayBefore - 1,
      dragTitle + ' · ' + all('.w1-todorowwrap').length + '/' + todayBefore
    )
    railItem('即将到来')?.click()
    await waitFor(
      () =>
        (one('.w1-todorow.on .w1-todolabel')?.textContent ?? '').includes('即将到来') &&
        Boolean(taskRow(dragTitle)),
      2500
    )
    check('任务出现在即将到来清单', Boolean(taskRow(dragTitle)))

    await dragTo(taskRow(dragTitle), railItem('今天'))
    railItem('今天')?.click()
    await waitFor(
      () =>
        (one('.w1-todorow.on .w1-todolabel')?.textContent ?? '').includes('今天') &&
        Boolean(taskRow(dragTitle)) &&
        all('.w1-todorowwrap').length === todayBefore,
      2500
    )
    check(
      '拖回今天后恢复',
      Boolean(taskRow(dragTitle)) && all('.w1-todorowwrap').length === todayBefore,
      dragTitle + ' · ' + all('.w1-todorowwrap').length + '/' + todayBefore
    )

    // 连续删除的两条通知各自闭包捕获任务与位置；撤销不能串到“最后删除”的任务。
    const undoTitles = ['连续撤销甲', '连续撤销乙']
    for (const title of undoTitles) {
      const input = one('.w1-todoinput')
      setValue(input, title)
      await sleep(80)
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
      )
      await waitFor(() => Boolean(taskRow(title)), 2000)
    }
    const deleteForUndo = async (title) => {
      taskRow(title)?.querySelector('.w1-todobody')?.click()
      await waitFor(() => Boolean(one('.w1-todoedit')), 2000)
      byText('.w1-todoedit .w1-tododelete', '删除任务')?.click()
      await waitFor(
        () => byText('.w1-todoedit .w1-tododelete', '再次点击确认删除') !== undefined,
        1500
      )
      byText('.w1-todoedit .w1-tododelete', '再次点击确认删除')?.click()
      await waitFor(() => taskRow(title) === undefined && !one('.w1-todoedit'), 3000)
    }
    await deleteForUndo(undoTitles[0])
    await deleteForUndo(undoTitles[1])
    const expand = one('.w1-toastexpand')
    if (expand?.getAttribute('aria-expanded') === 'false') expand.click()
    await waitFor(() => all('.w1-toastact').length >= 2, 1500)
    const undoToast = (title) =>
      all('.w1-toastact').find((button) =>
        (button.getAttribute('aria-label') ?? '').includes(title)
      )
    undoToast(undoTitles[1])?.click()
    await waitFor(() => Boolean(taskRow(undoTitles[1])), 2500)
    undoToast(undoTitles[0])?.click()
    const independentUndo = await waitFor(
      () =>
        Boolean(taskRow(undoTitles[0])) &&
        Boolean(taskRow(undoTitles[1])) &&
        !all('.w1-toastact').some((button) =>
          undoTitles.some((title) => (button.getAttribute('aria-label') ?? '').includes(title))
        ),
      2500
    )
    check('连续删除后两条撤销分别恢复对应任务', independentUndo, undoTitles.join(' / '))
    await deleteForUndo(undoTitles[0])
    await deleteForUndo(undoTitles[1])

    await navTo('今日')
    one('.w1-ctlink')?.click()
    await waitFor(
      () => activeNav() === '任务' && Boolean(one('.w1-todos')),
      2500
    )
    check('今日卡可进入任务工作区', activeNav() === '任务' && !!one('.w1-todos'), activeNav())
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'n', code: 'KeyN', ctrlKey: true, shiftKey: true, bubbles: true })
    )
    await waitFor(
      () => document.activeElement === one('.w1-todoinput') && activeNav() === '任务',
      2500
    )
    check(
      'Ctrl+Shift+N 聚焦任务输入',
      document.activeElement === one('.w1-todoinput') && activeNav() === '任务',
      document.activeElement?.className?.toString?.() ?? ''
    )
    await navTo('今日')

    one('.w1-motion')?.focus()
    await openPalette()
    const taskCommandInput = one('.w1-paletteinput')
    setValue(taskCommandInput, '新建任务')
    await waitFor(
      () =>
        (one('.w1-paletteitem[data-selected="true"]')?.textContent ?? '').includes('新建任务'),
      2000
    )
    taskCommandInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }))
    await waitFor(
      () => activeNav() === '任务' && document.activeElement === one('.w1-todoinput'),
      2500
    )
    check(
      '命令面板新建任务聚焦输入',
      activeNav() === '任务' && document.activeElement === one('.w1-todoinput'),
      document.activeElement?.className?.toString?.() ?? ''
    )
    await navTo('今日')

    // 两处 hover 高亮都是 inset 2px 线，必须画在左内边距里而不是压住内容。
    // 今日看板曾因左内边距为 0 让线盖住时间文字；13-responsive.css 还会把值覆盖回去。
    // 放在任务块末尾：来回切视图会重建 DOM，前面的断言持有旧节点引用。
    await navTo('任务')
    taskScopeTo('全部任务')
    const rowReady = await waitFor(() => Boolean(one('.w1-todorowmain')), 4000)
    const rowGeometry = rowReady
      ? await (async () => {
          const row = one('.w1-todorowmain')
          const drag = row.querySelector('.w1-tododrag')
          const pad = parseFloat(getComputedStyle(row).paddingLeft || '0')
          const gap = drag
            ? drag.getBoundingClientRect().left - row.getBoundingClientRect().left
            : 0
          return {
            ok: pad >= 6 && gap >= 6,
            detail: 'padding ' + pad + 'px · 手柄距左 ' + gap.toFixed(1) + 'px'
          }
        })()
      : { ok: false, detail: '等不到任务行' }
    check('任务行 hover 高亮线不压住拖拽手柄', rowGeometry.ok, rowGeometry.detail)

    await navTo('今日')
    const cardReady = await waitFor(() => Boolean(one('.w1-task .w1-time')), 4000)
    const cardGeometry = cardReady
      ? await (async () => {
          const row = one('.w1-task')
          const time = row.querySelector('.w1-time')
          const pad = parseFloat(getComputedStyle(row).paddingLeft || '0')
          const gap = time.getBoundingClientRect().left - row.getBoundingClientRect().left
          return {
            ok: pad >= 6 && gap >= 6,
            detail: 'padding ' + pad + 'px · 时间距左 ' + gap.toFixed(1) + 'px'
          }
        })()
      : { ok: false, detail: '等不到看板任务行' }
    check('看板任务行 hover 高亮线不压住时间', cardGeometry.ok, cardGeometry.detail)

    one('.w1-st-reminders')?.click()
    await waitFor(() => Boolean(one('.w1-remindersheet')), 2000)
    const reminderRows = all('.w1-reminderrow')
    check(
      '提醒中心列出今天的时间点',
      Boolean(one('.w1-remindersheet')) && reminderRows.length > 0,
      String(reminderRows.length)
    )
    reminderRows[0]?.querySelector('.w1-reminderopen')?.click()
    const reminderJumped = await waitFor(
      () => Boolean(one('.w1-todos') && one('.w1-todoedit')),
      3000
    )
    check(
      '提醒行可跳到任务详情',
      reminderJumped,
      one('.w1-todoedit')?.textContent?.slice(0, 60) ?? 'missing'
    )

    one('.w1-st-reminders')?.click()
    await waitFor(() => Boolean(one('.w1-remindersheet')), 2000)
    const snoozeRow = all('.w1-reminderrow')[0]
    const snoozeTitle = snoozeRow?.querySelector('.w1-reminderrowmain b')?.textContent ?? ''
    const oldTime = snoozeRow?.querySelector('.w1-reminderopen time')?.textContent ?? ''
    snoozeRow?.querySelectorAll('.w1-reminderact')[1]?.click()
    const reminderSnoozed = await waitFor(async () => {
      const tasks = await window.ws.tasks.list()
      return tasks.some((task) => task.title === snoozeTitle && task.time !== oldTime)
    }, 3000)
    check('提醒中心可延后 10 分钟', reminderSnoozed, snoozeTitle + ' ' + oldTime)

    const muteRow = all('.w1-reminderrow')[0]
    const muteTitle = muteRow?.querySelector('.w1-reminderrowmain b')?.textContent ?? ''
    const muteVisibleBefore = Number((one('.w1-remindercount')?.textContent ?? '').split(' ')[0])
    muteRow?.querySelector('.w1-remindermute')?.click()
    // 断言走状态派生的头部计数与静音条：行退场动画在透明窗口里可能不结束，按行数等会偶发超时。
    const reminderMuted = await waitFor(
      () =>
        Number((one('.w1-remindercount')?.textContent ?? '').split(' ')[0]) ===
          muteVisibleBefore - 1 &&
        (one('.w1-remindermutedbar')?.textContent ?? '').includes('今天已静音'),
      2500
    )
    check('提醒中心可今天不再提醒', reminderMuted, muteTitle)
    const mutedStored = await waitFor(async () => {
      const tasks = await window.ws.tasks.list()
      const target = tasks.find((task) => task.title === muteTitle)
      if (!target) return false
      return (await window.ws.reminders.muted(todayKey)).includes(target.id)
    }, 3000)
    check('今天不再提醒已写入数据库', mutedStored, muteTitle)

    one('.w1-reminderclose')?.click()
    await waitFor(() => !one('.w1-remindersheet'), 2000)
    one('.w1-st-reminders')?.click()
    await waitFor(() => Boolean(one('.w1-remindersheet')), 2000)
    check(
      '重新打开后静音项仍隐藏',
      !all('.w1-reminderrow').some((row) => row.textContent?.includes(muteTitle)),
      muteTitle
    )
    const mutedBar = one('.w1-remindermutedbar')
    check('提醒中心显示静音计数', Boolean(mutedBar), mutedBar?.textContent ?? 'missing')
    one('.w1-reminderrestore')?.click()
    const restoredMute = await waitFor(
      () => all('.w1-reminderrow').some((row) => row.textContent?.includes(muteTitle)),
      2500
    )
    check('恢复全部让静音项回到列表', restoredMute, muteTitle)
    const muteCleared = await waitFor(async () => {
      const tasks = await window.ws.tasks.list()
      const target = tasks.find((task) => task.title === muteTitle)
      if (!target) return false
      return !(await window.ws.reminders.muted(todayKey)).includes(target.id)
    }, 2500)
    check('恢复全部清空数据库静音', muteCleared, muteTitle)

    const customRow = all('.w1-reminderrow')[0]
    const customTitle = customRow?.querySelector('.w1-reminderrowmain b')?.textContent ?? ''
    customRow?.querySelector('.w1-remindersnooze')?.click()
    const snoozeMenuReady = await waitFor(
      () => all('.w1-snoozemenu button').length === 4,
      2000
    )
    const snoozeOptions = all('.w1-snoozemenu button').map((el) => el.textContent?.trim() ?? '')
    check(
      '稍后菜单提供四档时间',
      snoozeMenuReady && snoozeOptions.includes('明天 09:00'),
      snoozeOptions.join(' / ')
    )
    byText('.w1-snoozemenu button', '明天 09:00')?.click()
    const nextDay = (() => {
      const date = new Date()
      date.setDate(date.getDate() + 1)
      return date.toLocaleDateString('sv-SE')
    })()
    const customSnoozed = await waitFor(async () => {
      const tasks = await window.ws.tasks.list()
      const task = tasks.find((item) => item.title === customTitle)
      return task?.dueDate === nextDay && task.time === '09:00'
    }, 3000)
    check('提醒中心可延后到明天 09:00', customSnoozed, customTitle)

    one('.w1-reminderclose')?.click()
    await waitFor(() => !one('.w1-remindersheet'), 2000)

    await openPalette()
    const globalInput = one('.w1-paletteinput')
    setValue(globalInput, '跑步 5 km')
    const taskSearchHit = await waitFor(
      () => all('.w1-paletteitem').some((item) => item.textContent?.includes('跑步 5 km')),
      3000
    )
    check(
      '命令面板可全局搜索任务',
      taskSearchHit,
      all('.w1-paletteitem').length + ' 项'
    )
    globalInput.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
    )
    const globalJumped = await waitFor(
      () =>
        activeNav() === '任务' &&
        (one('.w1-todoedit input')?.value ?? '').includes('跑步 5 km'),
      3000
    )
    check(
      '全局搜索命中后跳到任务详情',
      globalJumped,
      one('.w1-todoedit input')?.value ?? 'missing'
    )

    await openPalette()
    const noteInput = one('.w1-paletteinput')
    setValue(noteInput, '特征值')
    const noteHit = await waitFor(
      () => all('.w1-paletteitem').some((item) => item.textContent?.includes('特征值')),
      3000
    )
    noteInput.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
    )
    const noteJumped = await waitFor(
      () =>
        Boolean(one('.w1-notedetail')) &&
        (one('.w1-notedetail-text')?.value ?? '').includes('特征值'),
      3000
    )
    check('全局搜索笔记直接打开详情', noteHit && noteJumped, one('.w1-notedetail-text')?.value ?? 'missing')
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })
    )
    one('.w1-notedetail')?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })
    )
    await waitFor(() => !one('.w1-notedetail'), 2000)

    await openPalette()
    const learningInput = one('.w1-paletteinput')
    setValue(learningInput, '甲单独 10 天完成')
    const learningHit = await waitFor(
      () =>
        all('.w1-paletteitem').some((item) => item.textContent?.includes('甲单独 10 天完成')),
      3000
    )
    learningInput.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
    )
    const learningJumped = await waitFor(
      () => Boolean(one('.w1-litem.jump.open')),
      2500
    )
    check(
      '全局搜索学习卡定位并高亮',
      learningHit && learningJumped,
      one('.w1-litem.jump')?.textContent?.slice(0, 60) ?? 'missing'
    )

    await navTo('任务')
    const inboxSelected = await waitFor(() => {
      byText('.w1-todorow', '收集箱')?.click()
      return (one('.w1-todorow.on')?.textContent ?? '').includes('收集箱')
    }, 3000)
    if (!inboxSelected) throw new Error('收集箱未选中')
    const inboxInput = one('.w1-todoinput')
    setValue(inboxInput, '未排期验证')
    await sleep(100)
    inboxInput.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
    )
    const unplannedReady = await waitFor(async () => {
      const task = (await window.ws.tasks.list()).find((item) => item.title === '未排期验证')
      return Boolean(task && !task.plannedFor && !task.dueDate)
    }, 3000)
    if (!unplannedReady) throw new Error('未排期任务创建失败')
    byText('.w1-planbtn', '周')?.click()
    const weekReady = await waitFor(() => all('.w1-wkday').length === 7, 3000)
    await waitFor(() => Boolean(one('.w1-weekbacklog')), 2000)
    check(
      '任务周视图显示七天',
      weekReady,
      String(all('.w1-wkday').length) + ' 列 · ' + String(all('.w1-wktask').length) + ' 项'
    )
    check(
      '周视图显示未排期任务',
      Boolean(one('.w1-weekbacklog')),
      one('.w1-weekbacklog')?.textContent?.slice(0, 50) ?? 'missing'
    )
    let backlogChip = all('.w1-wkchip').find((el) =>
      el.textContent?.includes('未排期验证')
    )
    const backlogTaskId = backlogChip?.getAttribute('data-task-id') ?? ''
    const weekCursorBefore = one('.w1-weekview')?.getAttribute('data-week-start') ?? ''
    one('[aria-label="下一周"]')?.click()
    let weekCursorBrowsedValue = ''
    const weekCursorBrowsed = await waitFor(
      () => {
        weekCursorBrowsedValue = one('.w1-weekview')?.getAttribute('data-week-start') ?? ''
        return weekCursorBrowsedValue !== weekCursorBefore
      },
      2000
    )
    all('.w1-wkchip')
      .find((el) => el.textContent?.includes('未排期验证'))
      ?.click()
    await waitFor(() => Boolean(one('.w1-todoedit')), 2500)
    one('.w1-todocancel')?.click()
    const weekCursorReturned = await waitFor(
      () =>
        one('.w1-weekview')?.getAttribute('data-week-start') === weekCursorBrowsedValue &&
        document.activeElement?.getAttribute('data-task-id') === backlogTaskId,
      3000
    )
    check(
      '浏览他周后从 backlog 返回仍恢复浏览周游标并聚焦',
      weekCursorBrowsed && weekCursorReturned,
      weekCursorBrowsedValue + ' · ' + (one('.w1-weekview')?.getAttribute('data-week-start') ?? 'missing')
    )
    backlogChip = all('.w1-wkchip').find((el) => el.textContent?.includes('未排期验证'))
    const firstDay = one('.w1-wkday')?.getAttribute('data-week-date') ?? ''
    backlogChip?.focus()
    backlogChip?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', code: 'ArrowRight', altKey: true, bubbles: true })
    )
    const backlogScheduled = await waitFor(async () => {
      const tasks = await window.ws.tasks.list()
      const task = tasks.find((item) => item.title === '未排期验证')
      return (
        task?.plannedFor === firstDay &&
        Boolean(all('.w1-wkday')[0]?.textContent?.includes('未排期验证'))
      )
    }, 3000)
    check('未排期任务 Alt+→ 排到本周一', backlogScheduled, firstDay)

    const scheduledTask = (await window.ws.tasks.list()).find(
      (item) => item.title === '未排期验证'
    )
    const scheduledButton = scheduledTask
      ? one('.w1-wkday [data-task-id="' + scheduledTask.id + '"]')
      : null
    scheduledButton?.focus()
    scheduledButton?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', code: 'ArrowRight', altKey: true, bubbles: true })
    )
    const movedByKeyboard = await waitFor(async () => {
      const tasks = await window.ws.tasks.list()
      const task = tasks.find((item) => item.id === scheduledTask?.id)
      const secondDay = all('.w1-wkday')[1]?.getAttribute('data-week-date')
      return (
        task?.plannedFor === secondDay &&
        Boolean(all('.w1-wkday')[1]?.textContent?.includes('未排期验证'))
      )
    }, 3000)
    check('任务卡 Alt+→ 移动一天', movedByKeyboard, scheduledTask?.id ?? 'missing')
    const focusFollowed = await waitFor(
      () => document.activeElement?.getAttribute('data-task-id') === scheduledTask?.id,
      2000
    )
    check(
      '键盘移动后焦点跟随任务',
      focusFollowed,
      document.activeElement?.getAttribute('data-task-id') ?? 'missing'
    )

    const weekReturnId = scheduledTask?.id ?? ''
    one('.w1-wkday [data-task-id="' + weekReturnId + '"]')?.click()
    await waitFor(() => Boolean(one('.w1-todoedit')), 2500)
    one('.w1-todocancel')?.click()
    const weekReturned = await waitFor(
      () =>
        all('.w1-wkday').length === 7 &&
        document.activeElement?.getAttribute('data-task-id') === weekReturnId &&
        !(one('.w1-wkday [data-task-id="' + weekReturnId + '"]')?.style.viewTransitionName ?? ''),
      3000
    )
    const weekReturnChip = one('.w1-wkday [data-task-id="' + weekReturnId + '"]')
    check(
      '周任务收起后共享元素返回原 chip 并聚焦',
      weekReturned &&
        !(weekReturnChip?.style.viewTransitionName ?? '') &&
        one('.w1-todos')?.dataset.returnSource === '',
      weekReturnId + ' · ' + (document.activeElement?.getAttribute('data-task-id') ?? 'missing')
    )

    const rangeBefore = one('.w1-weekrange')?.textContent ?? ''
    one('[aria-label="下一周"]')?.click()
    const weekRangeChanged = await waitFor(
      () => (one('.w1-weekrange')?.textContent ?? '') !== rangeBefore,
      2000
    )
    const rangeAfter = one('.w1-weekrange')?.textContent ?? ''
    check(
      '周视图可切换周',
      weekReady && weekRangeChanged && rangeAfter !== rangeBefore && all('.w1-wkday').length === 7,
      rangeBefore + ' → ' + rangeAfter
    )
    byText('.w1-wkbtn', '今天')?.click()
    await waitFor(() => Boolean(byText('.w1-planbtn', '列表')), 2000)
    byText('.w1-planbtn', '列表')?.click()
    await waitFor(
      () => (one('.w1-planbtn.on')?.textContent ?? '').includes('列表'),
      2000
    )
`
