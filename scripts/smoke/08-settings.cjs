// 冒烟渲染层脚本片段（3249–3407 行）。整体按顺序拼接后一次注入，改动时不要在这里引入反引号或 ${}。
module.exports = `    // 设置面板：从左侧导航打开，读到真实数据路径与版本
    await navTo('今日')
    one('.w1-settings')?.click()
    await waitFor(
      () => Math.abs((one('.w1-settings-sheet')?.getBoundingClientRect().width ?? 0) - 820) < 1,
      3000
    )
    check('设置面板可打开', !!one('.w1-settings-sheet'), one('.w1-navver')?.textContent ?? '')
    check(
      '设置基础面板保持 820px 宽度',
      Math.abs((one('.w1-settings-sheet')?.getBoundingClientRect().width ?? 0) - 820) < 1,
      String(one('.w1-settings-sheet')?.getBoundingClientRect().width ?? 0)
    )
    const settingsText = one('.w1-settings-sheet')?.textContent ?? ''
    check(
      '设置面板显示版本与数据路径',
      settingsText.includes('当前版本 v') && settingsText.includes('ws-smoke-'),
      settingsText.slice(0, 120)
    )
    check(
      '设置面板读到备份份数',
      (one('.w1-setbackupcount')?.textContent ?? '').includes('份'),
      one('.w1-setbackupcount')?.textContent ?? 'missing'
    )
    const storageInfo = await window.ws.app.storage()
    check(
      '设置面板显示存储位置',
      storageInfo.root.includes('ws-smoke-') &&
        settingsText.includes('存储位置') &&
        (one('.w1-setstoragerow')?.textContent ?? '').includes(
          storageInfo.root.split(/[\\/]/).pop()
        ),
      storageInfo.root
    )

    const backupLoaded = await waitFor(() => all('.w1-backuprow').length >= 2, 3000)
    check(
      '备份列表显示可恢复快照',
      backupLoaded && all('.w1-backuprow').some((row) => row.textContent?.includes('99999999')),
      all('.w1-backuprow')
        .map((row) => row.querySelector('.w1-backupmain span')?.textContent ?? '')
        .join(',')
    )

    const corruptRow = all('.w1-backuprow').find((row) => row.textContent?.includes('99999999'))
    corruptRow?.querySelector('.w1-backupbtn')?.click()
    await waitFor(() => Boolean(one('.w1-backupconfirm')), 2000)
    corruptRow?.querySelector('.w1-backupconfirm .w1-backupbtn.danger')?.click()
    const restoreError = await waitFor(
      () => (one('.w1-backuperror')?.textContent ?? '').includes('数据库'),
      3000
    )
    check(
      '损坏备份给出可读错误',
      restoreError,
      one('.w1-backuperror')?.textContent?.slice(0, 80) ?? 'missing'
    )

    const validRow = all('.w1-backuprow').find((row) => !row.textContent?.includes('99999999'))
    validRow?.querySelector('.w1-backupbtn')?.click()
    await waitFor(() => Boolean(one('.w1-backupconfirm')), 2000)
    validRow?.querySelector('.w1-backupconfirm .w1-backupbtn.danger')?.click()
    const pendingReady = await waitFor(
      () => (one('.w1-backupstate.pending')?.textContent ?? '').includes('恢复已排好'),
      3000
    )
    const pendingState = await window.ws.app.restoreStatus()
    const safetyVisible = await waitFor(
      () => all('.w1-backuprow').some((row) => row.textContent?.includes('恢复前快照')),
      3000
    )
    check(
      '恢复进入待重启并留下安全快照',
      pendingReady && pendingState.status === 'pending' && safetyVisible,
      JSON.stringify(pendingState)
    )

    check('设置面板有 Provider 卡片', !!one('.w1-provcard'))
    check(
      '本机模型设置卡就绪',
      !!one('.w1-localmodel') && all('.w1-localmodel input').length >= 3,
      String(all('.w1-localmodel input').length)
    )
    check(
      'Provider 接线台有双目标端口',
      all('.w1-provport').length === 2 && !!one('.w1-provdeckhead'),
      String(all('.w1-provport').length)
    )
    check(
      'Provider 模式是信号路由',
      !!one('.w1-provroute') && all('.w1-provroute .w1-provseg button').length === 2,
      one('.w1-provroute')?.textContent ?? 'missing'
    )
    check(
      'Provider 继承态有说明卡',
      !!one('.w1-provinherit'),
      one('.w1-provinherit')?.textContent ?? 'missing'
    )
    byText('.w1-provseg button', 'Codex CLI')?.click()
    await waitFor(
      () => one('[aria-label="Provider 目标"] button.on')?.textContent?.includes('Codex') === true,
      2500
    )
    byText('.w1-provseg button', '自定义')?.click()
    await waitFor(() => Boolean(one('[aria-label="Codex 协议"]')), 2500)
    check(
      'Provider 可切到 Codex CLI',
      one('[aria-label="Provider 目标"] button.on')?.textContent?.includes('Codex') === true &&
        !!one('[aria-label="Codex 协议"]'),
      one('[aria-label="Provider 目标"] button.on')?.textContent ?? ''
    )
    const codexProtocol = one('[aria-label="Codex 协议"]')
    check(
      'Codex 协议只剩 Responses',
      codexProtocol?.textContent?.trim() === 'Responses' &&
        !(codexProtocol?.textContent ?? '').includes('Chat'),
      codexProtocol?.textContent?.trim() ?? 'missing'
    )
    byText('.w1-provseg button', 'Claude Code')?.click()
    await waitFor(
      () =>
        one('[aria-label="Provider 目标"] button.on')?.textContent?.includes('Claude') === true,
      2500
    )
    byText('.w1-provseg button', '自定义')?.click()
    await waitFor(() => all('.w1-modepair').length === 4, 2500)
    check(
      '设置面板有数据桥分区',
      settingsText.includes('数据桥') && all('.w1-modepair').length === 4,
      String(all('.w1-modepair').length)
    )
    await waitFor(
      () =>
        all('.w1-auditrow').length > 0 &&
        (one('.w1-auditlist')?.textContent ?? '').includes('MCP'),
      2500
    )
    check(
      '设置面板有活动记录',
      all('.w1-auditrow').length > 0 &&
        (one('.w1-auditlist')?.textContent ?? '').includes('MCP'),
      one('.w1-auditlist')?.textContent?.slice(0, 100) ?? ''
    )
    byText('.w1-provseg button', '自定义')?.click()
    await waitFor(() => Boolean(one('input[aria-label="Provider 名称"]')), 2500)
    setValue(one('input[aria-label="Provider 名称"]'), 'Smoke Provider')
    setValue(one('input[aria-label="Provider Base URL"]'), 'http://127.0.0.1:23333')
    setValue(one('input[aria-label="Provider 模型"]'), 'smoke-model')
    setValue(one('input[aria-label="Provider API Key"]'), 'sk-smoke-secret')
    byText('.w1-provsave', '保存并启用')?.click()
    await waitFor(
      () =>
        (one('.w1-provstatus')?.textContent ?? '').includes('已加密保存') &&
        (one('.w1-provstate')?.textContent ?? '').includes('已启用'),
      3000
    )
    check(
      'Provider 加密保存并启用',
      (one('.w1-provstatus')?.textContent ?? '').includes('已加密保存'),
      one('.w1-provstatus')?.textContent ?? ''
    )
    check(
      'Provider 加密 Key 显示胶囊状态',
      (one('.w1-provkeytag')?.textContent ?? '').includes('已加密') &&
        (one('.w1-provstate')?.textContent ?? '').includes('已启用'),
      (one('.w1-provkeytag')?.textContent ?? '') +
        ' / ' +
        (one('.w1-provstate')?.textContent ?? '')
    )
    byText('.w1-provseg button', '继承 Claude Code')?.click()
    await waitFor(
      () =>
        one('[aria-label="Provider 模式"] button.on')?.textContent?.includes('继承 Claude Code') ===
        true,
      2500
    )
    check(
      'Provider 可切回继承 CLI',
      one('[aria-label="Provider 模式"] button.on')?.textContent?.includes(
        '继承 Claude Code'
      ) === true,
      one('[aria-label="Provider 模式"] button.on')?.textContent ?? ''
    )
`
