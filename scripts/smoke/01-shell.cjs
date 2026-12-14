// 冒烟渲染层脚本片段（0–228 行）。整体按顺序拼接后一次注入，改动时不要在这里引入反引号或 ${}。
module.exports = `(async () => {
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
    const all = (sel) => [...document.querySelectorAll(sel)]
    const one = (sel) => document.querySelector(sel)
    const isVisible = (el) => {
      if (!el) return false
      const rect = el.getBoundingClientRect()
      return rect.width > 0 && rect.height > 0 && el.getClientRects().length > 0
    }
    const byText = (sel, text) =>
      all(sel).find(
        (el) => el.textContent.includes(text) && !el.closest('[data-active="false"]')
      )
    const activeNav = () => one('.w1-navitem.on .w1-navtext b')?.textContent?.trim() ?? ''
    const viewRoots = {
      今日: '.w1-main',
      任务: '.w1-todos',
      Agent: '.w1-agent',
      笔记: '.w1-notesview',
      学习: '.w1-learn'
    }
    const navTo = async (label) => {
      const item = all('.w1-navitem').find((el) => el.querySelector('.w1-navtext b')?.textContent?.trim() === label)
      if (!item) throw new Error('nav target missing: ' + label)
      item.click()
      const ready = await waitFor(() => {
        if (activeNav() !== label || !one(viewRoots[label])) return false
        // Agent 工作区是懒加载：根节点先出现时 dock/rail 仍在 Suspense 外等待。
        if (label === 'Agent') return Boolean(one('.w1-rail') && one('.w1-dock'))
        return true
      }, 5000)
      if (!ready) throw new Error('navigation timeout: ' + label)
      return item
    }
    const taskScopeTo = async (label) => {
      const item = all('.w1-todorow').find(
        (el) => el.querySelector('.w1-todolabel')?.textContent?.trim() === label
      )
      if (!item) return false
      item.click()
      await waitFor(() => Boolean(one('.w1-todorow.on .w1-todolabel')?.textContent?.trim() === label), 3000)
      return true
    }
    const taskRow = (text) => all('.w1-todorowwrap').find((el) => el.textContent?.includes(text))
    const setValue = (el, value) => {
      if (!el) throw new Error('setValue target missing')
      const proto =
        el instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : el instanceof HTMLSelectElement
            ? HTMLSelectElement.prototype
            : HTMLInputElement.prototype
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      if (el instanceof HTMLSelectElement) el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const waitFor = async (fn, timeout = 3000) => {
      const started = Date.now()
      while (Date.now() - started < timeout) {
        try {
          if (await fn()) return true
        } catch {
          // 重渲染期间节点可能暂时不存在
        }
        await sleep(50)
      }
      return false
    }
    const openPalette = async () => {
      // 上一个面板退场期间 DOM 里还留着它的输入框：先等它真正卸载，否则 one() 会拿到旧实例并对着它输入。
      await waitFor(() => !one('.w1-palette'), 2000)
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', code: 'KeyK', ctrlKey: true, bubbles: true }))
      await waitFor(() => Boolean(one('.w1-paletteinput')), 3000)
    }
    const checks = []
    const check = (name, ok, detail = '', skipped = false) => {
      checks.push({ name, ok: skipped ? null : ok, detail, skipped })
      window.__smokeProgress = checks.map((item) => item.name)
    }

    check('左侧导航五个入口', all('.w1-navitem').length === 5, String(all('.w1-navitem').length))
    // 外壳不能被程序化滚动：scrollIntoView（笔记跳转、任务定位）会连带顶栏一起上移，
    // 顶栏就被窗口上缘裁掉。overflow: hidden 仍是滚动容器，必须用 clip。
    const shellScroll = (() => {
      const shell = one('.w1')
      const bar = one('.w1-bar')
      if (!shell || !bar) return null
      const before = bar.getBoundingClientRect().top
      shell.scrollTop = 30
      const scrolled = shell.scrollTop
      const after = bar.getBoundingClientRect().top
      shell.scrollTop = 0
      return { before, scrolled, after, overflow: getComputedStyle(shell).overflow }
    })()
    check(
      '外壳不接受程序化滚动（顶栏不被裁切）',
      Boolean(shellScroll) &&
        shellScroll.scrolled === 0 &&
        Math.abs(shellScroll.after - shellScroll.before) < 0.5 &&
        shellScroll.overflow === 'clip',
      JSON.stringify(shellScroll)
    )
    // 顶栏入场动画不能留 backwards：动画时间线暂停时会把顶栏钉在 translateY(-6px)
    await waitFor(() => one('.w1-bar')?.getAnimations().length === 0, 3000)
    const barSettled = one('.w1-bar')
    check(
      '顶栏动画结束后回到原位',
      Boolean(barSettled) &&
        getComputedStyle(barSettled).transform === 'none' &&
        Math.abs(barSettled.getBoundingClientRect().top) < 0.5,
      barSettled ? getComputedStyle(barSettled).transform : 'missing'
    )
    check(
      'preload 桥可用（真实 IPC 路径）',
      typeof window.ws?.tasks?.list === 'function' &&
        typeof window.ws?.notes?.page === 'function' &&
        typeof window.ws?.learning?.list === 'function' &&
        typeof window.ws?.learning?.newIntroduced === 'function',
      typeof window.ws
    )
    check(
      '窗口控制为三枚自绘按钮',
      all('.w1-wcbtn').length === 3 &&
        all('.w1-wcbtn')
          .map((el) => el.getAttribute('aria-label'))
          .join('/') === '最小化/最大化/关闭',
      all('.w1-wcbtn')
        .map((el) => el.getAttribute('aria-label'))
        .join('/')
    )
    check(
      '导航顺序为今日任务 Agent 笔记 学习',
      all('.w1-navitem .w1-navtext b')
        .map((el) => el.textContent?.trim())
        .join('/') === '今日/任务/Agent/笔记/学习',
      all('.w1-navitem .w1-navtext b')
        .map((el) => el.textContent?.trim())
        .join('/')
    )
    check('默认停在今日', activeNav() === '今日', activeNav())
    check('今日看板可见', !!one('.w1-main'))
    check('完成热力图可见', !!one('.w1-heat'))
    check(
      '热力图按 26 周 × 7 天渲染',
      all('.w1-heatcol').length === 26 && all('.w1-heatcol i').length === 182,
      all('.w1-heatcol').length + ' × ' + all('.w1-heatcol i').length
    )
    check(
      '热力图统计文案',
      one('.w1-heatstats')?.textContent?.includes('项完成') ?? false,
      one('.w1-heatstats')?.textContent ?? ''
    )
    check('看板与 Agent 不同时可见', !one('.w1-dock') && !one('.w1-agent'))
    check('初始任务 8 项', all('.w1-task').length === 8, String(all('.w1-task').length))
    check('初始完成 2 项', all('.w1-task.done').length === 2, String(all('.w1-task.done').length))
    check('状态栏初始无待审批', one('.w1-status')?.textContent?.includes('无待审批') ?? false)
    check(
      '状态栏显示 MCP 桥',
      one('.w1-st-mcp')?.textContent?.includes('MCP 桥') ?? false,
      one('.w1-st-mcp')?.textContent ?? ''
    )
    check(
      '舰队总览初始为空',
      one('.w1-fleet .w1-frow')?.textContent?.includes('0会话') ?? false,
      one('.w1-fleet .w1-frow')?.textContent ?? ''
    )
    const launchNames = all('.w1-launch .w1-lname')
    check(
      '外部启动器名称有宽度',
      launchNames.length === 2 && launchNames.every((el) => el.getBoundingClientRect().width > 30),
      launchNames.map((el) => el.textContent + ':' + Math.round(el.getBoundingClientRect().width)).join(' ')
    )

    const themeBefore = document.documentElement.dataset.theme
    const fgBefore = getComputedStyle(one('.w1')).getPropertyValue('--fg').trim()
    check('状态栏有主题按钮', !!one('.w1-theme'), one('.w1-theme')?.textContent ?? '')
    one('.w1-theme')?.click()
    await waitFor(() => document.documentElement.dataset.theme !== themeBefore, 2000)
    const themeAfter = document.documentElement.dataset.theme
    const fgAfter = getComputedStyle(one('.w1')).getPropertyValue('--fg').trim()
    check(
      '主题可切换',
      themeAfter === (themeBefore === 'light' ? 'dark' : 'light'),
      themeBefore + ' -> ' + themeAfter
    )
    check('主题令牌生效', themeAfter !== themeBefore && fgAfter !== fgBefore && fgAfter.length > 0, fgBefore + ' -> ' + fgAfter)
    check(
      '主题写入本地存储',
      localStorage.getItem('workstation.theme') === themeAfter,
      String(localStorage.getItem('workstation.theme'))
    )
    check('主题切换有提示', one('.w1-toast')?.textContent?.includes('模式'), one('.w1-toast')?.textContent ?? '')
    one('.w1-theme')?.click()
    await waitFor(() => document.documentElement.dataset.theme === themeBefore, 2000)
    check('主题可切回', document.documentElement.dataset.theme === themeBefore, document.documentElement.dataset.theme)
    one('.w1-theme')?.blur()

    const quickAddLink = one('.w1-tasks .w1-quickadd')
    check('今日卡有快速添加入口', Boolean(quickAddLink))
    quickAddLink?.click()
    const composerFocused = await waitFor(
      () => document.activeElement?.classList.contains('w1-todoinput') === true,
      3000
    )
    check(
      '快速添加切到任务并聚焦输入',
      activeNav() === '任务' && composerFocused,
      activeNav() + '|' + (document.activeElement?.className ?? '')
    )

    await navTo('任务')
    check('导航切换到任务', activeNav() === '任务' && !!one('.w1-todos'), activeNav())
    check(
      '任务工作区与其他视图互斥',
      !one('.w1-main') && !one('.w1-agent') && !one('.w1-notesview') && !one('.w1-learn'),
      activeNav()
    )
    check(
      '任务默认停在今天',
      all('.w1-todorow').find((el) => el.classList.contains('on'))?.textContent?.includes('今天'),
      all('.w1-todorow').find((el) => el.classList.contains('on'))?.textContent ?? ''
    )
    check('今天清单 6 项', all('.w1-todorowwrap').length === 6, String(all('.w1-todorowwrap').length))
    const quickCard = one('.w1-todoquick')
    const quickStyle = quickCard ? getComputedStyle(quickCard) : null
    const quickBg = quickStyle?.backgroundColor ?? ''
    check(
      '快速添加卡底色不透出页面',
      quickBg === 'rgb(27, 24, 56)',
      quickBg || 'missing'
    )`
