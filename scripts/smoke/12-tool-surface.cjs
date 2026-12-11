// 冒烟渲染层脚本片段（4763–4991 行）。整体按顺序拼接后一次注入，改动时不要在这里引入反引号或 ${}。
module.exports = `    // 工具面：原生关闭项变成 app-server 进程参数，优先级提示进入 developerInstructions
    const codexSurfaceInput = one('#composer-input')
    await waitFor(() => !one('.w1-typing, .w1-streamwaiting, .w1-atext-streaming'), 6000)
    setValue(codexSurfaceInput, '工具面检查')
    await sleep(80)
    codexSurfaceInput.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
    )
    const codexSurfaceReply = await waitFor(
      () => (one('.w1-thread')?.textContent ?? '').includes('工具面：') && !one('.w1-typing, .w1-streamwaiting, .w1-atext-streaming'),
      6000
    )
    await waitFor(() => {
      const text = all('.w1-amsg').at(-1)?.textContent ?? ''
      return (
        text.includes('features.computer_use=false') &&
        text.includes('优先级 有') &&
        text.includes('首选 有') &&
        text.includes('说明 有')
      )
    }, 3000)
    const codexSurfaceText = all('.w1-amsg').at(-1)?.textContent ?? ''
    check(
      'Codex 工具面关闭项进入进程参数与优先级提示',
      codexSurfaceReply &&
        codexSurfaceText.includes('features.computer_use=false') &&
        codexSurfaceText.includes('优先级 有') &&
        codexSurfaceText.includes('首选 有') &&
        codexSurfaceText.includes('说明 有'),
      codexSurfaceText.slice(-200)
    )

    one('.w1-settings')?.click()
    await waitFor(() => !!one('.w1-settings-sheet'), 2000)
    const codexRuleShown = await waitFor(
      () => (one('.w1-setrules')?.textContent ?? '').includes('MCP · workstationforone/tasks_create'),
      2000
    )
    check('Codex 审批规则出现在设置', codexRuleShown, one('.w1-setrules')?.textContent?.slice(0, 120) ?? 'missing')
    byText('.w1-setrule .w1-setbtn', '撤销')?.click()
    await waitFor(
      () => !(one('.w1-setrules')?.textContent ?? '').includes('MCP · workstationforone/tasks_create'),
      2000
    )
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
    await waitFor(() => !one('.w1-settings-sheet'), 2000)

    one('.w1-settings')?.click()
    await waitFor(() => !!one('.w1-settings-sheet'), 2000)
    byText('.w1-provseg button', 'Codex CLI')?.click()
    await waitFor(
      () => one('[aria-label="Provider 目标"] button.on')?.textContent?.includes('Codex') === true,
      2500
    )
    byText('.w1-provseg button', '继承 Codex CLI')?.click()
    await waitFor(
      () =>
        one('[aria-label="Provider 模式"] button.on')?.textContent?.includes('继承 Codex CLI') ===
        true,
      2500
    )
    check(
      'Codex Provider 可切回继承 CLI',
      one('[aria-label="Provider 模式"] button.on')?.textContent?.includes(
        '继承 Codex CLI'
      ) === true,
      one('[aria-label="Provider 模式"] button.on')?.textContent ?? ''
    )

    const themeBtnBefore = document.documentElement.dataset.theme
    const themeBtns = all('.w1-setbtn')
    themeBtns[0]?.click()
    await waitFor(() => document.documentElement.dataset.theme !== themeBtnBefore, 2500)
    const themeBtnAfter = document.documentElement.dataset.theme
    check('设置里可切换主题', themeBtnBefore !== themeBtnAfter, themeBtnBefore + ' -> ' + themeBtnAfter)
    all('.w1-setbtn')[0]?.click()
    await waitFor(() => document.documentElement.dataset.theme === themeBtnBefore, 2500)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
    await waitFor(() => !one('.w1-settings-sheet'), 2000)
    check('Esc 关闭设置面板', !one('.w1-settings-sheet'))
    await navTo('今日')

    const habitCard = all('.w1-card').find((card) => card.textContent?.includes('习惯打卡'))
    const habitBefore = habitCard?.querySelector('.w1-ct span')?.textContent ?? ''
    one('.w1-hdot.today:not(.on)')?.click()
    await waitFor(() => {
      const after = habitCard?.querySelector('.w1-ct span')?.textContent ?? ''
      return Number.parseInt(after, 10) === Number.parseInt(habitBefore, 10) + 1
    }, 2500)
    const habitAfter = habitCard?.querySelector('.w1-ct span')?.textContent ?? ''
    const habitCount = (text) => Number.parseInt(text, 10)
    check(
      '今日习惯可打卡',
      habitCount(habitAfter) === habitCount(habitBefore) + 1,
      habitBefore + ' -> ' + habitAfter
    )
    const habitKey = new Date().toLocaleDateString('sv-SE')
    const storedHabits = await window.ws.habits.list()
    const habitStored = {
      total: storedHabits.length,
      checkedToday: storedHabits.filter((habit) => habit.checkins.includes(habitKey)).length
    }
    check(
      '习惯行显示连续天数',
      all('.w1-hstreak').length >= 1 &&
        all('.w1-hstreak').every((el) => /^[0-9]+$/.test(el.textContent?.trim() ?? '')),
      all('.w1-hstreak')
        .map((el) => el.textContent?.trim())
        .join(',')
    )
    check(
      '习惯打卡已落库',
      habitStored?.total > 0 && habitStored?.checkedToday >= 1,
      JSON.stringify(habitStored)
    )

    const todayDot = one('.w1-hdot.today')
    const todayDots = todayDot ? [...todayDot.parentElement.querySelectorAll('.w1-hdot')] : []
    const todayDotIndex = todayDot ? todayDots.indexOf(todayDot) : -1
    if (todayDotIndex > 0 && !window.__WS_SMOKE_FORCE_MONDAY__) {
      const previousKey = new Date(Date.now() - 86_400_000).toLocaleDateString('sv-SE')
      const previousCount = async () =>
        (await window.ws.habits.list()).filter((habit) => habit.checkins.includes(previousKey))
          .length
      const beforeBackfill = await previousCount()
      todayDots[todayDotIndex - 1]?.click()
      const backfilled = await waitFor(async () => Math.abs((await previousCount()) - beforeBackfill) === 1, 2000)
      check('过去日期可补打卡', backfilled, String(beforeBackfill))
      const currentTodayDot = one('.w1-hdot.today')
      const rowDots = currentTodayDot
        ? [...currentTodayDot.closest('.w1-hrow').querySelectorAll('.w1-hdot')]
        : []
      rowDots[todayDotIndex - 1]?.click()
      const revertBackfill = await waitFor(async () => (await previousCount()) === beforeBackfill, 2000)
      check('补打卡可再次取消', revertBackfill, String(beforeBackfill))
    } else {
      check('过去日期可补打卡', false, '周一没有过去日期，跳过', true)
      check('补打卡可再次取消', false, '周一没有过去日期，跳过', true)
    }

    one('.w1-hmanage[aria-label="管理习惯"]')?.click()
    await waitFor(() => Boolean(one('.w1-habitmanage')), 2000)
    const habitAddInput = one('.w1-habitmanage-add input')
    setValue(habitAddInput, '冒烟习惯')
    await waitFor(() => one('.w1-habitmanage-addbtn')?.disabled === false, 1000)
    one('.w1-habitmanage-addbtn')?.click()
    const habitAdded = await waitFor(async () => {
      const habits = await window.ws.habits.list()
      return Boolean(habits.find((habit) => habit.name === '冒烟习惯'))
    }, 2500)
    check('习惯可新增并落库', habitAdded, '')
    const habitRow = all('.w1-habitmanage-row').find(
      (row) => row.querySelector('input')?.value === '冒烟习惯'
    )
    const habitNameInput = habitRow?.querySelector('input')
    if (!habitNameInput) throw new Error('习惯新增行未出现')
    setValue(habitNameInput, '冒烟习惯改名')
    await sleep(80)
    habitNameInput?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
    )
    const habitRenamed = await waitFor(async () => {
      const habits = await window.ws.habits.list()
      return Boolean(habits.find((habit) => habit.name === '冒烟习惯改名'))
    }, 2500)
    check('习惯可改名并落库', habitRenamed, '')
    const renameRow = all('.w1-habitmanage-row').find(
      (row) => row.querySelector('input')?.value === '冒烟习惯改名'
    )
    renameRow?.querySelector('.w1-habitmanage-del')?.click()
    const deleteHabitArmed = await waitFor(
      () =>
        renameRow?.querySelector('.w1-habitmanage-del')?.textContent?.includes('确认删除') === true,
      1500
    )
    check('习惯删除需要二次确认', deleteHabitArmed, '')
    renameRow?.querySelector('.w1-habitmanage-del')?.click()
    const habitRemoved = await waitFor(async () => {
      const habits = await window.ws.habits.list()
      return !habits.some((habit) => habit.name === '冒烟习惯改名')
    }, 2500)
    check('习惯可删除并落库', habitRemoved, '')
    one('.w1-habitmanage .w1-modalx')?.click()
    await waitFor(() => !one('.w1-habitmanage'), 2000)
    check('习惯管理面板可关闭', !one('.w1-habitmanage'))

    one('.w1-hmanage[aria-label="习惯统计"]')?.click()
    const habitStatsOpen = await waitFor(() => Boolean(one('.w1-hstats')), 2000)
    const habitStatsFocused = await waitFor(
      () => document.activeElement === one('.w1-hstats'),
      1200
    )
    check(
      '习惯统计面板可打开',
      habitStatsOpen && habitStatsFocused,
      document.activeElement?.className ?? ''
    )
    const habitStatRows = all('.w1-hstatrow')
    const habitStatRow =
      habitStatRows.find((row) => row.textContent?.includes('早起 07:30')) ?? habitStatRows[0]
    const habitStatText = habitStatRow?.textContent ?? ''
    check(
      '习惯统计显示连续、完成率与 26 周网格',
      habitStatRows.length >= 1 &&
        habitStatRow?.querySelectorAll('.w1-hstatcell').length === 182 &&
        habitStatText.includes('当前') &&
        habitStatText.includes('近 30 天') &&
        habitStatText.includes('累计') &&
        habitStatRows.some((row) => row.querySelectorAll('.w1-hstatcell.on').length > 0),
      String(habitStatRows.length) + ' | ' + habitStatText.slice(0, 70)
    )
    if (window.__WS_SMOKE_HABIT_SHOT__) {
      const previousTheme = document.documentElement.dataset.theme
      const previousStoredTheme = localStorage.getItem('workstation.theme')
      if (window.__WS_SMOKE_HABIT_THEME__ === 'light') {
        document.documentElement.dataset.theme = 'light'
        localStorage.setItem('workstation.theme', 'light')
        await sleep(400)
      }
      console.log('SMOKE_HABIT_SHOT')
      await sleep(1200)
      if (window.__WS_SMOKE_HABIT_THEME__ === 'light') {
        if (previousTheme) document.documentElement.dataset.theme = previousTheme
        else document.documentElement.removeAttribute('data-theme')
        if (previousStoredTheme === null) localStorage.removeItem('workstation.theme')
        else localStorage.setItem('workstation.theme', previousStoredTheme)
        await sleep(300)
      }
    }
    one('.w1-hstats .w1-modalx')?.click()
    const habitStatsClosed = await waitFor(() => !one('.w1-hstats'), 2000)
    const habitStatsFocusBack = await waitFor(
      () => document.activeElement?.getAttribute('aria-label') === '习惯统计',
      2000
    )
    check(
      '习惯统计关闭后焦点回到入口',
      habitStatsClosed && habitStatsFocusBack,
      document.activeElement?.textContent ?? ''
    )
    one('.w1-hmanage[aria-label="习惯统计"]')?.click()
    await waitFor(() => Boolean(one('.w1-hstats')), 2000)
    one('.w1-hstats')?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })
    )
    const habitStatsEsc = await waitFor(() => !one('.w1-hstats'), 2000)
    check('习惯统计 Esc 可关闭', habitStatsEsc, String(habitStatsEsc))
`
