// 冒烟渲染层脚本片段（3116–3248 行）。整体按顺序拼接后一次注入，改动时不要在这里引入反引号或 ${}。
module.exports = `    // 完成动作要落库再重渲染，固定 sleep 会抢跑成旧计数
    await waitFor(() => all('.w1-task.done').length === doneBefore + 1, 2500)
    check(
      '勾选任务后完成数 +1',
      all('.w1-task.done').length === doneBefore + 1,
      doneBefore + ' -> ' + all('.w1-task.done').length
    )
    check(
      '任务进度同步',
      (one('.w1-tprog b')?.textContent ?? '').includes(doneBefore + 1 + ' / '),
      one('.w1-tprog b')?.textContent ?? ''
    )

    byText('.w1-filter', '已完成')?.click()
    const filteredDone = await waitFor(
      () => all('.w1-task').length === doneBefore + 1,
      2000
    )
    check(
      '筛选已完成',
      filteredDone,
      all('.w1-task').length + '（期望 ' + (doneBefore + 1) + '）'
    )
    byText('.w1-filter', '全部')?.click()
    await waitFor(
      () => all('.w1-task').length > all('.w1-task.done').length,
      2000
    )
    check(
      '筛选恢复全部',
      all('.w1-task').length > all('.w1-task.done').length &&
        all('.w1-task.done').length === doneBefore + 1,
      String(all('.w1-task').length)
    )

    // 完成动作放在今日卡计数断言之后，避免改变看板基线
    one('.w1-st-reminders')?.click()
    await waitFor(() => Boolean(one('.w1-remindersheet')), 2000)
    const reminderDoneRow = all('.w1-reminderrow')[0]
    const reminderDoneTitle =
      reminderDoneRow?.querySelector('.w1-reminderrowmain b')?.textContent ?? ''
    reminderDoneRow?.querySelector('.w1-reminderact')?.click()
    const reminderDone = await waitFor(async () => {
      const tasks = await window.ws.tasks.list()
      return tasks.some((task) => task.title === reminderDoneTitle && task.done)
    }, 3000)
    check('提醒中心可直接完成任务', reminderDone, reminderDoneTitle)
    one('.w1-reminderclose')?.click()
    await waitFor(() => !one('.w1-remindersheet'), 2000)

    // 子任务：父任务行显示进度，勾选后更新，删父任务连带清理
    await navTo('任务')
    await waitFor(() => Boolean(one('.w1-todoinput')), 3000)
    const topBefore = (await window.ws.tasks.list()).filter((task) => !task.parentId).length
    const subParent = one('.w1-todoinput')
    setValue(subParent, '整理季度复盘')
    await sleep(120)
    subParent.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
    )
    const subParentFound = await waitFor(
      () => all('.w1-todorowwrap').some((row) => row.textContent?.includes('整理季度复盘')),
      3000
    )
    // 新任务带 View Transition；过渡遮罩会吞掉紧跟着的点击，按 aria-expanded 重试
    const openSubtaskDetail = async () => {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const body = all('.w1-todorowwrap')
          .find((row) => row.textContent?.includes('整理季度复盘'))
          ?.querySelector('.w1-todobody')
        if (!body) {
          await sleep(300)
          continue
        }
        if (body.getAttribute('aria-expanded') !== 'true') body.click()
        if (await waitFor(() => Boolean(one('.w1-todosubadd input')), 1000)) return true
      }
      return false
    }
    const subInputOpen = await openSubtaskDetail()
    const subInput = one('.w1-todosubadd input')
    check(
      '详情里有子任务输入框',
      subParentFound && subInputOpen && Boolean(subInput),
      subParentFound ? (subInputOpen ? 'open' : 'detail missing') : 'row missing'
    )
    if (!subInput) throw new Error('子任务输入框未出现')
    for (const title of ['收集数据', '写结论']) {
      setValue(subInput, title)
      await sleep(80)
      subInput.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
      )
      await waitFor(() => all('.w1-todosubrow').length === (title === '收集数据' ? 1 : 2), 2500)
    }
    check(
      '子任务出现在详情里',
      all('.w1-todosubrow').length === 2,
      String(all('.w1-todosubrow').length)
    )
    one('.w1-todosubrow .w1-todocb')?.click()
    const subBadgeOf = () =>
      all('.w1-todorowwrap')
        .find((row) => row.textContent?.includes('整理季度复盘'))
        ?.querySelector('.w1-todosubcount')?.textContent
    await waitFor(() => subBadgeOf() === '1/2', 2500)
    const subBadge = subBadgeOf()
    check('父任务行显示 1/2 进度', subBadge === '1/2', subBadge ?? 'missing')
    const subCounts = await window.ws.tasks.list()
    check(
      '子任务不进入清单计数',
      subCounts.filter((task) => !task.parentId).length === topBefore + 1,
      topBefore + ' -> ' + subCounts.filter((task) => !task.parentId).length
    )
    // 删掉父任务：子任务应一起软删
    byText('.w1-todoedit .w1-tododelete', '删除任务')?.click()
    await waitFor(
      () => byText('.w1-todoedit .w1-tododelete', '再次点击确认删除') !== undefined,
      1500
    )
    byText('.w1-todoedit .w1-tododelete', '再次点击确认删除')?.click()
    await waitFor(async () => {
      const rows = await window.ws.tasks.list()
      return !rows.some((task) => task.parentId)
    }, 3000)
    const afterDelete = await window.ws.tasks.list()
    check(
      '删除父任务后子任务一并移除',
      !afterDelete.some((task) => task.parentId),
      String(afterDelete.filter((task) => task.parentId).length)
    )
`
