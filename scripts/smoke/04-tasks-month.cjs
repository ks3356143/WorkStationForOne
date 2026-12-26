// 冒烟渲染层脚本片段（1325–1604 行）。整体按顺序拼接后一次注入，改动时不要在这里引入反引号或 ${}。
module.exports = `    // 月视图（0.93.0）：42 格周一起始、点日切列表过滤、拖拽改期。
    byText('.w1-planbtn', '月')?.click()
    const monthReady = await waitFor(() => all('.w1-mday').length === 42, 3000)
    check('任务月视图显示 42 格', monthReady, String(all('.w1-mday').length))
    const monthScroller = one('.w1-monthview')
    if (monthScroller) {
      const monthStyle = getComputedStyle(monthScroller)
      monthScroller.scrollTop = monthScroller.scrollHeight
      await waitFor(
        () =>
          monthScroller.scrollTop + monthScroller.clientHeight >= monthScroller.scrollHeight - 1,
        2000
      )
      const lastWeek = all('.w1-mday').slice(-7).map((day) => day.getBoundingClientRect())
      const monthRect = monthScroller.getBoundingClientRect()
      check(
        '月视图独立滚动且末周可见',
        monthStyle.minHeight === '0px' &&
          monthStyle.overflowY === 'auto' &&
          (window.__WS_SMOKE_UI_SIZE__ !== '1180x720' ||
            (monthScroller.scrollHeight > monthScroller.clientHeight &&
              lastWeek.length === 7 &&
              Math.max(...lastWeek.map((rect) => rect.bottom)) <= monthRect.bottom + 1)),
        monthStyle.minHeight + '/' + monthStyle.overflowY + '/' + monthScroller.clientHeight
      )
      monthScroller.scrollTop = 0
    }
    const monthCursorBefore = one('.w1-monthview')?.getAttribute('data-month-cursor') ?? ''
    const spilloverDate = all('.w1-mday.out').at(-1)?.getAttribute('data-month-date') ?? ''
    const spilloverTaskTitle = '跨月返回验证'
    const spilloverInput = one('.w1-todoinput')
    setValue(spilloverInput, spilloverDate + ' ' + spilloverTaskTitle)
    spilloverInput?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
    )
    let spilloverTask
    await waitFor(async () => {
      spilloverTask = (await window.ws.tasks.list()).find(
        (task) => task.title === spilloverTaskTitle
      )
      return Boolean(spilloverTask)
    }, 3000)
    const spilloverReady = await waitFor(
      () => !!one('.w1-mtask[data-task-id="' + spilloverTask.id + '"]'),
      3000
    )
    one('[aria-label="下个月"]')?.click()
    const monthCursorBrowsed = await waitFor(
      () =>
        (one('.w1-monthview')?.getAttribute('data-month-cursor') ?? '') !== monthCursorBefore &&
        !!one('.w1-mtask[data-task-id="' + spilloverTask.id + '"]'),
      2000
    )
    const monthCursorBrowsedValue = one('.w1-monthview')?.getAttribute('data-month-cursor') ?? ''
    const activeMonthView = all('.w1-monthview').at(-1)
    const spilloverChip = [...(activeMonthView?.querySelectorAll('.w1-mtask') ?? [])]
      .filter((chip) => chip.getAttribute('data-task-id') === spilloverTask.id)
      .at(-1)
    spilloverChip?.click()
    const spilloverTitle = document.getElementById('todo-title-' + spilloverTask.id)
    await waitFor(() => Boolean(spilloverTitle) && Boolean(spilloverTitle.value), 3000)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
    const monthCursorReturned = await waitFor(
      () => one('.w1-monthview')?.getAttribute('data-month-cursor') === monthCursorBrowsedValue,
      5000
    )
    await waitFor(() => {
      const active = document.activeElement
      return (
        active?.classList.contains('w1-mtask') &&
        active.getAttribute('data-task-id') === spilloverTask.id &&
        !(active.style.viewTransitionName ?? '')
      )
    }, 2500)
    const monthFocusReturned = (() => {
      const active = document.activeElement
      return (
        active?.classList.contains('w1-mtask') &&
        active.getAttribute('data-task-id') === spilloverTask.id &&
        !(active.style.viewTransitionName ?? '')
      )
    })()
    // 短稳定观察窗：确认返回后的延迟 effect 不再二次抢焦点（条件本身已在上面的 waitFor 满足）。
    await sleep(600)
    const monthReturnDebugChipLate = one('.w1-mtask[data-task-id="' + spilloverTask.id + '"]')
    const monthReturnTaskRecord = (await window.ws.tasks.list()).find(
      (task) => task.id === spilloverTask.id
    )
    const monthReturnDetail =
      'cursorOk=' +
      String(
        (one('.w1-monthview')?.getAttribute('data-month-cursor') ?? '') === monthCursorBrowsedValue
      ) +
      ' · focusOk=' +
      String(
        (() => {
          const active = document.activeElement
          return (
            active?.classList.contains('w1-mtask') &&
            String(active?.getAttribute('data-task-id')) === String(spilloverTask.id) &&
            !(active.style.viewTransitionName ?? '')
          )
        })()
      ) +
      ' · focusParts=' +
      JSON.stringify(
        (() => {
          const active = document.activeElement
          return {
            hasClass: active?.classList.contains('w1-mtask'),
            idMatch: String(active?.getAttribute('data-task-id')) === String(spilloverTask.id),
            vt: active?.style.viewTransitionName ?? ''
          }
        })()
      ) +
      ' · ' +
      monthCursorBrowsedValue +
      ' · ' +
      (one('.w1-monthview')?.getAttribute('data-month-cursor') ?? 'missing') +
      ' · active=' +
      (document.activeElement?.getAttribute('data-task-id') ?? document.activeElement?.className ?? 'body') +
      ' · activeClass=' +
      (document.activeElement?.className ?? '') +
      ' · activeVT=' +
      (document.activeElement?.style.viewTransitionName ?? '') +
      ' · ret=' +
      (one('.w1-monthview')?.getAttribute('data-return-task') ?? 'none') +
      ' · focusId=' +
      (one('.w1-monthview')?.getAttribute('data-return-focus-task') ?? 'none') +
      ' · src=' +
      (one('.w1-todos')?.getAttribute('data-return-source') ?? 'none') +
      ' · srcMode=' +
      (one('.w1-todos')?.getAttribute('data-return-mode') ?? 'none') +
      ' · views=' +
      JSON.stringify(all('.w1-monthview').map((view) => ({ cursor: view.getAttribute('data-month-cursor'), ret: view.getAttribute('data-return-task'), display: getComputedStyle(view).display }))) +
      ' · chip=' +
      (monthReturnDebugChipLate ? monthReturnDebugChipLate.outerHTML.slice(0, 140) : 'missing') +
      ' · task=' +
      JSON.stringify({
        plannedFor: monthReturnTaskRecord?.plannedFor,
        dueDate: monthReturnTaskRecord?.dueDate,
        done: monthReturnTaskRecord?.done,
        deletedAt: monthReturnTaskRecord?.deletedAt
      })
    const monthCursorOk =
      (one('.w1-monthview')?.getAttribute('data-month-cursor') ?? '') === monthCursorBrowsedValue
    const monthFocusOk = (() => {
      const active = document.activeElement
      const returnedTaskId = one('.w1-monthview')?.getAttribute('data-return-task') ?? ''
      return (
        Boolean(returnedTaskId) &&
        active?.classList.contains('w1-mtask') &&
        String(active.getAttribute('data-task-id')) === String(returnedTaskId) &&
        !(active.style.viewTransitionName ?? '')
      )
    })()
    check(
      '浏览他月后从跨月补位任务返回仍恢复浏览月游标并聚焦',
      monthCursorOk && monthFocusOk,
      monthReturnDetail
    )
    one('.w1-mtask[data-task-id="' + spilloverTask.id + '"]')?.click()
    await waitFor(() => !!one('.w1-todoedit'), 2000)
    byText('.w1-todoedit .w1-tododelete', '删除')?.click()
    byText('.w1-todoedit .w1-tododelete', '再次点击确认删除')?.click()
    await waitFor(() => !one('.w1-todoedit'), 2000)
    byText('.w1-planbtn', '月')?.click()
    await waitFor(() => all('.w1-mday').length === 42, 2000)
    const monthFirst = one('.w1-mday')?.getAttribute('data-month-date') ?? ''
    check('月视图周一起始', new Date(monthFirst).getDay() === 1, monthFirst)
    const monthDayWithTask = all('.w1-mday').find((el) => el.querySelector('.w1-mtask'))
    monthDayWithTask?.querySelector('.w1-mdaynum')?.click()
    const dayFiltered = await waitFor(
      () => (one('.w1-threebar')?.textContent ?? '').includes('的任务'),
      2500
    )
    check(
      '月视图点日切列表并过滤',
      dayFiltered && activeNav() === '任务',
      one('.w1-threebar')?.textContent ?? 'missing'
    )
    byText('.w1-threebar button', '清除')?.click()
    await waitFor(() => !(one('.w1-threebar')?.textContent ?? '').includes('的任务'), 2000)
    byText('.w1-planbtn', '月')?.click()
    await waitFor(() => all('.w1-mday').length === 42, 2000)
    const monthDragChip = one('.w1-mtask')
    const monthDragId = monthDragChip?.getAttribute('data-task-id') ?? ''
    const monthDragTask = (await window.ws.tasks.list()).find((item) => item.id === monthDragId)
    const monthTarget = all('.w1-mday').find(
      (el) =>
        !el.classList.contains('out') &&
        el.getAttribute('data-month-date') !== monthDragTask?.plannedFor &&
        el.querySelectorAll('.w1-mtask').length < 2
    )
    const monthTargetDate = monthTarget?.getAttribute('data-month-date') ?? ''
    const monthTransfer = new DataTransfer()
    monthDragChip?.dispatchEvent(new DragEvent('dragstart', { dataTransfer: monthTransfer, bubbles: true }))
    monthTarget?.dispatchEvent(new DragEvent('dragover', { dataTransfer: monthTransfer, bubbles: true }))
    monthTarget?.dispatchEvent(new DragEvent('drop', { dataTransfer: monthTransfer, bubbles: true }))
    const monthDragged = await waitFor(async () => {
      const tasks = await window.ws.tasks.list()
      return tasks.find((item) => item.id === monthDragId)?.plannedFor === monthTargetDate
    }, 3000)
    check('月视图拖拽改期', monthDragged, monthDragId + ' → ' + monthTargetDate)
    byText('.w1-planbtn', '列表')?.click()
    await waitFor(() => (one('.w1-planbtn.on')?.textContent ?? '').includes('列表'), 2000)
    byText('.w1-planbtn', '月')?.click()
    await waitFor(() => all('.w1-mday').length === 42, 2000)
    await waitFor(() => all('.w1-mtask').length > 0, 2500)
    const activeMonthViewSave = all('.w1-monthview').at(-1)
    const monthSaveChip =
      [...(activeMonthViewSave?.querySelectorAll('.w1-mtask') ?? [])].find(
        (chip) =>
          chip.getAttribute('data-task-id') !== monthDragId &&
          (chip.textContent ?? '').trim().length > 0
      ) ?? [...(activeMonthViewSave?.querySelectorAll('.w1-mtask') ?? [])][0]
    const monthSaveId = monthSaveChip?.getAttribute('data-task-id') ?? ''
    monthSaveChip?.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, view: window })
    )
    await waitFor(() => Boolean(document.getElementById('todo-title-' + monthSaveId)), 1000)
    if (!document.getElementById('todo-title-' + monthSaveId) && monthSaveChip) {
      monthSaveChip.focus()
      monthSaveChip.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
      )
    }
    const monthTitleInput = all('[id="todo-title-' + monthSaveId + '"]').at(-1)
    await waitFor(() => Boolean(monthTitleInput), 3000)
    if (monthTitleInput) {
      setValue(monthTitleInput, monthSaveChip?.textContent?.trim() || '月视图保存验证')
    }
    await waitFor(
      () => monthTitleInput?.closest('.w1-todoedit')?.querySelector('.w1-todosave')?.disabled === false,
      1500
    )
    const monthSaveDebug = {
      title: monthTitleInput?.value ?? '',
      disabled: monthTitleInput?.closest('.w1-todoedit')?.querySelector('.w1-todosave')?.disabled
    }
    monthTitleInput?.closest('.w1-todoedit')?.requestSubmit()
    const monthReturned = await waitFor(() => all('.w1-mday').length === 42, 5000)
    await waitFor(() => {
      const active = document.activeElement
      return (
        active?.classList.contains('w1-mtask') &&
        String(active.getAttribute('data-task-id')) === String(monthSaveId) &&
        !(active.style.viewTransitionName ?? '')
      )
    }, 2500)
    const monthSaveFocused = (() => {
      const active = document.activeElement
      return (
        active?.classList.contains('w1-mtask') &&
        String(active.getAttribute('data-task-id')) === String(monthSaveId) &&
        !(active.style.viewTransitionName ?? '')
      )
    })()
    const monthReturnChip = one('.w1-mtask[data-task-id="' + monthSaveId + '"]')
    const monthSavedTask = (await window.ws.tasks.list()).find((task) => task.id === monthSaveId)
    check(
      '月任务保存后共享元素返回原 chip 并聚焦',
      monthReturned && monthSaveFocused && !(monthReturnChip?.style.viewTransitionName ?? ''),
      monthSaveId +
        ' · save=' +
        JSON.stringify(monthSaveDebug) +
        ' · planned=' +
        (monthSavedTask?.plannedFor ?? 'null') +
        ' · mode=' +
        (one('.w1-planbtn.on')?.textContent ?? 'none') +
        ' · active=' +
        (document.activeElement?.getAttribute('data-task-id') ?? document.activeElement?.className ?? 'body') +
        ' · activeClass=' +
        (document.activeElement?.className ?? '') +
        ' · activeVT=' +
        (document.activeElement?.style.viewTransitionName ?? '') +
        ' · ret=' +
        (one('.w1-monthview')?.getAttribute('data-return-task') ?? 'none') +
        ' · src=' +
        (one('.w1-todos')?.getAttribute('data-return-source') ?? 'none') +
        ' · srcMode=' +
        (one('.w1-todos')?.getAttribute('data-return-mode') ?? 'none') +
        ' · views=' +
        JSON.stringify(all('.w1-monthview').map((view) => ({ cursor: view.getAttribute('data-month-cursor'), ret: view.getAttribute('data-return-task'), display: getComputedStyle(view).display }))) +
        ' · chip=' +
        (monthReturnChip ? monthReturnChip.outerHTML.slice(0, 140) : 'missing')
    )
    byText('.w1-planbtn', '列表')?.click()
    await waitFor(() => (one('.w1-planbtn.on')?.textContent ?? '').includes('列表'), 2000)

    await navTo('Agent')
    check('导航切换到 Agent', activeNav() === 'Agent', activeNav())
    check('Agent 工作区出现', !!one('.w1-agent') && !!one('.w1-dock') && !!one('.w1-rail'))
    check('切换后今日看板隐藏', !one('.w1-main'))
    check(
      'Agent 初始为空态',
      !!one('.w1-agentempty') && all('.w1-sess').length === 0,
      String(all('.w1-sess').length)
    )`
