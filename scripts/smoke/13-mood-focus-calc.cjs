// 冒烟渲染层脚本片段（4992–5559 行）。整体按顺序拼接后一次注入，改动时不要在这里引入反引号或 ${}。
module.exports = `    // 今日心情打卡（0.93.0）：选心情/精力 + 备注 → 保存落库；趋势弹层渲染 30 天柱。
    check('今日页有心情卡', !!one('.w1-moodcard'))
    one('.w1-moodemoji[aria-label="心情 很棒"]')?.click()
    one('.w1-moodlevel[aria-label="精力 充足"]')?.click()
    const moodNote = one('.w1-moodnote')
    if (moodNote) setValue(moodNote, '冒烟心情不错')
    one('.w1-moodsave')?.click()
    const moodSaved = await waitFor(
      () => (one('.w1-moodcard .w1-ctmeta')?.textContent ?? '').includes('已记录'),
      2500
    )
    check('心情打卡后显示已记录', moodSaved, one('.w1-moodcard .w1-ctmeta')?.textContent ?? '')
    const moodNow = new Date()
    const moodTodayKey =
      moodNow.getFullYear() +
      '-' +
      String(moodNow.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(moodNow.getDate()).padStart(2, '0')
    const moodStored = await window.ws.mood.get(moodTodayKey)
    check(
      '心情打卡已落库',
      moodStored?.mood === 5 && moodStored?.energy === 4 && moodStored?.note === '冒烟心情不错',
      JSON.stringify(moodStored)
    )
    one('.w1-hmanage[aria-label="心情趋势"]')?.click()
    const moodStatsOpen = await waitFor(() => Boolean(one('.w1-moodstats')), 2000)
    check('心情趋势面板可打开', moodStatsOpen, String(moodStatsOpen))
    const moodBars = all('.w1-moodchart.mood .w1-moodbar')
    check(
      '心情趋势渲染 30 天柱',
      moodBars.length === 30 && all('.w1-moodchart.energy .w1-moodbar').length === 30,
      String(moodBars.length)
    )
    check(
      '心情趋势含已记录柱',
      all('.w1-moodchart.mood .w1-moodbar:not(.is-empty)').length >= 1,
      String(all('.w1-moodchart.mood .w1-moodbar:not(.is-empty)').length)
    )
    one('.w1-moodstats .w1-modalx')?.click()
    const moodStatsClosed = await waitFor(() => !one('.w1-moodstats'), 2000)
    const moodFocusBack = await waitFor(
      () => document.activeElement?.getAttribute('aria-label') === '心情趋势',
      2000
    )
    check(
      '心情趋势关闭后焦点回到入口',
      moodStatsClosed && moodFocusBack,
      document.activeElement?.getAttribute('aria-label') ?? ''
    )

    // 番茄钟（0.93.0）：快进缝每段 1 秒，验证专注完成落库 + 阶段自动切换 + 统计面板 + 任务工时。
    window.__WS_FOCUS_FAST__ = 1
    one('.w1-focusstart')?.click()
    const pomoOpen = await waitFor(
      () => (one('.w1-focus-head')?.textContent ?? '').includes('番茄钟'),
      2500
    )
    check('番茄钟模式可打开', pomoOpen, one('.w1-focus-head')?.textContent ?? '')
    const pomoAdvanced = await waitFor(
      () => (one('.w1-focus-meta')?.textContent ?? '').includes('已完成 1 轮'),
      5000
    )
    check('番茄钟专注完成自动进入休息', pomoAdvanced, one('.w1-focus-meta')?.textContent ?? '')
    const pomoLogged = await window.ws.focus.recent(7)
    check(
      '番茄钟专注段已落库',
      pomoLogged.some((item) => item.kind === 'focus' && item.minutes === 25),
      JSON.stringify(pomoLogged.slice(0, 2))
    )
    one('.w1-focus .w1-pb.pri')?.click()
    await waitFor(() => !one('.w1-focus'), 2000)
    window.__WS_FOCUS_FAST__ = undefined
    one('.w1-hmanage[aria-label="专注统计"]')?.click()
    const focusStatsOpen = await waitFor(() => Boolean(one('.w1-focusstats')), 2000)
    check('专注统计面板可打开', focusStatsOpen, String(focusStatsOpen))
    check(
      '专注统计渲染 7 天柱',
      all('.w1-focuschart .w1-focuscol').length === 7,
      String(all('.w1-focuschart .w1-focuscol').length)
    )
    check(
      '专注统计有番茄节奏设置',
      all('.w1-focusfield input').length === 4,
      String(all('.w1-focusfield input').length)
    )
    one('.w1-focusstats .w1-modalx')?.click()
    await waitFor(() => !one('.w1-focusstats'), 2000)
    await window.ws.focus.log({
      taskId: 'smoke-task',
      label: '测试',
      kind: 'focus',
      minutes: 30,
      startedAt: Date.now(),
      completedAt: Date.now()
    })
    const smokeTaskMinutes = await window.ws.focus.taskMinutes('smoke-task')
    check('任务实际工时按任务汇总', smokeTaskMinutes === 30, String(smokeTaskMinutes))

    byText('.w1-btn', '快速笔记')?.click()
    await waitFor(() => Boolean(one('.w1-modal')), 2000)
    check('快速笔记弹窗', !!one('.w1-modal'))
    const textarea = one('.w1-noteinput')
    setValue(textarea, '来自自动化冒烟测试的笔记')
    await sleep(80)
    byText('.w1-modalacts .w1-pb', '保存笔记')?.click()
    await waitFor(() => !one('.w1-modal'), 2000)
    check('笔记弹窗关闭', !one('.w1-modal'))
    check('笔记写入列表', one('.w1-nlist')?.textContent?.includes('来自自动化冒烟测试的笔记'), one('.w1-nlist')?.textContent ?? '')

    window.__WS_FOCUS_FAST__ = 30
    byText('.w1-btn', '开始专注')?.click()
    await waitFor(() => Boolean(one('.w1-focus')), 2500)
    check('专注模式打开', !!one('.w1-focus'))
    byText('.w1-focus-acts .w1-pb', '收起')?.click()
    const focusMinimized = await waitFor(() => {
      const overlay = one('.w1-focus')
      return (
        overlay?.style.display === 'none' &&
        overlay?.getAttribute('aria-hidden') === 'true' &&
        overlay?.inert === true
      )
    }, 2000)
    check('专注收起后隐藏且 inert 但计时器仍挂载', focusMinimized, one('.w1-focus')?.outerHTML?.slice(0, 120) ?? 'missing')
    await waitFor(() => {
      const tickIsland = one('.w1-statusisland[data-kind="focus"]')
      const tickLabel =
        tickIsland?.querySelector('.w1-statusislandcount')?.getAttribute('aria-label') ?? ''
      return /^\\d{2}:\\d{2}$/.test(tickLabel) && tickLabel !== '00:30'
    }, 4000)
    const focusIsland = one('.w1-statusisland[data-kind="focus"]')
    const focusCountdown = focusIsland?.querySelector('.w1-statusislandcount')?.getAttribute('aria-label') ?? ''
    check(
      '顶栏专注状态岛显示剩余时间',
      /^\\d{2}:\\d{2}$/.test(focusCountdown) && focusCountdown !== '00:30',
      focusCountdown || 'missing'
    )
    focusIsland?.click()
    const focusReopened = await waitFor(
      () => one('.w1-focus')?.style.display !== 'none' && !!one('.w1-focus-box'),
      2000
    )
    check('点击专注状态岛重新打开专注层', focusReopened, one('.w1-focus')?.style.display ?? 'missing')
    one('.w1-focus .w1-pb.pri')?.click()
    await waitFor(() => !one('.w1-focus'), 2000)
    check('专注模式关闭', !one('.w1-focus'))
    window.__WS_FOCUS_FAST__ = undefined

    byText('.w1-tlblk', '深度工作')?.click()
    await waitFor(
      () => (one('.w1-focus')?.textContent ?? '').includes('深度工作 · 10:30'),
      2500
    )
    check(
      '时间块可开始专注',
      one('.w1-focus')?.textContent?.includes('深度工作 · 10:30'),
      one('.w1-focus')?.textContent?.slice(0, 60) ?? ''
    )
    one('.w1-focus .w1-pb.pri')?.click()
    await waitFor(() => !one('.w1-focus'), 2000)
    check('时间块专注可关闭', !one('.w1-focus'))

    one('.w1-motion')?.click()
    await waitFor(() => Boolean(one('.w1')?.classList.contains('motion-off')), 2000)
    check('动效可暂停', one('.w1')?.classList.contains('motion-off'))
    const settingsNav = one('.w1-settings')
    settingsNav?.click()
    const motionOffReady = await waitFor(() => {
      const sheet = one('.w1-settings-sheet')
      if (!sheet) return false
      const style = getComputedStyle(sheet)
      const transform = style.transform
      return (
        style.opacity === '1' &&
        (transform === 'none' || new DOMMatrixReadOnly(transform).isIdentity) &&
        sheet.getAnimations({ subtree: true }).every((animation) => animation.playState !== 'running')
      )
    }, 3000)
    const motionOffSheet = one('.w1-settings-sheet')
    const motionOffTransform = motionOffSheet ? getComputedStyle(motionOffSheet).transform : ''
    const motionOffAnimations = motionOffSheet?.getAnimations({ subtree: true }) ?? []
    check(
      'motion-off 时设置面板跳过 JS 入场',
      motionOffReady,
      JSON.stringify({
        opacity: motionOffSheet ? getComputedStyle(motionOffSheet).opacity : 'missing',
        transform: motionOffTransform,
        animations: motionOffAnimations.map((animation) => ({
          name: animation.animationName,
          state: animation.playState
        }))
      })
    )
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
    await waitFor(() => !one('.w1-settings-sheet'), 2000)
    one('.w1-motion')?.click()
    await waitFor(() => !one('.w1')?.classList.contains('motion-off'), 2000)
    check('动效可恢复', !one('.w1')?.classList.contains('motion-off'))
    one('.w1-motion')?.focus()

    await openPalette()
    check('Ctrl K 打开命令面板', !!one('.w1-palette'))
    check(
      '命令面板输入自动聚焦',
      document.activeElement?.classList.contains('w1-paletteinput'),
      document.activeElement?.className?.toString?.() ?? ''
    )

    const paletteInput = one('.w1-paletteinput')
    setValue(paletteInput, '多会话')
    await waitFor(
      () =>
        (one('.w1-paletteitem[data-selected="true"]')?.textContent ?? '').includes(
          '测一下多会话回复'
        ),
      2000
    )
    const selectedSession = one('.w1-paletteitem[data-selected="true"]')?.textContent ?? ''
    check(
      '搜索命中会话时优先会话',
      selectedSession.includes('测一下多会话回复') && !selectedSession.includes('发送给'),
      selectedSession
    )
    paletteInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }))
    await waitFor(
      () =>
        !one('.w1-palette') &&
        activeNav() === 'Agent' &&
        (one('.w1-tdiv')?.textContent ?? '').includes('测一下多会话回复'),
      2500
    )
    check(
      '命令面板跳转会话并切换视图',
      !one('.w1-palette') && activeNav() === 'Agent' && one('.w1-tdiv')?.textContent?.includes('测一下多会话回复'),
      activeNav() + ' · ' + (one('.w1-tdiv')?.textContent ?? '')
    )
    check(
      '命令面板关闭后焦点归位',
      document.activeElement?.classList.contains('w1-motion'),
      document.activeElement?.className?.toString?.() ?? ''
    )

    await navTo('今日')
    one('.w1-motion')?.focus()
    await openPalette()
    const filterInput = one('.w1-paletteinput')
    setValue(filterInput, '待办')
    await waitFor(
      () => (one('.w1-paletteitem[data-selected="true"]')?.textContent ?? '').includes('待办'),
      2000
    )
    const selectedFilter = one('.w1-paletteitem[data-selected="true"]')?.textContent ?? ''
    check(
      '搜索命中操作时优先操作',
      selectedFilter.includes('待办') && !selectedFilter.includes('发送给'),
      selectedFilter
    )
    filterInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }))
    await waitFor(
      () =>
        all('.w1-task').length > 0 &&
        all('.w1-task').every((el) => !el.classList.contains('done')),
      2500
    )
    check(
      '命令面板可执行筛选',
      all('.w1-task').length > 0 && all('.w1-task').every((el) => !el.classList.contains('done')),
      String(all('.w1-task').length)
    )
    byText('.w1-filter', '全部')?.click()
    await waitFor(() => all('.w1-task').some((el) => el.classList.contains('done')), 2500)
    check(
      '筛选恢复全部',
      all('.w1-task').some((el) => el.classList.contains('done')),
      String(all('.w1-task').length)
    )
    one('.w1-motion')?.focus()

    await openPalette()
    const viewInput = one('.w1-paletteinput')
    setValue(viewInput, '打开全部笔记')
    await waitFor(
      () =>
        (one('.w1-paletteitem[data-selected="true"]')?.textContent ?? '').includes('打开全部笔记'),
      2000
    )
    viewInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }))
    await waitFor(
      () => !one('.w1-palette') && activeNav() === '笔记' && !!one('.w1-notesview'),
      2500
    )
    check(
      '命令面板可切换工作区',
      !one('.w1-palette') && activeNav() === '笔记' && !!one('.w1-notesview'),
      activeNav()
    )
    check('笔记页是独立工作区', !one('.w1-dock') && !one('.w1-main'))

    // 命令面板内置计算器（0.93.0）：算式即时出结果、回车复制；单位换算同样支持。
    one('.w1-motion')?.focus()
    await openPalette()
    const calcInput = one('.w1-paletteinput')
    setValue(calcInput, '12*8+3')
    await waitFor(() => (one('.w1-palettecalc')?.textContent ?? '').includes('99'), 2000)
    const calcRow = one('.w1-palettecalc')
    check(
      '命令面板算式即时出结果',
      !!calcRow && (calcRow.textContent ?? '').includes('99'),
      calcRow?.textContent ?? '无计算行'
    )
    calcInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }))
    await waitFor(
      () => !one('.w1-palette') && (one('.w1-toast')?.textContent ?? '').includes('已复制 99'),
      2500
    )
    check(
      '计算结果回车复制并提示',
      !one('.w1-palette') && (one('.w1-toast')?.textContent ?? '').includes('已复制 99'),
      one('.w1-toast')?.textContent ?? '无提示'
    )
    await sleep(300)
    one('.w1-motion')?.focus()
    await openPalette()
    const unitInput = one('.w1-paletteinput')
    setValue(unitInput, '10 km to mile')
    await waitFor(() => (one('.w1-palettecalc')?.textContent ?? '').includes('6.21'), 2000)
    const unitRow = one('.w1-palettecalc')
    check(
      '命令面板支持单位换算',
      !!unitRow && (unitRow.textContent ?? '').includes('6.21'),
      unitRow?.textContent ?? '无换算行'
    )
    unitInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
    await waitFor(() => !one('.w1-palette'), 2000)

    const noteSearch = one('.w1-nvinput')
    if (!noteSearch) {
      throw new Error(JSON.stringify({
        noteView: !!one('.w1-notesview'),
        noteInputs: all('.w1-nvsearch input').length,
        stage: one('.w1-stage')?.textContent?.slice(0, 200) ?? '',
        active: one('.w1-navitem.on')?.textContent ?? ''
      }))
    }
    setValue(noteSearch, '线代')
    await waitFor(() => (one('.w1-nvlist')?.textContent ?? '').includes('线代'), 2500)
    check('笔记页可搜索', one('.w1-nvlist')?.textContent?.includes('线代'), one('.w1-nvlist')?.textContent?.slice(0, 60) ?? '')
    noteSearch.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
    await waitFor(
      () => noteSearch.value === '' && activeNav() === '笔记' && all('.w1-nvrow').length >= 4,
      2500
    )
    check(
      'Esc 清空搜索但不离开笔记页',
      noteSearch.value === '' && activeNav() === '笔记' && all('.w1-nvrow').length >= 4,
      noteSearch.value + '|' + activeNav()
    )
    setValue(noteSearch, '线代')
    await waitFor(() => Boolean(one('.w1-nvclear')), 2000)
    one('.w1-nvclear')?.click()
    await waitFor(() => all('.w1-nvrow').length >= 4, 2500)
    check('清空搜索恢复列表', all('.w1-nvrow').length >= 4, String(all('.w1-nvrow').length))
    const tagBarReady = await waitFor(() => all('.w1-nvfilter').length >= 2, 2500)
    check('笔记标签筛选条可见', tagBarReady, String(all('.w1-nvfilter').length))
    byText('.w1-nvfilter', '产品思考')?.click()
    const tagFiltered = await waitFor(() => all('.w1-nvrow').length === 1, 2500)
    check(
      '按标签筛选笔记',
      tagFiltered && (one('.w1-nvrow')?.textContent ?? '').includes('工作台'),
      one('.w1-nvrow')?.textContent?.slice(0, 60) ?? 'missing'
    )
    byText('.w1-nvfilter', '全部')?.click()
    const tagCleared = await waitFor(() => all('.w1-nvrow').length >= 4, 2500)
    check('清除标签筛选恢复列表', tagCleared, String(all('.w1-nvrow').length))

    const pinTarget = all('.w1-nvrow').find((row) => !row.querySelector('.w1-nvpin'))
    const pinText = pinTarget?.querySelector('.w1-nvtext')?.textContent ?? ''
    pinTarget?.querySelector('.w1-nvrowpin')?.click()
    const pinnedFirst = await waitFor(
      () =>
        Boolean(pinText) &&
        all('.w1-nvrow')[0]?.querySelector('.w1-nvtext')?.textContent === pinText &&
        all('.w1-nvrow')[0]?.querySelector('.w1-nvrowpin')?.getAttribute('aria-pressed') ===
          'true',
      3000
    )
    check('笔记可置顶并排到最前', pinnedFirst, pinText || 'missing')
    await waitFor(
      () => {
        const button = all('.w1-nvrow')[0]?.querySelector('.w1-nvrowpin')
        return Boolean(button) && button.disabled === false
      },
      3000
    )
    all('.w1-nvrow')[0]?.querySelector('.w1-nvrowpin')?.click()
    const noteUnpinned = await waitFor(
      () => {
        const row = all('.w1-nvrow').find(
          (item) => item.querySelector('.w1-nvtext')?.textContent === pinText
        )
        return row?.querySelector('.w1-nvrowpin')?.getAttribute('aria-pressed') === 'false'
      },
      3000
    )
    check('笔记可取消置顶', noteUnpinned, '')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
    await waitFor(() => activeNav() === '笔记' && Boolean(one('.w1-notesview')), 2000)
    check('Esc 不关闭笔记工作区', activeNav() === '笔记' && !!one('.w1-notesview'), activeNav())

    await window.ws.notes.create('冒烟图谱目标', '冒烟标签')
    await window.ws.notes.create('冒烟图谱来源 [[冒烟图谱目标]]', '冒烟标签')
    byText('.w1-nvgraphbtn', '图谱')?.click()
    const graphReady = await waitFor(
      () => all('.w1-gnode').length >= 2 && all('.w1-gedge').length >= 1,
      3000
    )
    check(
      '笔记图谱显示节点与双链',
      graphReady &&
        (one('.w1-notegraphbar')?.textContent ?? '').includes('条双链'),
      (one('.w1-notegraphbar')?.textContent ?? 'missing').slice(0, 80)
    )
    const taggedGraphNode = all('.w1-gnode').find((node) =>
      node.textContent?.includes('冒烟图谱目标')
    )
    check(
      '笔记图谱按标签着色',
      /w1-gtone-[1-6]/.test(taggedGraphNode?.getAttribute('class') ?? '') &&
        (one('.w1-gtags')?.textContent ?? '').includes('冒烟标签'),
      taggedGraphNode?.getAttribute('class') ?? 'missing'
    )
    one('[aria-label="放大图谱"]')?.click()
    await waitFor(
      () =>
        (one('.w1-gzoom')?.textContent ?? '') === '120%' &&
        (one('.w1-gview')?.getAttribute('transform') ?? '').includes('scale(1.2)'),
      2000
    )
    check(
      '笔记图谱可放大',
      (one('.w1-gzoom')?.textContent ?? '') === '120%' &&
        (one('.w1-gview')?.getAttribute('transform') ?? '').includes('scale(1.2)'),
      one('.w1-gzoom')?.textContent ?? 'missing'
    )
    one('.w1-notegraphcanvas')?.dispatchEvent(
      new WheelEvent('wheel', {
        deltaY: -120,
        clientX: 400,
        clientY: 300,
        bubbles: true,
        cancelable: true
      })
    )
    await waitFor(() => (one('.w1-gzoom')?.textContent ?? '') === '144%', 2000)
    check(
      '笔记图谱滚轮缩放',
      (one('.w1-gzoom')?.textContent ?? '') === '144%',
      one('.w1-gzoom')?.textContent ?? 'missing'
    )
    const graphSvg = one('.w1-notegraphcanvas svg')
    const panBefore = one('.w1-gview')?.getAttribute('transform') ?? ''
    const parsePanX = (value) => {
      const start = value.indexOf('translate(')
      if (start < 0) return NaN
      const rest = value.slice(start + 'translate('.length)
      const end = rest.indexOf(' ')
      return Number(rest.slice(0, end))
    }
    const panXBefore = parsePanX(panBefore)
    graphSvg?.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        cancelable: true,
        clientX: 300,
        clientY: 300,
        pointerId: 7,
        button: 0,
        pointerType: 'mouse'
      })
    )
    await sleep(60)
    graphSvg?.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        cancelable: true,
        clientX: 380,
        clientY: 330,
        pointerId: 7,
        button: 0,
        pointerType: 'mouse'
      })
    )
    await sleep(60)
    graphSvg?.dispatchEvent(
      new PointerEvent('pointerup', {
        bubbles: true,
        cancelable: true,
        clientX: 380,
        clientY: 330,
        pointerId: 7,
        button: 0,
        pointerType: 'mouse'
      })
    )
    await sleep(60)
    const panAfter = one('.w1-gview')?.getAttribute('transform') ?? ''
    const panXAfter = parsePanX(panAfter)
    check(
      '笔记图谱可拖拽平移',
      panAfter !== panBefore && Number.isFinite(panXBefore) && panXAfter > panXBefore,
      panAfter || 'missing'
    )
    const nodePanBefore = one('.w1-gview')?.getAttribute('transform') ?? ''
    const nodePanXBefore = parsePanX(nodePanBefore)
    const nodeRect = taggedGraphNode?.getBoundingClientRect()
    const nodeX = nodeRect ? nodeRect.left + nodeRect.width / 2 : 400
    const nodeY = nodeRect ? nodeRect.top + nodeRect.height / 2 : 400
    taggedGraphNode?.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        cancelable: true,
        clientX: nodeX,
        clientY: nodeY,
        pointerId: 8,
        button: 0,
        pointerType: 'mouse'
      })
    )
    await sleep(60)
    graphSvg?.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        cancelable: true,
        clientX: nodeX + 70,
        clientY: nodeY + 20,
        pointerId: 8,
        button: 0,
        pointerType: 'mouse'
      })
    )
    await sleep(60)
    graphSvg?.dispatchEvent(
      new PointerEvent('pointerup', {
        bubbles: true,
        cancelable: true,
        clientX: nodeX + 70,
        clientY: nodeY + 20,
        pointerId: 8,
        button: 0,
        pointerType: 'mouse'
      })
    )
    await sleep(60)
    const nodePanAfter = one('.w1-gview')?.getAttribute('transform') ?? ''
    check(
      '笔记图谱从节点拖拽也能平移',
      parsePanX(nodePanAfter) > nodePanXBefore,
      String(nodePanXBefore) + ' -> ' + String(parsePanX(nodePanAfter))
    )
    one('.w1-gzoom')?.click()
    await waitFor(
      () => (one('.w1-gview')?.getAttribute('transform') ?? '') === 'translate(0 0) scale(1)',
      2000
    )
    check(
      '笔记图谱可复位视图',
      (one('.w1-gview')?.getAttribute('transform') ?? '') === 'translate(0 0) scale(1)',
      one('.w1-gview')?.getAttribute('transform') ?? 'missing'
    )
    const fullGraphNodes = all('.w1-gnode').length
    one('.w1-gtoggle')?.click()
    await waitFor(
      () =>
        all('.w1-gnode').length > 0 &&
        all('.w1-gnode').length < fullGraphNodes &&
        one('.w1-gtoggle')?.getAttribute('aria-pressed') === 'true',
      2500
    )
    const filteredGraphNodes = all('.w1-gnode').length
    check(
      '笔记图谱可只看相连',
      filteredGraphNodes > 0 &&
        filteredGraphNodes < fullGraphNodes &&
        one('.w1-gtoggle')?.getAttribute('aria-pressed') === 'true',
      String(fullGraphNodes) + '→' + String(filteredGraphNodes)
    )
    one('.w1-gtoggle')?.click()
    await waitFor(() => all('.w1-gnode').length === fullGraphNodes, 2500)
    check(
      '笔记图谱可恢复孤立节点',
      all('.w1-gnode').length === fullGraphNodes,
      String(all('.w1-gnode').length)
    )
    const graphNode = all('.w1-gnode').find((node) =>
      node.textContent?.includes('冒烟图谱目标')
    )
    graphNode?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    const graphOpened = await waitFor(
      () =>
        Boolean(one('.w1-notedetail')) &&
        (one('.w1-notedetail-text')?.value ?? '').includes('冒烟图谱目标'),
      3000
    )
    check('笔记图谱节点可打开详情', graphOpened, one('.w1-notedetail-text')?.value ?? 'missing')
    one('.w1-notedetail .w1-modalx')?.click()
    await waitFor(() => !one('.w1-notedetail'), 2000)
`
