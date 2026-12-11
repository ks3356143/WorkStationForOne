// 冒烟渲染层脚本片段（229–697 行）。整体按顺序拼接后一次注入，改动时不要在这里引入反引号或 ${}。
module.exports = `    // 底部深色内阴影会把 10px 下内边距压成一条缝，看着像底色没铺到边框
    check(
      '快速添加卡底部没有压暗内阴影',
      Boolean(quickStyle) && !quickStyle.boxShadow.includes('inset'),
      quickStyle?.boxShadow ?? 'missing'
    )
    // 提示行到卡片底边必须留出完整内边距，且这段不出现更暗的横带
    const quickHintBottom =
      one('.w1-todoquickhint')?.getBoundingClientRect().bottom ?? 0
    const quickBottomGap = quickCard ? quickCard.getBoundingClientRect().bottom - quickHintBottom : 0
    check(
      '快速添加卡下内边距完整',
      quickBottomGap >= 9 && quickBottomGap <= 13,
      quickBottomGap.toFixed(2)
    )
    check(
      '任务行显示清单与优先级',
      taskRow('重构 auth 模块')?.textContent?.includes('#工作') &&
        taskRow('重构 auth 模块')?.textContent?.includes('高'),
      taskRow('重构 auth 模块')?.textContent ?? ''
    )

    const quickInput = one('.w1-todoinput')
    setValue(quickInput, '明天 15:00 提交周报 !高 #工作')
    await waitFor(() => all('.w1-hlk').length === 4, 2000)
    check(
      '快速添加解析预览',
      ['明天', '15:00', '高', '#工作'].every((part) =>
        one('.w1-todoquickhint')?.textContent?.includes(part)
      ),
      one('.w1-todoquickhint')?.textContent ?? ''
    )
    const hlMarks = all('.w1-hlk')
    check(
      '输入框内联高亮四类 token',
      hlMarks.length === 4 &&
        hlMarks.map((el) => el.textContent).join('|') === '明天|15:00|!高|#工作',
      hlMarks.map((el) => el.textContent).join('|')
    )
    check(
      '高亮按种类着色',
      hlMarks
        .map((el) => [...el.classList].find((name) => name.startsWith('w1-hlk-')) ?? '')
        .join(',') === 'w1-hlk-date,w1-hlk-time,w1-hlk-priority,w1-hlk-list',
      hlMarks.map((el) => [...el.classList].join('.')).join(' / ')
    )
    quickInput.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', isComposing: true, bubbles: true })
    )
    await sleep(200)
    check(
      '输入法组合中的 Enter 不提交',
      quickInput.value !== '' && taskRow('提交周报') === undefined,
      quickInput.value
    )
    quickInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }))
    await waitFor(() => quickInput.value === '', 2000)
    check('快速添加后清空输入', quickInput.value === '')
    check(
      '快速添加提示去向',
      one('.w1-toast')?.textContent?.includes('已添加「提交周报」'),
      one('.w1-toast')?.textContent ?? ''
    )
    await taskScopeTo('即将到来')
    check(
      '新任务进入即将到来并带日期',
      taskRow('提交周报') !== undefined && taskRow('提交周报')?.textContent?.includes('明天 15:00'),
      taskRow('提交周报')?.textContent ?? ''
    )

    const originalStartViewTransition = document.startViewTransition
    let sharedTransitionStarted = false
    document.startViewTransition = (...args) => {
      sharedTransitionStarted = true
      return originalStartViewTransition.apply(document, args)
    }
    taskRow('提交周报')?.querySelector('.w1-todobody')?.click()
    await waitFor(() => Boolean(one('.w1-todoedit input[id^="todo-title-"]')), 2000)
    document.startViewTransition = originalStartViewTransition
    check('任务详情可展开', !!one('.w1-todoedit') && !!one('.w1-tododatequick'))
    const sharedTransitionEnabled =
      typeof originalStartViewTransition === 'function' &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
      !one('.w1')?.classList.contains('motion-off')
    check(
      '普通列表展开触发共享元素转场',
      sharedTransitionStarted,
      String(sharedTransitionStarted),
      !sharedTransitionEnabled
    )
    setValue(one('.w1-todoedit input[id^="todo-title-"]'), '提交周报 v2')
    setValue(one('.w1-todoedit textarea[id^="todo-notes-"]'), '补充备注')
    setValue(one('.w1-todoedit input[id^="todo-list-"]'), '验证二')
    byText('.w1-todopriopt', '中')?.click()
    await sleep(150)
    one('.w1-todosave')?.click()
    await waitFor(
      () =>
        taskRow('提交周报 v2') !== undefined &&
        (taskRow('提交周报 v2')?.textContent ?? '').includes('#验证二') &&
        (taskRow('提交周报 v2')?.textContent ?? '').includes('中') &&
        (taskRow('提交周报 v2')?.textContent ?? '').includes('备注') &&
        !one('.w1-todoedit'),
      3000
    )
    check(
      '任务标题与详情可编辑保存',
      taskRow('提交周报 v2') !== undefined &&
        taskRow('提交周报 v2')?.textContent?.includes('#验证二') &&
        taskRow('提交周报 v2')?.textContent?.includes('中') &&
        taskRow('提交周报 v2')?.textContent?.includes('备注') &&
        !one('.w1-todoedit') &&
        document.activeElement?.classList.contains('w1-todobody'),
      taskRow('提交周报 v2')?.textContent ?? ''
    )

    await waitFor(() => document.activeElement?.classList.contains('w1-todobody'), 2000)
    const returnedTitle = taskRow('提交周报 v2')?.querySelector('.w1-todotitletext')
    check(
      '普通列表收起后释放共享名并恢复行焦点',
      !/^wsfo-task-/.test(getComputedStyle(returnedTitle).viewTransitionName) &&
        document.activeElement?.classList.contains('w1-todobody'),
      getComputedStyle(returnedTitle).viewTransitionName
    )

    taskRow('提交周报 v2')?.querySelector('.w1-todocb')?.click()
    const leftUpcoming = await waitFor(() => taskRow('提交周报 v2') === undefined, 3000)
    check('完成后离开即将到来', leftUpcoming, all('.w1-todorowwrap').length)
    await taskScopeTo('已完成')
    await waitFor(() => taskRow('提交周报 v2') !== undefined, 2000)
    check('已完成包含刚完成的任务', taskRow('提交周报 v2') !== undefined)

    taskRow('提交周报 v2')?.querySelector('.w1-todobody')?.click()
    await waitFor(() => !!one('.w1-todoedit'), 2000)
    one('.w1-tododelete')?.click()
    await waitFor(() => byText('.w1-tododelete', '再次点击确认删除') !== undefined, 1500)
    check('删除需要二次确认', byText('.w1-tododelete', '再次点击确认删除') !== undefined)
    one('.w1-tododelete')?.click()
    await waitFor(() => taskRow('提交周报 v2') === undefined, 3000)
    check('删除任务后列表移除', taskRow('提交周报 v2') === undefined)

    await taskScopeTo('全部任务')
    const taskSearch = one('.w1-todosearch input')
    setValue(taskSearch, 'auth')
    await waitFor(() => all('.w1-todorowwrap').length === 1, 2000)
    check(
      '任务搜索命中标题',
      all('.w1-todorowwrap').length === 1 && taskRow('重构 auth 模块') !== undefined,
      String(all('.w1-todorowwrap').length)
    )
    one('.w1-todosearch button')?.click()
    await waitFor(() => all('.w1-todorowwrap').length === 6, 2000)
    check('清空任务搜索恢复', all('.w1-todorowwrap').length === 6, String(all('.w1-todorowwrap').length))

    // 清单重命名：行内输入、Enter 提交、Esc 取消、重名被拦
    const listEdit = all('.w1-todolistedit').find((el) =>
      el.getAttribute('aria-label')?.includes('工作')
    )
    check('清单行有重命名入口', Boolean(listEdit), String(all('.w1-todolistedit').length))
    listEdit?.click()
    await waitFor(() => !!one('.w1-todorenaming'), 2000)
    const renameInput = one('.w1-todorenaming')
    check('点击后出现行内输入框', Boolean(renameInput), one('.w1-todorail')?.textContent ?? '')
    setValue(renameInput, '工作流')
    await sleep(60)
    renameInput?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
    )
    await waitFor(
      () => all('.w1-todolistrow .w1-todolabel').some((el) => el.textContent === '工作流'),
      3000
    )
    const listLabels = () => all('.w1-todolistrow .w1-todolabel').map((el) => el.textContent)
    check(
      '重命名后清单栏更新',
      listLabels().includes('工作流') && !listLabels().includes('工作'),
      listLabels().join('|')
    )
    check(
      '重命名后任务行跟着改',
      all('.w1-todorowwrap').some((el) => el.textContent?.includes('#工作流')) ||
        one('.w1-todomain')?.textContent?.includes('工作流'),
      all('.w1-todorowwrap').length + ' 行'
    )

    all('.w1-todolistedit')
      .find((el) => el.getAttribute('aria-label')?.includes('工作流'))
      ?.click()
    await waitFor(() => !!one('.w1-todorenaming'), 2500)
    const dupInput = one('.w1-todorenaming')
    if (dupInput) setValue(dupInput, '学习')
    await sleep(60)
    dupInput?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }))
    await waitFor(() => (one('.w1-todolisthint')?.textContent ?? '').includes('已存在同名清单'), 2000)
    check(
      '重名被拦下并给出提示',
      one('.w1-todolisthint')?.textContent?.includes('已存在同名清单') && Boolean(one('.w1-todorenaming')),
      one('.w1-todolisthint')?.textContent ?? 'missing'
    )
    one('.w1-todorenaming')?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })
    )
    await waitFor(() => !one('.w1-todorenaming'), 2000)
    check(
      'Esc 取消重命名且清单未变',
      !one('.w1-todorenaming') && listLabels().includes('工作流'),
      listLabels().join('|')
    )

    // 只做三件事：从全部未完成里挑三条，完成一条自动补位
    const threeBtn = byText('.w1-planbtn', '只做三件事')
    threeBtn?.click()
    await waitFor(() => all('.w1-todorowwrap').length === 3 && !!one('.w1-threebar'), 3000)
    check(
      '开启后只显示三条',
      all('.w1-todorowwrap').length === 3 && !!one('.w1-threebar'),
      all('.w1-todorowwrap').length + ' 行'
    )
    check(
      '三件事横幅不撑出横向滚动',
      document.documentElement.scrollWidth <= innerWidth,
      document.documentElement.scrollWidth + ' / ' + innerWidth
    )
    const firstTitle = one('.w1-todorowwrap .w1-todotitletext')?.textContent?.trim() ?? ''
    one('.w1-todorowwrap .w1-todocb')?.click()
    // 补位依赖落库回包与重排，固定 sleep 偶发抢跑，改成条件等待
    await waitFor(() => {
      const titles = all('.w1-todorowwrap .w1-todotitletext').map(
        (el) => el.textContent?.trim() ?? ''
      )
      return all('.w1-todorowwrap').length === 3 && !titles.includes(firstTitle)
    }, 2000)
    const afterTitles = all('.w1-todorowwrap .w1-todotitletext').map((el) =>
      el.textContent?.trim() ?? ''
    )
    check(
      '完成一件后自动补位仍是三条',
      afterTitles.length === 3 && firstTitle !== '' && !afterTitles.includes(firstTitle),
      firstTitle + ' -> ' + afterTitles.join(' / ')
    )
    byText('.w1-threebar button', '退出')?.click()
    await waitFor(
      () => !one('.w1-threebar') && all('.w1-todorowwrap').length >= 3,
      2500
    )
    check(
      '退出后恢复完整列表',
      !one('.w1-threebar') && all('.w1-todorowwrap').length >= 3,
      String(all('.w1-todorowwrap').length)
    )
    // 把刚才勾掉的任务还原：它已离开未完成列表，得去「已完成」里取消勾选
    byText('.w1-todorow', '已完成')?.click()
    await waitFor(
      () =>
        all('.w1-todorowwrap').some(
          (row) => row.querySelector('.w1-todotitletext')?.textContent?.trim() === firstTitle
        ),
      2000
    )
    const doneRow = all('.w1-todorowwrap').find(
      (row) => row.querySelector('.w1-todotitletext')?.textContent?.trim() === firstTitle
    )
    doneRow?.querySelector('.w1-todocb')?.click()
    await waitFor(
      () =>
        !all('.w1-todorowwrap').some(
          (row) => row.querySelector('.w1-todotitletext')?.textContent?.trim() === firstTitle
        ),
      2000
    )
    byText('.w1-todorow', '今天')?.click()
    const taskRestored = await waitFor(
      () => all('.w1-todotitletext').some((el) => el.textContent?.trim() === firstTitle),
      2000
    )
    check(
      '还原被勾选的任务',
      taskRestored,
      all('.w1-todotitletext')
        .map((el) => el.textContent?.trim())
        .join(' / ')
    )

    // 重复任务：设成每周后完成，应自动生成下一周的实例（落在「即将到来」）
    const repeatInput = one('.w1-todoinput')
    setValue(repeatInput, '每周复盘')
    await sleep(120)
    repeatInput.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
    )
    await waitFor(() => taskRow('每周复盘') !== undefined, 3000)
    // 列表刚经过 View Transition 时行节点可能被替换：等行节点就绪再点，避免点空。
    await waitFor(() => Boolean(taskRow('每周复盘')?.querySelector('.w1-todobody')), 2000)
    taskRow('每周复盘')?.querySelector('.w1-todobody')?.click()
    if (!(await waitFor(() => !!one('.w1-todoedit'), 2000))) {
      taskRow('每周复盘')?.querySelector('.w1-todobody')?.click()
      await waitFor(() => !!one('.w1-todoedit'), 1500)
    }
    byText('.w1-todoedit .w1-todopriopt', '每周')?.click()
    await waitFor(
      () => byText('.w1-todoedit .w1-todopriopt', '每周')?.getAttribute('aria-pressed') === 'true',
      1500
    )
    byText('.w1-todoedit .w1-todosave', '保存')?.click()
    const repeatBadge = await waitFor(
      () =>
        all('.w1-todorowwrap')
          .find((row) => row.textContent?.includes('每周复盘'))
          ?.querySelector('.w1-todorepeat')?.textContent === '↻ 每周',
      3000
    )
    const badge = all('.w1-todorowwrap')
      .find((row) => row.textContent?.includes('每周复盘'))
      ?.querySelector('.w1-todorepeat')?.textContent
    check('保存后任务显示重复标记', repeatBadge, badge ?? 'missing')

    await waitFor(() => !one('.w1-todoedit'), 2000)
    taskRow('每周复盘')?.querySelector('.w1-todocb')?.click()
    const repeatCreated = await waitFor(async () => {
      const list = await window.ws.tasks.list()
      return list.filter((task) => task.title === '每周复盘').length === 2
    }, 3000)
    const repeated = await window.ws.tasks.list()
    const copies = repeated.filter((task) => task.title === '每周复盘')
    const openCopy = copies.find((task) => !task.done)
    const todayKey = new Date().toLocaleDateString('sv-SE')
    const expectedDue = new Date(Date.now() + 7 * 86_400_000).toLocaleDateString('sv-SE')
    check(
      '完成后自动生成下一周的实例',
      repeatCreated && copies.length === 2 && Boolean(openCopy) && openCopy.dueDate === expectedDue,
      copies.map((task) => (task.done ? 'done@' : 'open@') + (task.dueDate ?? '-')).join(' / ')
    )
    check('新实例落在今天之后', openCopy?.dueDate !== todayKey, openCopy?.dueDate ?? '-')

    // 收尾：完成态在「已完成」里，下一轮在「即将到来」里，分别删掉
    const removeRow = async (row) => {
      if (!row) return
      row.querySelector('.w1-todobody')?.click()
      await waitFor(() => !!one('.w1-todoedit'), 2000)
      byText('.w1-todoedit .w1-tododelete', '删除任务')?.click()
      await waitFor(
        () => byText('.w1-todoedit .w1-tododelete', '再次点击确认删除') !== undefined,
        1500
      )
      byText('.w1-todoedit .w1-tododelete', '再次点击确认删除')?.click()
      await waitFor(() => !one('.w1-todoedit'), 3000)
    }
    byText('.w1-todorow', '已完成')?.click()
    await waitFor(
      () => (one('.w1-todorow.on .w1-todolabel')?.textContent ?? '').includes('已完成'),
      2500
    )
    await removeRow(
      all('.w1-todorowwrap').find((item) => item.textContent?.includes('每周复盘'))
    )
    byText('.w1-todorow', '即将到来')?.click()
    await waitFor(
      () => (one('.w1-todorow.on .w1-todolabel')?.textContent ?? '').includes('即将到来'),
      2500
    )
    await removeRow(
      all('.w1-todorowwrap').find((item) => item.textContent?.includes('每周复盘'))
    )
    byText('.w1-todorow', '今天')?.click()
    await waitFor(
      () => (one('.w1-todorow.on .w1-todolabel')?.textContent ?? '').includes('今天'),
      2500
    )

    // 每 N 天：默认 3 天，保存后在行上显示「↻ 每 3 天」，完成后下一次落在 +3 天
    const expectedEvery = new Date(Date.now() + 3 * 86_400_000).toLocaleDateString('sv-SE')
    const everyInput = one('.w1-todoinput')
    setValue(everyInput, '每三天复盘')
    await sleep(120)
    everyInput.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
    )
    await waitFor(() => taskRow('每三天复盘') !== undefined, 3000)
    await waitFor(() => Boolean(taskRow('每三天复盘')?.querySelector('.w1-todobody')), 2000)
    taskRow('每三天复盘')?.querySelector('.w1-todobody')?.click()
    if (!(await waitFor(() => !!one('.w1-todoedit'), 2000))) {
      taskRow('每三天复盘')?.querySelector('.w1-todobody')?.click()
      await waitFor(() => !!one('.w1-todoedit'), 1500)
    }
    byText('.w1-todoedit .w1-todopriopt', '每 N 天')?.click()
    await waitFor(() => Boolean(one('.w1-todorepeatnum')), 1500)
    const everyValue = one('.w1-todorepeatnum')?.value ?? ''
    const everyPreview = await waitFor(
      () => (one('.w1-todorepeatnext')?.textContent ?? '').includes(expectedEvery),
      1500
    )
    byText('.w1-todoedit .w1-todosave', '保存')?.click()
    const everySaved = await waitFor(async () => {
      const list = await window.ws.tasks.list()
      return list.find((task) => task.title === '每三天复盘')?.repeat === 'every:3'
    }, 3000)
    const everyBadge = await waitFor(
      () =>
        all('.w1-todorowwrap')
          .find((row) => row.textContent?.includes('每三天复盘'))
          ?.querySelector('.w1-todorepeat')?.textContent === '↻ 每 3 天',
      3000
    )
    check(
      '每 N 天规则可保存并预览下次日期',
      everyValue === '3' && everyPreview && everySaved && everyBadge,
      everyValue + '|' + everyPreview + '|' + everySaved + '|' + everyBadge
    )
    await waitFor(() => !one('.w1-todoedit'), 2000)
    taskRow('每三天复盘')?.querySelector('.w1-todocb')?.click()
    const everyCreated = await waitFor(async () => {
      const list = await window.ws.tasks.list()
      return list.filter((task) => task.title === '每三天复盘').length === 2
    }, 3000)
    const everyCopies = (await window.ws.tasks.list()).filter(
      (task) => task.title === '每三天复盘'
    )
    const nextEvery = everyCopies.find((task) => !task.done)
    check(
      '完成后下一实例按每 3 天推进',
      everyCreated && nextEvery?.dueDate === expectedEvery,
      (nextEvery?.dueDate ?? '-') + ' vs ' + expectedEvery
    )
    byText('.w1-todorow', '已完成')?.click()
    await waitFor(
      () => (one('.w1-todorow.on .w1-todolabel')?.textContent ?? '').includes('已完成'),
      2500
    )
    await removeRow(all('.w1-todorowwrap').find((item) => item.textContent?.includes('每三天复盘')))
    byText('.w1-todorow', '即将到来')?.click()
    await waitFor(
      () => (one('.w1-todorow.on .w1-todolabel')?.textContent ?? '').includes('即将到来'),
      2500
    )
    await removeRow(all('.w1-todorowwrap').find((item) => item.textContent?.includes('每三天复盘')))
    byText('.w1-todorow', '今天')?.click()
    await waitFor(
      () => (one('.w1-todorow.on .w1-todolabel')?.textContent ?? '').includes('今天'),
      2500
    )

    // 每月第 N 个周几：参数行可选第 2 个 + 周二，保存为 monthly-nth:2:2
    const monthlyInput = one('.w1-todoinput')
    setValue(monthlyInput, '每月复盘二')
    await sleep(120)
    monthlyInput.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
    )
    await waitFor(() => taskRow('每月复盘二') !== undefined, 3000)
    await waitFor(() => Boolean(taskRow('每月复盘二')?.querySelector('.w1-todobody')), 2000)
    taskRow('每月复盘二')?.querySelector('.w1-todobody')?.click()
    if (!(await waitFor(() => !!one('.w1-todoedit'), 2000))) {
      taskRow('每月复盘二')?.querySelector('.w1-todobody')?.click()
      await waitFor(() => !!one('.w1-todoedit'), 1500)
    }
    byText('.w1-todoedit .w1-todopriopt', '每月第 N 个')?.click()
    await waitFor(
      () => Boolean(byText('.w1-todoedit .w1-todopriopt', '第 2 个')),
      1500
    )
    byText('.w1-todoedit .w1-todopriopt', '第 2 个')?.click()
    await waitFor(
      () =>
        byText('.w1-todoedit .w1-todopriopt', '第 2 个')?.getAttribute('aria-pressed') === 'true',
      1500
    )
    byText('.w1-todoedit .w1-todopriopt', '周二')?.click()
    await waitFor(
      () => byText('.w1-todoedit .w1-todopriopt', '周二')?.getAttribute('aria-pressed') === 'true',
      1500
    )
    byText('.w1-todoedit .w1-todosave', '保存')?.click()
    const monthlySaved = await waitFor(async () => {
      const list = await window.ws.tasks.list()
      return list.find((task) => task.title === '每月复盘二')?.repeat === 'monthly-nth:2:2'
    }, 3000)
    const monthlyActual =
      (await window.ws.tasks.list()).find((task) => task.title === '每月复盘二')?.repeat ?? 'missing'
    const monthlyBadge = await waitFor(
      () =>
        all('.w1-todorowwrap')
          .find((row) => row.textContent?.includes('每月复盘二'))
          ?.querySelector('.w1-todorepeat')?.textContent === '↻ 每月第 2 个周二',
      3000
    )
    check(
      '每月第 N 个周几可保存并显示标签',
      monthlySaved && monthlyBadge,
      monthlyActual + '|' + monthlyBadge
    )
    byText('.w1-todorow', '今天')?.click()
    await waitFor(
      () => (one('.w1-todorow.on .w1-todolabel')?.textContent ?? '').includes('今天'),
      2500
    )
    await removeRow(all('.w1-todorowwrap').find((item) => item.textContent?.includes('每月复盘二')))`
