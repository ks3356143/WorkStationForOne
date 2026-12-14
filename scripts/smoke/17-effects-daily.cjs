// 冒烟渲染层脚本片段（6288–6831 行）。整体按顺序拼接后一次注入，改动时不要在这里引入反引号或 ${}。
module.exports = `    // v0.64.0 交互与样式特效：真实 DOM 上验证聚光坐标、状态流光、波纹与动效总闸
    document.querySelector('[aria-label="新建 Claude 会话"]')?.click()
    await waitFor(() => Boolean(one('.w1-aworkspacegate')), 2000)
    one('.w1-aworkspacegate .w1-pb')?.click()
    const effectsComposerReady = await waitFor(
      () => one('#composer-input')?.disabled === false,
      3000
    )
    check('特效用例新会话就绪', effectsComposerReady, '')
    const composer = one('#composer-input')
    if (composer) {
      setValue(composer, '运行流光')
      await sleep(80)
      composer.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
      )
      const runningBeam = await waitFor(
        () => Boolean(one('.w1-sess.run .w1-beamlayer')),
        5000
      )
      check('运行中会话显示流光层', runningBeam, one('.w1-sess.run')?.className ?? 'missing')
      await waitFor(() => !one('.w1-sess.run'), 8000)
      await waitFor(() => one('#composer-input')?.disabled === false, 3000)

      setValue(one('#composer-input'), '需要审批')
      await sleep(80)
      one('#composer-input')?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
      )
      const approvalBeam = await waitFor(
        () => Boolean(one('.w1-perm .w1-beamlayer')),
        6000
      )
      check('审批卡显示流光层', approvalBeam, one('.w1-perm')?.className ?? 'missing')
      const approvalLayer = one('.w1-perm .w1-beamlayer')
      const shell = one('.w1')
      if (approvalLayer && shell) {
        shell.classList.add('motion-off')
        const beamHidden = getComputedStyle(approvalLayer).display === 'none'
        shell.classList.remove('motion-off')
        check('动效总闸关闭流光', beamHidden, getComputedStyle(approvalLayer).display)
      } else {
        check('动效总闸关闭流光', false, '找不到审批流光层')
      }
      const denyButton = [...(one('.w1-perm')?.querySelectorAll('button') ?? [])].find((button) =>
        (button.textContent ?? '').includes('拒绝')
      )
      denyButton?.click()
      await waitFor(() => !one('.w1-perm'), 3000)

      const fleetText = one('.w1-st-fleet')?.textContent ?? ''
      check('舰队计数由滚动数字渲染', /^舰队\\s*\\d+$/.test(fleetText.trim()), fleetText)

      const goToView = (label) =>
        [...document.querySelectorAll('.w1-navitem')]
          .find((node) => node.querySelector('.w1-navtext b')?.textContent?.trim() === label)
          ?.click()
      goToView('今日')
      await waitFor(() => Boolean(one('[data-spotlight]')), 2500)
      const spotHost = one('[data-spotlight]')
      const spotLayer = spotHost?.querySelector('.w1-spot')
      const spotBox = spotHost?.getBoundingClientRect()
      // 聚光写入走 requestAnimationFrame；冒烟窗口透明非激活，Chromium 判定不可见时会暂停 rAF，
      // 所以重试几次派发，直到变量真的写进去。
      let spotMoved = false
      for (let attempt = 0; attempt < 4 && !spotMoved; attempt++) {
        spotHost?.dispatchEvent(
          new PointerEvent('pointerover', {
            bubbles: true,
            clientX: (spotBox?.left ?? 0) + 40,
            clientY: (spotBox?.top ?? 0) + 30
          })
        )
        document.dispatchEvent(
          new PointerEvent('pointermove', {
            bubbles: true,
            clientX: (spotBox?.left ?? 0) + 52,
            clientY: (spotBox?.top ?? 0) + 44
          })
        )
        spotMoved = await waitFor(
          () => (spotHost?.style.getPropertyValue('--spot-x') ?? '').endsWith('px'),
          800
        )
      }
      check(
        '卡片聚光写入指针坐标',
        spotMoved && Boolean(spotLayer),
        spotHost?.style.getPropertyValue('--spot-x') ?? 'missing'
      )
      const spotWidth = spotLayer?.getBoundingClientRect().width ?? 0
      check(
        '聚光层与卡片同尺寸',
        Math.abs(spotWidth - (spotBox?.width ?? 0)) <= 2,
        String(Math.round(spotWidth)) + '/' + String(Math.round(spotBox?.width ?? 0))
      )

      navTo('任务')
      await waitFor(() => Boolean(one('.w1-todoinput')), 2500)
      const quickInput = one('.w1-todoinput')
      if (quickInput) {
        setValue(quickInput, '波纹冒烟')
        await waitFor(() => one('.w1-todoadd')?.disabled === false, 1500)
        const addButton = one('.w1-todoadd')
        const addRect = addButton?.getBoundingClientRect()
        addButton?.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            clientX: (addRect?.left ?? 0) + 8,
            clientY: (addRect?.top ?? 0) + 8
          })
        )
        const rippleShown = await waitFor(
          () => Boolean(one('.w1-todoadd .w1-ripple')),
          1200
        )
        check(
          '主按钮按下生成水波纹',
          rippleShown && getComputedStyle(addButton).overflow === 'hidden',
          addButton ? getComputedStyle(addButton).overflow : 'missing'
        )
        setValue(quickInput, '')
      }
    }

    // 今日收尾：真实打开面板、顺延一条任务并生成复盘笔记
    await navTo('任务')
    await waitFor(() => Boolean(one('.w1-todoinput')), 3000)
    const reviewSearch = one('.w1-todosearch input')
    if (reviewSearch?.value) setValue(reviewSearch, '')
    await taskScopeTo('全部任务')
    const reviewSeedInput = one('.w1-todoinput')
    setValue(reviewSeedInput, '今天 收尾冒烟任务')
    await waitFor(() => one('.w1-todoadd')?.disabled === false, 1500)
    reviewSeedInput?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
    )
    await waitFor(() => taskRow('收尾冒烟任务') !== undefined, 3000)
    await navTo('今日')
    await waitFor(() => Boolean(byText('.w1-acts .w1-btn', '今日收尾')), 2500)
    const reviewButton = byText('.w1-acts .w1-btn', '今日收尾')
    reviewButton?.click()
    const reviewOpened = await waitFor(() => Boolean(one('.w1-dreview')), 2500)
    check('今日收尾面板可打开', reviewOpened, reviewOpened ? 'ok' : 'missing')
    const reviewFocused = await waitFor(() => document.activeElement === one('.w1-dreview'), 1200)
    check('收尾面板打开后焦点在对话框', reviewFocused, document.activeElement?.className ?? '')
    if (window.__WS_SMOKE_REVIEW_SHOT__) {
      if (window.__WS_SMOKE_REVIEW_THEME__ === 'light') {
        document.documentElement.dataset.theme = 'light'
        localStorage.setItem('workstation.theme', 'light')
        await sleep(400)
      }
      console.log('SMOKE_REVIEW_SHOT')
      await sleep(1200)
    }
    const reviewRows = all('.w1-dreviewopen')
    const reviewTaskRow = reviewRows.find((row) => row.textContent?.includes('收尾冒烟任务'))
    const openStat = all('.w1-dreviewstat').find(
      (el) => el.querySelector('span')?.textContent?.trim() === '未完成'
    )
    check(
      '收尾未完成统计与列表一致',
      Boolean(openStat) &&
        Number(openStat.querySelector('b')?.textContent) === reviewRows.length &&
        Boolean(reviewTaskRow),
      String(reviewRows.length) + ' | ' + (openStat?.textContent ?? '')
    )
    check(
      '收尾显示原因、习惯与学习',
      reviewTaskRow?.querySelector('.w1-dreviewbadge')?.textContent?.trim() === '今天到期' &&
        all('.w1-dreviewhabit').length > 0 &&
        (one('.w1-dreviewbody')?.textContent?.includes('学习') ?? false),
      reviewTaskRow?.querySelector('.w1-dreviewbadge')?.textContent ?? 'missing'
    )
    for (const row of reviewRows) {
      if (row === reviewTaskRow) continue
      const box = row.querySelector('input[type="checkbox"]')
      if (box?.checked) box.click()
    }
    await waitFor(
      () => Boolean(byText('.w1-dreviewactions .w1-btn', '顺延 1 项到明天')),
      1200
    )
    byText('.w1-dreviewactions .w1-btn', '顺延 1 项到明天')?.click()
    await waitFor(
      () => (byText('.w1-dreviewopen', '收尾冒烟任务')?.textContent ?? '').includes('已顺延'),
      2000
    )
    const tomorrowKey = (() => {
      const d = new Date()
      d.setDate(d.getDate() + 1)
      const pad = (n) => String(n).padStart(2, '0')
      return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
    })()
    const carriedTask = await (async () => {
      let target = null
      await waitFor(async () => {
        target = (await window.ws.tasks.list()).find(
          (task) => task.title === '收尾冒烟任务'
        )
        return target?.dueDate === tomorrowKey && target?.plannedFor === tomorrowKey
      }, 3000)
      return target
    })()
    check(
      '收尾顺延写入明天的计划与截止',
      carriedTask?.dueDate === tomorrowKey && carriedTask?.plannedFor === tomorrowKey,
      String(carriedTask?.dueDate) + ' | ' + String(carriedTask?.plannedFor)
    )
    byText('.w1-dreviewactions .w1-btn', '存为复盘笔记')?.click()
    const reviewClosed = await waitFor(() => !one('.w1-dreview'), 2500)
    const reviewNoteSaved = await waitFor(async () => {
      const page = await window.ws.notes.page(0, 50, '复盘')
      return page.items.some((note) => note.text.includes('收尾冒烟任务'))
    }, 3000)
    const reviewNote = reviewNoteSaved
      ? (await window.ws.notes.page(0, 50, '复盘')).items.find((note) =>
          note.text.includes('收尾冒烟任务')
        )
      : undefined
    check(
      '复盘笔记落库并带顺延标记',
      reviewClosed &&
        Boolean(reviewNote) &&
        reviewNote.tag === '复盘' &&
        reviewNote.text.includes('收尾冒烟任务（今天到期 · 顺延到明天）'),
      reviewNote ? reviewNote.text.split('\\n')[0] : 'missing'
    )
    const focusBack = await waitFor(() => document.activeElement === reviewButton, 2500)
    check('收尾关闭后焦点回到入口', focusBack, document.activeElement?.textContent ?? '')
    reviewButton?.click()
    await waitFor(() => Boolean(one('.w1-dreview')), 2000)
    one('.w1-dreview')?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })
    )
    const reviewEscClosed = await waitFor(() => !one('.w1-dreview'), 2000)
    check('收尾面板 Esc 可关闭', reviewEscClosed, String(reviewEscClosed))

    await navTo('任务')
    await waitFor(() => Boolean(one('.w1-todoinput')), 3000)
    const weekSeedSearch = one('.w1-todosearch input')
    if (weekSeedSearch?.value) setValue(weekSeedSearch, '')
    await taskScopeTo('全部任务')
    const weekSeedInput = one('.w1-todoinput')
    setValue(weekSeedInput, '今天 周回顾顺延任务')
    await waitFor(() => one('.w1-todoadd')?.disabled === false, 1500)
    weekSeedInput?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
    )
    await waitFor(() => taskRow('周回顾顺延任务') !== undefined, 3000)
    await navTo('今日')
    await waitFor(() => Boolean(byText('.w1-acts .w1-btn', '本周')), 2500)

    const weekButton = one('.w1-acts button[aria-label="打开本周回顾"]')
    check('今日页有本周回顾入口', Boolean(weekButton))
    weekButton?.click()
    const weeklyOpened = await waitFor(() => Boolean(one('.w1-wreview')), 2500)
    check('本周回顾面板可打开', weeklyOpened, weeklyOpened ? 'ok' : 'missing')
    const weeklyFocused = await waitFor(() => document.activeElement === one('.w1-wreview'), 1200)
    check('本周回顾焦点在对话框', weeklyFocused, document.activeElement?.className ?? '')
    const weekRange = () => one('.w1-wreview .w1-dreviewintro h2')?.textContent ?? ''
    const weekRangeBefore = weekRange()
    const weekRangeParts = weekRangeBefore.split(' – ')
    const rangeLeft = weekRangeParts[0]?.split('.') ?? []
    const rangeRight = weekRangeParts[1]?.split('.') ?? []
    const validWeekRange =
      weekRangeParts.length === 2 &&
      rangeLeft.length === 3 &&
      rangeRight.length === 2 &&
      rangeLeft[0]?.length === 4 &&
      rangeLeft[1]?.length === 2 &&
      rangeLeft[2]?.length === 2 &&
      rangeRight[0]?.length === 2 &&
      rangeRight[1]?.length === 2 &&
      [...rangeLeft, ...rangeRight].every((part) => Number.isInteger(Number(part)))
    check('本周回顾显示周区间', validWeekRange, weekRangeBefore || 'missing')
    const weeklyReady = await waitFor(
      () => one('.w1-wreview .w1-btn.pri')?.disabled === false,
      3500
    )
    check('本周回顾数据就绪', weeklyReady, one('.w1-wreview .w1-btn.pri')?.textContent ?? '')
    check(
      '本周回顾有每日、习惯、学习与 Agent',
      all('.w1-wreviewday').length === 7 &&
        (one('.w1-wreview')?.textContent ?? '').includes('每日完成') &&
        (one('.w1-wreview')?.textContent ?? '').includes('学习') &&
        (one('.w1-wreview')?.textContent ?? '').includes('Agent'),
      String(all('.w1-wreviewday').length)
    )
    if (window.__WS_SMOKE_WEEKLY_SHOT__) {
      const previousTheme = document.documentElement.dataset.theme
      const previousStoredTheme = localStorage.getItem('workstation.theme')
      if (window.__WS_SMOKE_WEEKLY_THEME__ === 'light') {
        document.documentElement.dataset.theme = 'light'
        localStorage.setItem('workstation.theme', 'light')
        await sleep(400)
      }
      const weeklyBody = one('.w1-wreview .w1-dreviewbody')
      if (weeklyBody) weeklyBody.scrollTop = 0
      const weeklyOpenSection = all('.w1-wreview .w1-dreviewsection').find(
        (section) =>
          section.querySelector('.w1-dreviewsechead b')?.textContent?.trim() === '未完成'
      )
      weeklyOpenSection?.scrollIntoView({ block: 'center' })
      await sleep(200)
      console.log('SMOKE_WEEKLY_SHOT')
      await sleep(1200)
      if (window.__WS_SMOKE_WEEKLY_THEME__ === 'light') {
        if (previousTheme) document.documentElement.dataset.theme = previousTheme
        else document.documentElement.removeAttribute('data-theme')
        if (previousStoredTheme === null) localStorage.removeItem('workstation.theme')
        else localStorage.setItem('workstation.theme', previousStoredTheme)
        await sleep(300)
      }
    }
    const weeklyRows = all('.w1-wreview .w1-dreviewopen')
    const weeklyCarryRow = weeklyRows.find((row) => row.textContent?.includes('周回顾顺延任务'))
    check(
      '本周回顾未完成项可勾选',
      Boolean(weeklyCarryRow) &&
        Boolean(weeklyCarryRow?.querySelector('input[type="checkbox"]')),
      String(weeklyRows.length) + ' | ' + (weeklyCarryRow?.textContent ?? 'missing')
    )
    for (const row of weeklyRows) {
      if (row === weeklyCarryRow) continue
      const box = row.querySelector('input[type="checkbox"]')
      if (box?.checked) box.click()
    }
    const carryButtonShown = await waitFor(
      () => Boolean(byText('.w1-wreview .w1-dreviewactions .w1-btn', '顺延 1 项到下周')),
      1500
    )
    byText('.w1-wreview .w1-dreviewactions .w1-btn', '顺延 1 项到下周')?.click()
    const weeklyCarriedMark = await waitFor(
      () => (byText('.w1-wreview .w1-dreviewopen', '周回顾顺延任务')?.textContent ?? '').includes('已顺延'),
      2000
    )
    check(
      '本周回顾顺延后显示已顺延',
      carryButtonShown && weeklyCarriedMark,
      String(carryButtonShown) + ' | ' + String(weeklyCarriedMark)
    )
    const nextWeekMondayKey = (() => {
      const d = new Date()
      d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + 7)
      const pad = (n) => String(n).padStart(2, '0')
      return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
    })()
    const weeklyCarriedTask = await (async () => {
      let target = null
      await waitFor(async () => {
        target = (await window.ws.tasks.list()).find(
          (task) => task.title === '周回顾顺延任务'
        )
        return target?.dueDate === nextWeekMondayKey && target?.plannedFor === nextWeekMondayKey
      }, 3000)
      return target
    })()
    check(
      '本周回顾顺延写入下周一',
      weeklyCarriedTask?.dueDate === nextWeekMondayKey &&
        weeklyCarriedTask?.plannedFor === nextWeekMondayKey,
      String(weeklyCarriedTask?.dueDate) + ' | ' + String(weeklyCarriedTask?.plannedFor)
    )
    byText('.w1-wreviewnav button', '上一周')?.click()
    const previousWeekOpen = await waitFor(
      () => byText('.w1-wreviewnav button', '回到本周') !== undefined,
      1500
    )
    const previousWeekReadonly = await waitFor(
      () =>
        all('.w1-wreview .w1-dreviewopen').length === 0 &&
        byText('.w1-wreview .w1-dreviewactions .w1-btn', '顺延') === undefined,
      1500
    )
    const weekRangePrevious = weekRange()
    check(
      '本周回顾可切到上一周',
      previousWeekOpen && weekRangePrevious !== weekRangeBefore,
      weekRangeBefore + ' -> ' + weekRangePrevious
    )
    check(
      '上一周未完成只读不可顺延',
      previousWeekReadonly,
      String(all('.w1-wreview .w1-dreviewopen').length)
    )
    byText('.w1-wreviewnav button', '回到本周')?.click()
    const weekBack = await waitFor(() => weekRange() === weekRangeBefore, 1500)
    check('本周回顾可回到本周', weekBack, weekRange())
    byText('.w1-wreview .w1-btn.pri', '存为本周复盘')?.click()
    const weeklyClosed = await waitFor(() => !one('.w1-wreview'), 2500)
    const weeklyNoteSaved = await waitFor(async () => {
      const page = await window.ws.notes.page(0, 50, '复盘')
      return page.items.some((note) => note.text.includes('本周回顾'))
    }, 3000)
    const weeklyNote = weeklyNoteSaved
      ? (await window.ws.notes.page(0, 50, '复盘')).items.find((note) =>
          note.text.includes('本周回顾')
        )
      : undefined
    check(
      '本周复盘笔记落库',
      weeklyClosed &&
        Boolean(weeklyNote) &&
        weeklyNote.tag === '复盘' &&
        weeklyNote.text.includes('每日完成') &&
        weeklyNote.text.includes('周回顾顺延任务（本周到期 · 顺延到下周）'),
      weeklyNote ? weeklyNote.text.split('\\n')[0] : 'missing'
    )
    const weekFocusBack = await waitFor(() => document.activeElement === weekButton, 2500)
    check('本周回顾关闭后焦点回到入口', weekFocusBack, document.activeElement?.textContent ?? '')
    weekButton?.click()
    await waitFor(() => Boolean(one('.w1-wreview')), 2000)
    one('.w1-wreview')?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })
    )
    const weekEscClosed = await waitFor(() => !one('.w1-wreview'), 2000)
    check('本周回顾 Esc 可关闭', weekEscClosed, String(weekEscClosed))

    await navTo('任务')
    byText('.w1-todorow', '收集箱')?.click()
    await waitFor(() => (one('.w1-todorow.on')?.textContent ?? '').includes('收集箱'), 2000)
    const addInboxFixture = async (title) => {
      const input = one('.w1-todoinput')
      setValue(input, title)
      await sleep(80)
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
      )
      return waitFor(
        async () => (await window.ws.tasks.list()).some((task) => task.title === title),
        2500
      )
    }
    const saveFixture = await addInboxFixture('整理保存任务')
    const deleteFixture = await addInboxFixture('整理删除任务')
    const triageEntryReady = await waitFor(() => Boolean(one('.w1-todointriage')), 2000)
    const triageEntry = one('.w1-todointriage')
    check('收集箱有整理入口', triageEntryReady, Boolean(saveFixture && deleteFixture))
    triageEntry?.click()
    const triageOpen = await waitFor(() => Boolean(one('.w1-triage')), 2500)
    check('收件箱整理面板可打开', triageOpen)
    const triageFocused = await waitFor(() => document.activeElement === one('.w1-triage'), 1200)
    check('整理面板焦点在对话框', triageFocused, document.activeElement?.className ?? '')
    check(
      '整理队列从最新收集任务开始',
      one('.w1-triagetitle')?.textContent === '整理删除任务',
      one('.w1-triagetitle')?.textContent ?? 'missing'
    )
    check(
      '整理显示进度',
      (one('.w1-triageprogress')?.textContent ?? '').includes('第') &&
        /1\\s*\\/\\s*\\d+/.test(one('.w1-triageprogress')?.textContent ?? ''),
      one('.w1-triageprogress')?.textContent ?? ''
    )
    one('.w1-triageactions .w1-tododelete')?.click()
    await waitFor(
      () =>
        (one('.w1-triageactions .w1-tododelete')?.textContent ?? '').includes('再次点击确认删除'),
      2000
    )
    check(
      '整理删除需要二次确认',
      (one('.w1-triageactions .w1-tododelete')?.textContent ?? '').includes('再次点击确认删除'),
      one('.w1-triageactions .w1-tododelete')?.textContent ?? ''
    )
    check(
      '整理删除确认使用同一按钮节点',
      one('.w1-triageactions .w1-tododelete')?.getAttribute('data-morph-state') === 'confirm'
    )
    one('.w1-triageactions .w1-tododelete')?.click()
    const triageDeleted = await waitFor(async () => {
      const list = await window.ws.tasks.list()
      return !list.some((task) => task.title === '整理删除任务')
    }, 3000)
    check('整理删除任务落库', triageDeleted)
    const triageNext = await waitFor(
      () => one('.w1-triagetitle')?.textContent === '整理保存任务',
      2000
    )
    check('整理删除后进入下一条', triageNext, one('.w1-triagetitle')?.textContent ?? 'missing')
    setValue(one('#triage-list'), '工作')
    byText('.w1-triagecard .w1-tododatequick button', '明天')?.click()
    byText('.w1-triagecard .w1-todopriopt', '高')?.click()
    const triageTomorrow = (() => {
      const d = new Date()
      d.setDate(d.getDate() + 1)
      const pad = (n) => String(n).padStart(2, '0')
      return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
    })()
    const triageSaveReady = await waitFor(
      () => byText('.w1-triageactions .w1-pb.pri', '保存并下一条') !== undefined,
      1500
    )
    check('整理字段改动可保存', triageSaveReady)
    one('#triage-list')?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })
    )
    const triageComboClosed = await waitFor(() => !one('.w1-pop'), 1200)
    check('整理清单下拉 Esc 可关闭', triageComboClosed)
    if (window.__WS_SMOKE_TRIAGE_SHOT__) {
      const previousTheme = document.documentElement.dataset.theme
      const previousStoredTheme = localStorage.getItem('workstation.theme')
      if (window.__WS_SMOKE_TRIAGE_THEME__ === 'light') {
        document.documentElement.dataset.theme = 'light'
        localStorage.setItem('workstation.theme', 'light')
        await sleep(400)
      }
      console.log('SMOKE_TRIAGE_SHOT')
      await sleep(1200)
      if (window.__WS_SMOKE_TRIAGE_THEME__ === 'light') {
        if (previousTheme) document.documentElement.dataset.theme = previousTheme
        else document.documentElement.removeAttribute('data-theme')
        if (previousStoredTheme === null) localStorage.removeItem('workstation.theme')
        else localStorage.setItem('workstation.theme', previousStoredTheme)
        await sleep(300)
      }
    }
    byText('.w1-triageactions .w1-pb.pri', '保存并下一条')?.click()
    const triageSaved = await waitFor(async () => {
      const task = (await window.ws.tasks.list()).find((item) => item.title === '整理保存任务')
      return task?.list === '工作' && task?.dueDate === triageTomorrow && task?.priority === 1
    }, 3000)
    check(
      '整理保存清单 / 日期 / 优先级',
      triageSaved,
      triageTomorrow
    )
    let triageSkips = 0
    while (triageSkips < 12 && one('.w1-triage') && !one('.w1-triagefinish')) {
      const skip = byText('.w1-triageactions .w1-pb', '留到以后')
      if (!skip) break
      skip.click()
      triageSkips += 1
      await sleep(100)
    }
    const triageFinished = await waitFor(() => Boolean(one('.w1-triagefinish')), 2000)
    check(
      '整理完成显示汇总',
      triageFinished && (one('.w1-triagefinish')?.textContent ?? '').includes('整理完成'),
      one('.w1-triagefinish')?.textContent?.slice(0, 80) ?? 'missing'
    )
    byText('.w1-triagefinish .w1-pb', '完成')?.click()
    const triageClosed = await waitFor(() => !one('.w1-triage'), 2000)
    check('整理关闭后回到收集箱', triageClosed)
    const triageFocusBack = await waitFor(
      () => document.activeElement?.classList.contains('w1-todointriage'),
      2000
    )
    check('整理关闭后焦点回到入口', triageFocusBack, document.activeElement?.textContent ?? '')

    return { checks, title: document.title, size: [innerWidth, innerHeight], activeView: activeNav() }
  })()`
