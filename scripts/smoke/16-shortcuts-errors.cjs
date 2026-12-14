// 冒烟渲染层脚本片段（6136–6287 行）。整体按顺序拼接后一次注入，改动时不要在这里引入反引号或 ${}。
module.exports = `    // 键盘速查表：输入框内不抢问号，非输入场景打开
    await navTo('任务')
    const shortcutProbe = one('.w1-todoinput')
    shortcutProbe?.focus()
    shortcutProbe?.dispatchEvent(
      new KeyboardEvent('keydown', { key: '?', code: 'Slash', shiftKey: true, bubbles: true })
    )
    await sleep(300)
    check('输入框内的问号不打开速查表', !one('.w1-shortcuts'))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '?', code: 'Slash', shiftKey: true, bubbles: true }))
    await waitFor(
      () =>
        Boolean(one('.w1-shortcuts')) &&
        all('.w1-sheetgroup').length === 5 &&
        all('.w1-sheetrow').length >= 15,
      2000
    )
    check(
      '问号打开键盘速查表',
      !!one('.w1-shortcuts') &&
        all('.w1-sheetgroup').length === 5 &&
        all('.w1-sheetrow').length >= 15,
      String(all('.w1-sheetgroup').length) + ' 组 / ' + String(all('.w1-sheetrow').length) + ' 条'
    )
    check(
      '速查表列出主键位',
      ['Ctrl', 'Shift', 'Space', 'Esc'].every((key) =>
        one('.w1-shortcuts')?.textContent?.includes(key)
      ),
      one('.w1-schead')?.textContent ?? ''
    )
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
    await waitFor(() => !one('.w1-shortcuts'), 2000)
    check('Esc 关闭速查表', !one('.w1-shortcuts'))
    check('状态栏有速查入口', !!one('.w1-st-shortcuts'))

    await navTo('今日')
    one('.w1-motion')?.focus()
    await openPalette()
    const noteCommand = one('.w1-paletteinput')
    setValue(noteCommand, '新建快速笔记')
    await waitFor(() => Boolean(byText('.w1-paletteitem', '新建快速笔记')), 2000)
    noteCommand.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }))
    await waitFor(() => Boolean(one('.w1-modal')), 2000)
    check('命令面板可打开快速笔记', !!one('.w1-modal'))
    check(
      '快速笔记接管焦点',
      document.activeElement?.classList.contains('w1-noteinput'),
      document.activeElement?.className?.toString?.() ?? ''
    )
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
    await waitFor(
      () => !one('.w1-modal') && document.activeElement?.classList.contains('w1-motion'),
      2000
    )
    check(
      '快速笔记关闭后焦点归位',
      !one('.w1-modal') && document.activeElement?.classList.contains('w1-motion'),
      document.activeElement?.className?.toString?.() ?? ''
    )

    await navTo('今日')
    one('.w1-nall')?.click()
    await waitFor(() => activeNav() === '笔记' && !!one('.w1-notesview'), 2000)
    check('全部笔记入口切换工作区', activeNav() === '笔记' && !!one('.w1-notesview'))

    await navTo('今日')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', code: 'KeyN', ctrlKey: true, bubbles: true }))
    await waitFor(() => !!one('.w1-modal'), 2000)
    check('Ctrl+N 打开笔记', !!one('.w1-modal'))
    one('.w1-modalx')?.click()
    await waitFor(() => !one('.w1-modal'), 2000)
    check('弹窗可关闭', !one('.w1-modal'))

    // 会话失败时展示可读文案与办法，而不是把原始报错甩给用户
    await navTo('Agent')
    byText('.w1-sess', '测一下多会话回复')?.click()
    // 前面的并发用例可能刚收尾；等目标会话空闲再发，避免撞上运行锁
    await waitFor(async () => {
      const bundle = await window.ws.agent.sessions()
      const target = bundle.sessions.find((item) => item.title === '测一下多会话回复')
      return Boolean(target) && target.status === 'idle'
    }, 6000)
    await waitFor(() => one('#composer-input')?.disabled === false, 3000)
    const loginFailInput = one('#composer-input')
    if (loginFailInput) {
      await sendAgentPrompt('触发登录失败')
      const failShown = await waitFor(
        () => (one('.w1-thread')?.textContent ?? '').includes('claude login'),
        6000
      )
      const failText = one('.w1-thread')?.textContent ?? ''
      check('会话失败时给出可读原因与办法', failShown, failText.slice(-120))
      check(
        '不把原始字段直接丢给用户',
        !failText.includes('error_during_execution'),
        failText.slice(-80)
      )

      const providerCases = [
        ['模型不存在', '模型不可用', '拉取模型', 'Model Not Exist'],
        ['上下文超长', '对话超出模型上下文', '新开一个会话', 'maximum context length'],
        ['余额不足', '账户额度不足', '余额', 'Insufficient Balance'],
        ['协议错配', '接口地址或协议不匹配', 'OpenAI Responses', 'url:']
      ]
      let detailChecked = false
      for (const [promptText, title, hint, raw] of providerCases) {
        // 连发前先等会话回到 idle：输入动画消失不代表主进程已释放运行锁，否则 agent:send 会被拒。
        await waitFor(async () => {
          const idleBundle = await window.ws.agent.sessions()
          const idleTarget = idleBundle.sessions.find((item) => item.title === '测一下多会话回复')
          return (
            Boolean(idleTarget) &&
            idleTarget.status === 'idle' &&
            one('#composer-input')?.disabled === false
          )
        }, 6000)
        await sendAgentPrompt(promptText)
        const readable = await waitFor(
          () =>
            (
              all('.w1-amsg').at(-1)?.querySelector('.w1-atext.error')?.textContent ?? ''
            ).includes(title),
          6000
        )
        const errorText =
          all('.w1-amsg').at(-1)?.querySelector('.w1-atext.error')?.textContent ?? ''
        check(
          promptText + '：显示可读原因',
          readable && errorText.includes(hint),
          errorText.slice(0, 140)
        )
        if (!detailChecked) {
          const lastMsg = all('.w1-amsg').at(-1)
          const rawVisible = (one('.w1-thread')?.textContent ?? '').includes(raw)
          const button = lastMsg?.querySelector('.w1-errdetailbtn')
          check(
            '错误详情默认收起',
            Boolean(button) && !rawVisible,
            button?.textContent ?? 'missing'
          )
          if (window.__WS_SMOKE_ERROR_SHOT__) {
            console.log('SMOKE_ERROR_SHOT')
            await sleep(3500)
          }
          button?.click()
          await waitFor(
            () => (lastMsg?.querySelector('.w1-errdetail pre')?.textContent ?? '').length > 0,
            2000
          )
          const expanded = lastMsg?.querySelector('.w1-errdetail pre')?.textContent ?? ''
          check('错误详情可展开查看原文', expanded.includes(raw), expanded.slice(0, 100))
          button?.click()
          detailChecked = true
        }
        await waitFor(() => !one('.w1-typing, .w1-streamwaiting, .w1-atext-streaming'), 3000)
      }
    } else {
      check('会话失败时给出可读原因与办法', false, '找不到输入框')
    }
`
