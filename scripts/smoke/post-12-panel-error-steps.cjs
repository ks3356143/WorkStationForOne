// 面板加载错误态 8 个步骤脚本（与 post-11 的 runPage 包装配合，顺序不可调换）。
module.exports = [
  `
      await openFleet()
      await activateTab('团队')
      const err = await waitFor(() => !!one('.w1-teams .w1-loaderr'))
      check(
        '团队列表失败显示错误与重试',
        err && !!one('.w1-teams .w1-loaderr .w1-capmini'),
        one('.w1-teams .w1-loaderr')?.textContent?.slice(0, 60) ?? 'missing'
      )
    `,
  `
      const hadErr = !!one('.w1-teams .w1-loaderr')
      one('.w1-teams .w1-loaderr .w1-capmini')?.click()
      const ok = await waitFor(
        () => (one('.w1-teams')?.textContent ?? '').includes('还没有团队')
      )
      check('团队列表重试后恢复', hadErr && ok, one('.w1-teams')?.textContent?.slice(0, 60) ?? 'missing')
      const noneAnim = one('.w1-teams .w1-fleetnone')
        ? getComputedStyle(one('.w1-teams .w1-fleetnone')).animationName
        : ''
      check('团队空态入场动效', noneAnim === 'w1-empty-in', noneAnim)
      await closeFleet()
    `,
  `
      await openFleet()
      await activateTab('专家')
      const err = await waitFor(() => !!one('.w1-experts .w1-loaderr'))
      check(
        '专家列表失败显示错误与重试',
        err && !!one('.w1-experts .w1-loaderr .w1-capmini'),
        one('.w1-experts .w1-loaderr')?.textContent?.slice(0, 60) ?? 'missing'
      )
    `,
  `
      const hadErr = !!one('.w1-experts .w1-loaderr')
      one('.w1-experts .w1-loaderr .w1-capmini')?.click()
      const ok = await waitFor(
        () => (one('.w1-experts')?.textContent ?? '').includes('还没有专家')
      )
      check('专家列表重试后恢复', hadErr && ok, one('.w1-experts')?.textContent?.slice(0, 60) ?? 'missing')
    `,
  `
      await activateTab('专家')
      const marketBtn = byText('.w1-experts .w1-capmini', '市场')
      if (!marketBtn?.classList.contains('pri')) marketBtn?.click()
      const err = await waitFor(() => !!one('.w1-expmarket .w1-loaderr'))
      check(
        '专家市场失败显示错误与重试',
        err && !!one('.w1-expmarket .w1-loaderr .w1-capmini'),
        one('.w1-expmarket .w1-loaderr')?.textContent?.slice(0, 60) ?? 'missing'
      )
    `,
  `
      const hadErr = !!one('.w1-expmarket .w1-loaderr')
      one('.w1-expmarket .w1-loaderr .w1-capmini')?.click()
      const ok = await waitFor(
        () => (one('.w1-expmarket')?.textContent ?? '').includes('还没有市场源')
      )
      check('专家市场重试后恢复', hadErr && ok, one('.w1-expmarket')?.textContent?.slice(0, 60) ?? 'missing')
      await closeFleet()
    `,
  `
      await openSettings()
      // 探针：渲染层此刻能不能看到抛错的 handler（区分「卡片没重读」与「handler 没生效」）。
      const probeRead = await window.ws.agent
        .getLocalModel()
        .then(() => 'ok', (error) => 'err:' + String(error?.message ?? error))
      // 直接在所有卡片里找错误态：残留的旧面板 / 退场面板会让 currentLocalModel() 选到已经读成功的旧实例。
      const errCard = () => all('.w1-localmodel').find((card) => !!card.querySelector('.w1-loaderr')) ?? null
      const err = await waitFor(() => Boolean(errCard()))
      const localModel = errCard()
      check(
        '本机模型读取失败显示错误与重试',
        err && !!localModel?.querySelector('.w1-loaderr .w1-capmini') && localModel?.querySelector('input')?.disabled === true,
        (localModel?.querySelector('.w1-loaderr')?.textContent ?? 'missing') +
          ' | card=' + Boolean(localModel) +
          ' | cards=' + all('.w1-localmodel').length +
          ' | sheets=' + all('.w1-settings-sheet').length +
          ' | panes=' + all('.w1-setpane').length +
          ' | paneIdx=' + all('.w1-setpane').findIndex((pane) => pane.contains(localModel)) +
          ' | tab=' + (all('.w1-settablabel').find((el) => el.closest('button')?.getAttribute('aria-selected') === 'true')?.textContent?.trim() ?? 'none') +
          ' | probe=' + probeRead +
          ' | sheet=' + Boolean(one('.w1-settings-sheet')) +
          ' | disabled=' + String(localModel?.querySelector('input')?.disabled)
      )
    `,
  `
      const errCard = all('.w1-localmodel').find((card) => !!card.querySelector('.w1-loaderr')) ?? null
      const hadErr = Boolean(errCard)
      errCard?.querySelector('.w1-loaderr .w1-capmini')?.click()
      const ok = await waitFor(
        () =>
          !all('.w1-localmodel').some((card) => !!card.querySelector('.w1-loaderr')) &&
          all('.w1-localmodel').some((card) => card.querySelector('input')?.disabled === false)
      )
      const latestModel = currentLocalModel()
      check('本机模型重试后恢复', hadErr && ok, latestModel?.textContent?.slice(0, 60) ?? 'missing')
      await closeSettings()
    `
]
