// 冒烟渲染层脚本片段（3611–4121 行）。整体按顺序拼接后一次注入，改动时不要在这里引入反引号或 ${}。
module.exports = `    // 按钮在源面板的 header 里；文本含 JSX 换行，用 includes 匹配
    const scanButton = all('.w1-capsrcblock .w1-capmini').find((button) =>
      (button.textContent ?? '').includes('从本机导入')
    )
    scanButton?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    // 导入面板是第二块 .w1-capsrcblock，必须查全部节点
    const panelText = () => all('.w1-capsrcblock').map((el) => el.textContent ?? '').join(' | ')
    const importPanel = await waitFor(() => panelText().includes('IMPORT FROM MACHINE'), 4000)
    check(
      '本机导入面板列出两个 Agent',
      importPanel && panelText().includes('Claude') && panelText().includes('Codex'),
      panelText().slice(-120)
    )
    byText('.w1-capsrcblock .w1-capmini', '关闭')?.click()
    // 已安装区按 Agent 分段，Codex 半区读私有 codex-home
    const installed = await window.ws.capability.installedPlugins()
    check(
      '已安装列表接口按 Agent 返回插件',
      Array.isArray(installed) &&
        installed.every((item) => item.agent === 'claude' || item.agent === 'codex'),
      'count=' + installed.length + ' ' + installed.map((item) => item.agent + ':' + item.id).join(', ')
    )
    byText('.w1-capseg button', 'Codex')?.click()
    await waitFor(
      () => byText('.w1-capseg button', 'Codex')?.getAttribute('aria-pressed') === 'true',
      2500
    )
    check(
      '已安装区可切到 Codex 分段',
      (one('.w1-cap')?.textContent ?? '').includes('Codex'),
      one('.w1-cap')?.textContent?.slice(0, 60) ?? 'missing'
    )
    byText('.w1-capseg button', '全部')?.click()
    byText('.w1-capseg button', '市场')?.click()
    const marketLoaded = await waitFor(
      () => (one('.w1-capcard')?.textContent ?? '').includes('demo-skill'),
      5000
    )
    check(
      'Claude 市场清单可读取',
      marketLoaded,
      one('.w1-capgrid')?.textContent?.slice(0, 80) ?? 'missing'
    )
    one('.w1-capcard .w1-capmini.pri')?.click()
    await waitFor(
      () => (one('.w1-capcard')?.textContent ?? '').includes('已安装'),
      5000
    )
    check('市场插件可一键安装到私有目录', (one('.w1-capcard')?.textContent ?? '').includes('已安装'))

    byText('.w1-capseg button', '已安装')?.click()
    await waitFor(() => Boolean(byText('.w1-caprow', 'demo-skill')), 3000)
    const skillRow = byText('.w1-caprow', 'demo-skill')
    check('已安装列表显示私有插件', Boolean(skillRow), skillRow?.textContent ?? 'missing')
    // 启用开关只有一个入口：技能页
    byText('.w1-capnav button', '技能')?.click()
    await waitFor(() => Boolean(byText('.w1-caprow', 'demo-skill')), 3000)
    byText('.w1-caprow', 'demo-skill')?.querySelector('.w1-setbtn')?.click()
    const skillEnabled = await waitFor(
      () => (byText('.w1-caprow', 'demo-skill')?.textContent ?? '').includes('已启用'),
      5000
    )
    const skillState = await window.ws.capability.skills.list()
    check(
      '技能页启用插件并落库',
      skillEnabled && skillState.length === 1 && skillState[0].enabled === true,
      JSON.stringify(skillState.map((item) => [item.name, item.enabled]))
    )
    byText('.w1-capnav button', '插件')?.click()
    await waitFor(() => Boolean(byText('.w1-caphead .w1-capmini', '本地导入')), 2500)

    byText('.w1-caphead .w1-capmini', '本地导入')?.click()
    const localSkillReady = await waitFor(
      () => Boolean(byText('.w1-caprow', 'local-skill')),
      4000
    )
    const localDetailButton = [
      ...(byText('.w1-caprow', 'local-skill')?.querySelectorAll('.w1-capmini') ?? [])
    ].find((button) => button.textContent === '详情')
    localDetailButton?.click()
    const localDocReady = await waitFor(
      () => (one('.w1-skilldoc pre')?.textContent ?? '').includes('Local smoke skill'),
      3000
    )
    check(
      '本地 SKILL.md 可导入并查看源文件',
      localSkillReady && localDocReady,
      one('.w1-skilldetail')?.textContent?.slice(0, 120) ?? 'missing'
    )
    await waitFor(() => {
      const buttons = [
        ...(byText('.w1-caprow', 'local-skill')?.querySelectorAll('.w1-capmini') ?? [])
      ]
      return buttons.length > 0 && buttons.every((button) => !button.disabled)
    }, 3000)
    const localRemove = [
      ...(byText('.w1-caprow', 'local-skill')?.querySelectorAll('.w1-capmini') ?? [])
    ].find((button) => button.textContent === '移除')
    localRemove?.click()
    await waitFor(
      () =>
        [...(byText('.w1-caprow', 'local-skill')?.querySelectorAll('.w1-capmini') ?? [])].some(
          (button) => button.textContent === '确认移除'
        ),
      2000
    )
    ;[
      ...(byText('.w1-caprow', 'local-skill')?.querySelectorAll('.w1-capmini') ?? [])
    ].find((button) => button.textContent === '确认移除')?.click()
    const localRemoved = await waitFor(() => !byText('.w1-caprow', 'local-skill'), 3000)
    const localList = await window.ws.capability.skills.list()
    check(
      '本地技能可从私有目录移除',
      localRemoved && localList.length === 1,
      JSON.stringify(localList.map((item) => item.name))
    )

    byText('.w1-capnav button', 'MCP')?.click()
    await waitFor(
      () =>
        (one('.w1-cap')?.textContent ?? '').includes('Codex app-server') &&
        (one('.w1-cap')?.textContent ?? '').includes('密钥只进子进程环境'),
      2500
    )
    check(
      '外部 MCP 说明包含 Codex Provider 会话',
      (one('.w1-cap')?.textContent ?? '').includes('Codex app-server') &&
        (one('.w1-cap')?.textContent ?? '').includes('密钥只进子进程环境'),
      one('.w1-capnote')?.textContent?.slice(0, 100) ?? 'missing'
    )
    const memoryCard = byText('.w1-capcard', 'Memory')
    memoryCard?.querySelector('.w1-capmini.pri')?.click()
    const memoryRowReady = await waitFor(
      () => Boolean(byText('.w1-caprow', 'Memory')),
      4000
    )
    byText('.w1-caprow', 'Memory')?.querySelector('.w1-setbtn')?.click()
    await waitFor(
      () =>
        (byText('.w1-caprow', 'Memory')?.querySelector('.w1-setbtn')?.textContent ?? '') ===
        '确认信任并启用',
      2000
    )
    byText('.w1-caprow', 'Memory')?.querySelector('.w1-setbtn')?.click()
    const memoryEnabled = await waitFor(
      () =>
        (byText('.w1-caprow', 'Memory')?.querySelector('.w1-setbtn')?.textContent ?? '') ===
        '已启用',
      3000
    )
    const mcpState = await window.ws.capability.mcp.list()
    check(
      '内置 MCP 可添加、信任并启用',
      memoryRowReady &&
        memoryEnabled &&
        mcpState.some((server) => server.catalogId === 'memory' && server.enabled),
      JSON.stringify(mcpState.map((server) => [server.name, server.enabled]))
    )

    // 环境自检搬到了内置工具页，随原生开关一起断言（见下方）

    byText('.w1-caphead .w1-capmini', '导出')?.click()
    const exportReady = await waitFor(
      () => (one('.w1-capjson')?.value ?? '').includes('mcpServers'),
      3000
    )
    const exportText = one('.w1-capjson')?.value ?? ''
    check(
      'MCP JSON 导出包含 Server 且不导密钥值',
      exportReady && exportText.includes('"Memory"') && !exportText.includes('Bearer '),
      exportText.slice(0, 100)
    )
    byText('.w1-capform .w1-capmini', '取消')?.click()
    await waitFor(() => !one('.w1-capjson'), 2000)

    byText('.w1-caphead .w1-capmini', '导入')?.click()
    await waitFor(() => !!one('.w1-capjson'), 2000)
    setValue(
      one('.w1-capjson'),
      JSON.stringify({
        mcpServers: {
          Imported: { command: 'node', args: [window.__WS_MCP_STUB__] }
        }
      })
    )
    byText('.w1-capform .w1-capmini.pri', '导入')?.click()
    const importedReady = await waitFor(
      () => Boolean(byText('.w1-caprow', 'Imported')),
      4000
    )
    check(
      'MCP JSON 导入生成停用 Server',
      importedReady,
      one('.w1-caplist')?.textContent?.slice(-80) ?? 'missing'
    )
    for (let index = 0; index < 2; index += 1) {
      const remove = [
        ...(byText('.w1-caprow', 'Imported')?.querySelectorAll('.w1-capmini') ?? [])
      ].find((button) => button.textContent === '移除' || button.textContent === '确认移除')
      remove?.click()
      await waitFor(
        () =>
          !byText('.w1-caprow', 'Imported') ||
          [...(byText('.w1-caprow', 'Imported')?.querySelectorAll('.w1-capmini') ?? [])].some(
            (button) => button.textContent === '确认移除'
          ),
        2000
      )
    }
    await waitFor(() => !byText('.w1-caprow', 'Imported'), 3000)

    byText('.w1-caphead .w1-capmini.pri', '自定义 Server')?.click()
    await waitFor(() => !!one('.w1-capform'), 2000)
    setValue(one('input[aria-label="MCP 名称"]'), 'Stub MCP')
    setValue(one('input[aria-label="MCP 命令"]'), 'node')
    setValue(one('textarea[aria-label="MCP 参数"]'), window.__WS_MCP_STUB__)
    byText('.w1-capform .w1-capmini.pri', '添加 Server')?.click()
    const stubAdded = await waitFor(() => Boolean(byText('.w1-caprow', 'Stub MCP')), 4000)
    check('自定义 MCP 可添加', stubAdded, one('.w1-caplist')?.textContent?.slice(-80) ?? 'missing')

    byText('.w1-caphead .w1-capmini.pri', '自定义 Server')?.click()
    await waitFor(() => !!one('.w1-capform'), 2000)
    setValue(one('input[aria-label="MCP 名称"]'), 'OAuth UI')
    setValue(one('select[aria-label="MCP 传输方式"]'), 'http')
    await waitFor(() => Boolean(one('input[aria-label="MCP URL"]')), 2000)
    setValue(one('input[aria-label="MCP URL"]'), 'https://example.com/mcp')
    setValue(one('select[aria-label="MCP 认证方式"]'), 'oauth')
    await waitFor(() => !one('textarea[aria-label="MCP 请求头"]'), 2000)
    check('选择 OAuth 后隐藏请求头输入', !one('textarea[aria-label="MCP 请求头"]'))
    byText('.w1-capform .w1-capmini.pri', '添加 Server')?.click()
    await waitFor(() => Boolean(byText('.w1-caprow', 'OAuth UI')), 4000)
    const oauthRow = byText('.w1-caprow', 'OAuth UI')
    const oauthButtons = [...(oauthRow?.querySelectorAll('.w1-capmini') ?? [])].map(
      (button) => button.textContent
    )
    check(
      'OAuth Server 显示未登录与登录入口',
      (oauthRow?.textContent ?? '').includes('OAuth · 未登录') && oauthButtons.includes('登录'),
      oauthRow?.textContent?.slice(0, 100) ?? 'missing'
    )
    for (let index = 0; index < 2; index += 1) {
      const remove = [...(byText('.w1-caprow', 'OAuth UI')?.querySelectorAll('.w1-capmini') ?? [])].find(
        (button) => button.textContent === '移除' || button.textContent === '确认移除'
      )
      remove?.click()
      await waitFor(
        () =>
          !byText('.w1-caprow', 'OAuth UI') ||
          [...(byText('.w1-caprow', 'OAuth UI')?.querySelectorAll('.w1-capmini') ?? [])].some(
            (button) => button.textContent === '确认移除'
          ),
        2000
      )
    }
    await waitFor(() => !byText('.w1-caprow', 'OAuth UI'), 3000)

    byText('.w1-caprow', 'Stub MCP')?.querySelector('.w1-setbtn')?.click()
    await waitFor(
      () =>
        (byText('.w1-caprow', 'Stub MCP')?.querySelector('.w1-setbtn')?.textContent ?? '') ===
        '确认信任并启用',
      2000
    )
    byText('.w1-caprow', 'Stub MCP')?.querySelector('.w1-setbtn')?.click()
    await waitFor(
      () =>
        (byText('.w1-caprow', 'Stub MCP')?.querySelector('.w1-setbtn')?.textContent ?? '') ===
        '已启用',
      2000
    )
    const stubTestButton = [
      ...(byText('.w1-caprow', 'Stub MCP')?.querySelectorAll('.w1-capmini') ?? [])
    ].find((button) => button.textContent === '测试')
    stubTestButton?.click()
    const stubTested = await waitFor(() => {
      const row = byText('.w1-caprow', 'Stub MCP')
      const text = row?.textContent ?? ''
      return text.includes('已连接') && text.includes('echo') && text.includes('stub_status')
    }, 5000)
    check(
      '外部 MCP 可测试连接并列出工具',
      stubTested,
      byText('.w1-caprow', 'Stub MCP')?.textContent?.slice(-120) ?? 'missing'
    )

    const stubToolsButton = [
      ...(byText('.w1-caprow', 'Stub MCP')?.querySelectorAll('.w1-capmini') ?? [])
    ].find((button) => button.textContent?.startsWith('工具'))
    stubToolsButton?.click()
    const toolsVisible = await waitFor(() => all('.w1-captool').length === 2, 2000)
    await waitFor(
      () => all('.w1-captoolseg button').every((button) => !button.disabled),
      3000
    )
    const allowButton = [
      ...(byText('.w1-captool', 'echo')?.querySelectorAll('.w1-captoolseg button') ?? [])
    ].find((button) => button.textContent === '自动')
    allowButton?.click()
    const allowSaved = await waitFor(async () => {
      const list = await window.ws.capability.mcp.list()
      return (
        list
          .find((server) => server.name === 'Stub MCP')
          ?.tools.find((tool) => tool.name === 'echo')?.approval === 'allow'
      )
    }, 3000)
    await waitFor(
      () => all('.w1-captoolseg button').every((button) => !button.disabled),
      3000
    )
    const denyButton = [
      ...(byText('.w1-captool', 'stub_status')?.querySelectorAll('.w1-captoolseg button') ?? [])
    ].find((button) => button.textContent === '禁止')
    denyButton?.click()
    const denySaved = await waitFor(async () => {
      const list = await window.ws.capability.mcp.list()
      const stub = list.find((server) => server.name === 'Stub MCP')
      return (
        stub?.tools.find((tool) => tool.name === 'stub_status')?.approval === 'deny' &&
        stub.tools.find((tool) => tool.name === 'echo')?.approval === 'allow'
      )
    }, 3000)
    check(
      'MCP 工具级权限可设置',
      toolsVisible && allowSaved && denySaved,
      byText('.w1-captoolpanel', '工具级权限')?.textContent?.slice(0, 120) ?? 'missing'
    )

    // HTTP 外部 MCP：真实 Streamable HTTP + 加密请求头
    byText('.w1-caphead .w1-capmini.pri', '自定义 Server')?.click()
    await waitFor(() => !!one('.w1-capform'), 2000)
    setValue(one('input[aria-label="MCP 名称"]'), 'HTTP MCP')
    setValue(one('select[aria-label="MCP 传输方式"]'), 'http')
    await waitFor(() => Boolean(one('input[aria-label="MCP URL"]')), 2000)
    setValue(one('input[aria-label="MCP URL"]'), window.__WS_MCP_PROBE_URL__ + '/mcp')
    setValue(one('textarea[aria-label="MCP 请求头"]'), 'X-Smoke-Key=smoke-secret')
    byText('.w1-capform .w1-capmini.pri', '添加 Server')?.click()
    const httpAdded = await waitFor(() => Boolean(byText('.w1-caprow', 'HTTP MCP')), 4000)
    byText('.w1-caprow', 'HTTP MCP')?.querySelector('.w1-setbtn')?.click()
    await waitFor(
      () =>
        (byText('.w1-caprow', 'HTTP MCP')?.querySelector('.w1-setbtn')?.textContent ?? '') ===
        '确认信任并启用',
      2000
    )
    byText('.w1-caprow', 'HTTP MCP')?.querySelector('.w1-setbtn')?.click()
    await waitFor(
      () =>
        (byText('.w1-caprow', 'HTTP MCP')?.querySelector('.w1-setbtn')?.textContent ?? '') ===
        '已启用',
      2000
    )
    const httpTestButton = [
      ...(byText('.w1-caprow', 'HTTP MCP')?.querySelectorAll('.w1-capmini') ?? [])
    ].find((button) => button.textContent === '测试')
    httpTestButton?.click()
    const httpTested = await waitFor(() => {
      const text = byText('.w1-caprow', 'HTTP MCP')?.textContent ?? ''
      return text.includes('已连接') && text.includes('http_echo') && text.includes('http_write')
    }, 5000)
    const httpState = await window.ws.capability.mcp.list()
    const httpServer = httpState.find((server) => server.name === 'HTTP MCP')
    check(
      'HTTP 外部 MCP 可测试连接并列出工具',
      httpAdded &&
        httpTested &&
        httpServer?.transport === 'http' &&
        httpServer?.tools.some((tool) => tool.name === 'http_write'),
      byText('.w1-caprow', 'HTTP MCP')?.textContent?.slice(-120) ?? 'missing'
    )

    await waitFor(() => {
      const buttons = [...(byText('.w1-caprow', 'Stub MCP')?.querySelectorAll('.w1-capmini') ?? [])]
      return buttons.length > 0 && buttons.every((button) => !button.disabled)
    }, 3000)
    const firstRemove = [
      ...(byText('.w1-caprow', 'Stub MCP')?.querySelectorAll('.w1-capmini') ?? [])
    ].find((button) => button.textContent === '移除')
    firstRemove?.click()
    await waitFor(
      () =>
        [...(byText('.w1-caprow', 'Stub MCP')?.querySelectorAll('.w1-capmini') ?? [])].some(
          (button) => button.textContent === '确认移除'
        ),
      2000
    )
    const confirmRemove = [
      ...(byText('.w1-caprow', 'Stub MCP')?.querySelectorAll('.w1-capmini') ?? [])
    ].find((button) => button.textContent === '确认移除')
    confirmRemove?.click()
    const stubRemoved = await waitFor(() => !byText('.w1-caprow', 'Stub MCP'), 3000)
    const remainingMcp = await window.ws.capability.mcp.list()
    check(
      '自定义 MCP 可移除且不残留',
      stubRemoved &&
        remainingMcp.length === 2 &&
        remainingMcp.some((server) => server.catalogId === 'memory') &&
        remainingMcp.some(
          (server) => server.name === 'HTTP MCP' && server.transport === 'http'
        ),
      JSON.stringify(remainingMcp.map((server) => [server.name, server.transport]))
    )

    byText('.w1-caphead .w1-capmini.pri', '自定义 Server')?.click()
    await waitFor(() => !!one('.w1-capform'), 2000)
    setValue(one('input[aria-label="MCP 名称"]'), 'Codex Only')
    setValue(one('select[aria-label="MCP 归属的 Agent"]'), 'codex')
    await waitFor(() => Boolean(one('input[aria-label="MCP 命令"]')), 2000)
    setValue(one('input[aria-label="MCP 命令"]'), 'node')
    setValue(one('textarea[aria-label="MCP 参数"]'), window.__WS_MCP_STUB__)
    byText('.w1-capform .w1-capmini.pri', '添加 Server')?.click()
    const codexOnlyAdded = await waitFor(() => Boolean(byText('.w1-caprow', 'Codex Only')), 4000)
    const codexOnlyState = await window.ws.capability.mcp.list()
    const codexOnly = codexOnlyState.find((server) => server.name === 'Codex Only')
    check(
      '外部 MCP 可限定为单一 Agent',
      codexOnlyAdded &&
        codexOnly?.targets === 'codex' &&
        (byText('.w1-caprow', 'Codex Only')?.textContent ?? '').includes('仅 Codex'),
      JSON.stringify(codexOnly?.targets ?? 'missing')
    )

    const codexOnlyRemove = [
      ...(byText('.w1-caprow', 'Codex Only')?.querySelectorAll('.w1-capmini') ?? [])
    ].find((button) => button.textContent === '移除')
    codexOnlyRemove?.click()
    await waitFor(
      () =>
        [...(byText('.w1-caprow', 'Codex Only')?.querySelectorAll('.w1-capmini') ?? [])].some(
          (button) => button.textContent === '确认移除'
        ),
      2000
    )
    ;[
      ...(byText('.w1-caprow', 'Codex Only')?.querySelectorAll('.w1-capmini') ?? [])
    ]
      .find((button) => button.textContent === '确认移除')
      ?.click()
    await waitFor(() => !byText('.w1-caprow', 'Codex Only'), 3000)

    byText('.w1-capnav button', '插件')?.click()
    await waitFor(() => Boolean(byText('.w1-caphead .w1-capmini', '本地导入')), 2500)
    // 插件源与更新检查：走主进程真实服务，不联网
    const pluginSourcesBefore = await window.ws.capability.pluginSources()
    check(
      '插件源接口可用',
      Array.isArray(pluginSourcesBefore),
      String(pluginSourcesBefore.length)
    )
    const localScan = await window.ws.capability.scanLocalPlugins()
    const claudeScan = localScan.find((item) => item.agent === 'claude')
    const codexScan = localScan.find((item) => item.agent === 'codex')
    check(
      '本机插件扫描读到两个 Agent 的市场与插件',
      localScan.length === 2 &&
        claudeScan?.detected === true &&
        claudeScan.marketplaces.some((item) => item.name === 'smoke-market') &&
        claudeScan.plugins.some((item) => item.id === 'smoke-plugin@smoke-market') &&
        codexScan?.detected === true &&
        codexScan.marketplaces.some((item) => item.name === 'smoke-market') &&
        codexScan.plugins.some((item) => item.id === 'smoke-plugin@smoke-market'),
      JSON.stringify({
        claude: [claudeScan?.marketplaces.length, claudeScan?.plugins.length],
        codex: [codexScan?.marketplaces.length, codexScan?.plugins.length]
      })
    )


    // 更新横幅：注册一个版本更高的本地源，让真实候选出现并走完整 UI
    await window.ws.capability.addPluginSource({
      name: 'smoke-update',
      url: window.__WS_UPDATE_SOURCE__
    })
    const detected = await window.ws.capability.checkUpdates()
    check(
      '启动更新检查产出真实候选',
      detected.some((item) => item.name === 'demo-skill' && item.latest === '1.2.0'),
      JSON.stringify(detected)
    )

    byText('.w1-capnav button', '插件')?.click()
    await waitFor(() => Boolean(byText('.w1-caphead .w1-capmini', '本地导入')), 2500)
    const banner = await waitFor(() => Boolean(one('.w1-capupdate')), 3000)
    const applyButton = byText('.w1-capupdate .w1-capmini', '全部更新')
    check(
      '更新横幅出现「全部更新」按钮',
      banner && Boolean(applyButton),
      one('.w1-capupdate')?.textContent?.slice(0, 120) ?? 'missing'
    )
    check(
      '能力中心有检查更新入口',
      (one('.w1-capnav')?.textContent ?? '').includes('检查更新'),
      one('.w1-capnav')?.textContent?.slice(0, 80) ?? 'missing'
    )

    // 批量更新：成功与失败要各自独立，失败项带原因且不拖垮其它条目
    const updateSkill = (await window.ws.capability.skills.list()).find(
      (item) => item.name === 'demo-skill'
    )
    const updateOutcome = await window.ws.capability.applyUpdates([
      {
        kind: 'plugin',
        id: updateSkill?.id ?? 'demo-skill@wsfo-official',
        name: 'demo-skill',
        agent: 'claude',
        current: '1.0.0',
        latest: '1.1.0'
      },
      {
        kind: 'mcp',
        id: 'missing-server',
        name: 'Missing',
        current: '0.0.1',
        latest: '0.0.2'
      }
    ])
    const updatedSkill = (await window.ws.capability.skills.list()).find(
      (item) => item.name === 'demo-skill'
    )
    check(
      '批量更新分发到插件并写入新版本',
      updateOutcome.updated.some((item) => item.name === 'demo-skill') &&
        updatedSkill?.version === '1.1.0',
      JSON.stringify({ updated: updateOutcome.updated, version: updatedSkill?.version })
    )
    check(
      '单条更新失败不影响其它条目',
      updateOutcome.failed.length === 1 &&
        updateOutcome.failed[0].id === 'missing-server' &&
        Boolean(updateOutcome.failed[0].reason),
      JSON.stringify(updateOutcome.failed)
    )
`
