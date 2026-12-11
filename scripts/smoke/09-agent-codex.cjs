// 冒烟渲染层脚本片段（3408–3610 行）。整体按顺序拼接后一次注入，改动时不要在这里引入反引号或 ${}。
module.exports = `    // Codex app-server：工作区审批走同一条 preload → 主进程 → 渲染链路
    byText('.w1-provseg button', 'Codex CLI')?.click()
    await waitFor(
      () => one('[aria-label="Provider 目标"] button.on')?.textContent?.includes('Codex') === true,
      2500
    )
    byText('.w1-provseg button', '自定义')?.click()
    await waitFor(() => Boolean(one('input[aria-label="Provider 名称"]')), 2500)
    setValue(one('input[aria-label="Provider 名称"]'), 'Smoke Codex Provider')
    setValue(one('input[aria-label="Provider Base URL"]'), window.__WS_PROVIDER_PROBE_URL__)
    setValue(one('input[aria-label="Provider 模型"]'), 'smoke-codex-model')
    setValue(one('input[aria-label="Provider API Key"]'), 'sk-smoke-codex-secret')
    await waitFor(
      () => {
        const meta = one('.w1-provmeta')?.textContent ?? ''
        return meta.includes('Bearer') && meta.includes('/responses')
      },
      2500
    )
    const providerMeta = one('.w1-provmeta')?.textContent ?? ''
    check(
      'Provider 卡显示鉴权与端点',
      providerMeta.includes('Bearer') && providerMeta.includes('/responses'),
      providerMeta || 'missing'
    )
    byText('.w1-provsave', '保存并启用')?.click()
    await waitFor(
      () => (one('.w1-provstatus')?.textContent ?? '').includes('已加密保存'),
      3000
    )
    check(
      'Codex Provider 加密保存并启用',
      (one('.w1-provstatus')?.textContent ?? '').includes('已加密保存'),
      one('.w1-provstatus')?.textContent ?? ''
    )
    byText('.w1-provtest', '测试连接')?.click()
    const probeOk = await waitFor(
      () => (one('.w1-provtestresult.ok')?.textContent ?? '').includes('连接正常'),
      4000
    )
    check(
      'Provider 测试连接成功',
      probeOk && (one('.w1-provtestresult.ok')?.textContent ?? '').includes('ms'),
      one('.w1-provtestresult')?.textContent ?? 'missing'
    )
    byText('.w1-provmodelrow button', '拉取模型')?.click()
    const modelsLoaded = await waitFor(
      () => Boolean(byText('.w1-provmodels button', 'smoke-model-a')),
      4000
    )
    check(
      'Provider 模型列表可拉取',
      modelsLoaded && (one('.w1-provmodels')?.textContent ?? '').includes('smoke-model-b'),
      one('.w1-provmodels')?.textContent?.slice(0, 120) ?? 'missing'
    )
    byText('.w1-provmodels button', 'smoke-model-a')?.click()
    await waitFor(
      () => (one('input[aria-label="Provider 模型"]')?.value ?? '') === 'smoke-model-a',
      2000
    )
    check(
      '选择模型会回填输入框',
      (one('input[aria-label="Provider 模型"]')?.value ?? '') === 'smoke-model-a',
      one('input[aria-label="Provider 模型"]')?.value ?? 'missing'
    )
    setValue(one('input[aria-label="Provider Base URL"]'), 'http://127.0.0.1:23339')
    await waitFor(
      () => (one('input[aria-label="Provider Base URL"]')?.value ?? '') === 'http://127.0.0.1:23339',
      2000
    )
    byText('.w1-provtest', '测试连接')?.click()
    const probeFailed = await waitFor(
      () => Boolean(one('.w1-provtestresult.fail')),
      5000
    )
    check(
      'Provider 测试连接失败有原因',
      probeFailed && /连接|超时|凭据|端点/.test(one('.w1-provtestresult.fail')?.textContent ?? ''),
      one('.w1-provtestresult.fail')?.textContent ?? 'missing'
    )

    setValue(one('input[aria-label="Provider Base URL"]'), window.__WS_PROVIDER_PROBE_URL__)
    setValue(one('input[aria-label="Provider 模型"]'), 'missing-model')
    await waitFor(
      () => (one('input[aria-label="Provider 模型"]')?.value ?? '') === 'missing-model',
      2000
    )
    byText('.w1-provtest', '测试连接')?.click()
    const modelFail = await waitFor(
      () =>
        (one('.w1-provtestresult.fail')?.textContent ?? '').includes('模型不可用') &&
        (one('.w1-provtestresult.fail')?.textContent ?? '').includes('模型名'),
      4000
    )
    check(
      'Provider 测试连接提示模型不可用',
      modelFail,
      one('.w1-provtestresult.fail')?.textContent?.slice(0, 120) ?? 'missing'
    )

    setValue(one('input[aria-label="Provider Base URL"]'), window.__WS_PROVIDER_PROBE_URL__ + '/anthropic')
    setValue(one('input[aria-label="Provider 模型"]'), 'smoke-model-a')
    await waitFor(
      () => (one('input[aria-label="Provider 模型"]')?.value ?? '') === 'smoke-model-a',
      2000
    )
    byText('.w1-provtest', '测试连接')?.click()
    const protocolFail = await waitFor(
      () =>
        (one('.w1-provtestresult.fail')?.textContent ?? '').includes('协议') &&
        (one('.w1-provtestresult.fail')?.textContent ?? '').includes('Responses'),
      4000
    )
    check(
      'Provider 测试连接提示协议错配',
      protocolFail,
      one('.w1-provtestresult.fail')?.textContent?.slice(0, 160) ?? 'missing'
    )

    byText('.w1-settabs button', '能力中心')?.click()
    await waitFor(() => !!one('.w1-cap') && !!one('.w1-capnav'), 3000)
    const capabilityWidthReady = await waitFor(
      () => Math.abs((one('.w1-settings-sheet')?.getBoundingClientRect().width ?? 0) - 1040) < 1,
      2500
    )
    check(
      '设置能力中心平滑扩展到 1040px 且无横向溢出',
      capabilityWidthReady && document.documentElement.scrollWidth <= innerWidth,
      String(one('.w1-settings-sheet')?.getBoundingClientRect().width ?? 0)
    )
    check(
      '设置里有能力中心五分区',
      all('.w1-capnav [role="tab"]').length === 5 &&
        !!one('.w1-capnavwrap [role="tabpanel"]') &&
        (one('.w1-capscope')?.textContent ?? '').includes('应用私有'),
      one('.w1-capnav')?.textContent ?? 'missing'
    )
    byText('.w1-capnav button', '推荐')?.click()
    await waitFor(() => all('.w1-caprow.rec').length === 26, 4000)
    check(
      '推荐页展示精选 CLI 清单',
      all('.w1-caprow.rec').length === 26 &&
        (one('.w1-cap')?.textContent ?? '').includes('ripgrep') &&
        (one('.w1-cap')?.textContent ?? '').includes('winget install --id'),
      String(all('.w1-caprow.rec').length)
    )
    const recSearch = one('.w1-capsearch')
    setValue(recSearch, 'ripgrep')
    await waitFor(
      () =>
        all('.w1-caprow.rec').length === 1 &&
        (one('.w1-caprow.rec')?.textContent ?? '').includes('ripgrep'),
      2500
    )
    check(
      '推荐页可按关键词过滤',
      all('.w1-caprow.rec').length === 1 &&
        (one('.w1-caprow.rec')?.textContent ?? '').includes('ripgrep'),
      String(all('.w1-caprow.rec').length)
    )
    setValue(recSearch, '')
    await waitFor(() => all('.w1-caprow.rec').length === 26, 2500)
    byText('.w1-capsort button', '系统')?.click()
    await waitFor(() => all('.w1-caprow.rec').length === 4, 2500)
    check('推荐页可按分类过滤', all('.w1-caprow.rec').length === 4, String(all('.w1-caprow.rec').length))
    byText('.w1-capsort button', '全部')?.click()
    await waitFor(() => all('.w1-caprow.rec .w1-capbadge').length === 23, 2500)
    check(
      '推荐页显示安装状态徽标',
      all('.w1-caprow.rec .w1-capbadge').length === 23,
      String(all('.w1-caprow.rec .w1-capbadge').length)
    )
    one('.w1-caprow.rec .w1-capmini[aria-label*="复制"]')?.click()
    const recCopyToast = await waitFor(
      () => (one('.w1-toast')?.textContent ?? '').includes('已复制 winget install'),
      2000
    )
    check('推荐页可复制安装命令', recCopyToast, one('.w1-toast')?.textContent ?? 'missing')
    check(
      '推荐页环境依赖行带双源选择',
      all('.w1-caprow.runtime').length === 3 &&
        all('.w1-caprow.runtime .w1-capsrcseg').every((seg) => seg.querySelectorAll('button').length === 2),
      String(all('.w1-caprow.runtime').length)
    )
    const nodeRuntimeRow = all('.w1-caprow.runtime').find((row) => (row.textContent ?? '').includes('node / npx'))
    const nodeSystemBtn = [...(nodeRuntimeRow?.querySelectorAll('.w1-capsrcseg button') ?? [])].find((b) => (b.textContent ?? '').startsWith('系统'))
    nodeSystemBtn?.click()
    const sourceToast = await waitFor(() => (one('.w1-toast')?.textContent ?? '').includes('node 生效源：系统'), 2000)
    check('环境依赖可切换生效源', sourceToast, one('.w1-toast')?.textContent ?? 'missing')
    check(
      '环境依赖托管安装入口存在',
      Boolean(nodeRuntimeRow?.querySelector('.w1-capmini[aria-label="安装 node 托管版本"]')),
      nodeRuntimeRow?.textContent?.slice(0, 80) ?? 'missing'
    )
    check(
      '推荐页 MCP 推荐组渲染',
      all('.w1-caprow.mcp-rec').length === 3 &&
        (one('.w1-caprow.mcp-rec')?.textContent ?? '').includes('无鉴权'),
      String(all('.w1-caprow.mcp-rec').length)
    )
    one('.w1-caprow.mcp-rec .w1-capmini[aria-label="添加 DeepWiki"]')?.click()
    const deepwikiAdded = await waitFor(async () => {
      const list = await window.ws.capability.mcp.list()
      const server = list.find((item) => item.url === 'https://mcp.deepwiki.com/mcp')
      return Boolean(server) && server.enabled === false && server.trusted === false
    }, 4000)
    check('MCP 推荐一键添加且默认停用未信任', deepwikiAdded, 'deepwiki')
    const deepwikiRow = (await window.ws.capability.mcp.list()).find(
      (item) => item.url === 'https://mcp.deepwiki.com/mcp'
    )
    if (deepwikiRow) await window.ws.capability.mcp.remove(deepwikiRow.id)
    check(
      '技能库推荐带添加源入口',
      all('.w1-caprow.skill-rec').length === 1 &&
        Boolean(one('.w1-caprow.skill-rec .w1-capmini[aria-label*="添加插件源"]')),
      one('.w1-caprow.skill-rec')?.textContent?.slice(0, 60) ?? 'missing'
    )
    byText('.w1-capnav button', '插件')?.click()
    await waitFor(
      () =>
        (one('.w1-capsrcblock')?.textContent ?? '').includes('SOURCES') &&
        (one('.w1-capsrcblock')?.textContent ?? '').includes('从本机导入') &&
        (one('.w1-capsrcblock')?.textContent ?? '').includes('添加源'),
      2500
    )
    check(
      '插件页有源管理与本机导入入口',
      (one('.w1-capsrcblock')?.textContent ?? '').includes('SOURCES') &&
        (one('.w1-capsrcblock')?.textContent ?? '').includes('从本机导入') &&
        (one('.w1-capsrcblock')?.textContent ?? '').includes('添加源'),
      one('.w1-capsrcblock')?.textContent?.slice(0, 80) ?? 'missing'
    )`
