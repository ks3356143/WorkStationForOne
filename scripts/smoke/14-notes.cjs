// 冒烟渲染层脚本片段（5560–5727 行）。整体按顺序拼接后一次注入，改动时不要在这里引入反引号或 ${}。
module.exports = `    // 笔记详情：编辑正文、改标签、删除
    const noteRow = all('.w1-nvrowbtn')[0]
    noteRow?.click()
    await waitFor(() => Boolean(one('.w1-notedetail-text')), 3000)
    const detail = one('.w1-notedetail')
    check('笔记行可打开详情', Boolean(detail) && !!one('.w1-notedetail-text'))
    const noteTabbables = [...(detail?.querySelectorAll(
      'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
    ) ?? [])].filter((node) => !node.closest('[inert]'))
    const firstNoteTabbable = noteTabbables[0]
    const lastNoteTabbable = noteTabbables.at(-1)
    lastNoteTabbable?.focus()
    lastNoteTabbable?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    check('笔记详情 Tab 从末项回到首项', document.activeElement === firstNoteTabbable)
    firstNoteTabbable?.focus()
    firstNoteTabbable?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true })
    )
    check('笔记详情 Shift Tab 从首项回到末项', document.activeElement === lastNoteTabbable)
    const detailText = one('.w1-notedetail-text')
    const originalText = detailText?.value ?? ''
    setValue(detailText, originalText + '［冒烟改写］')
    await waitFor(() => (one('.w1-notedetail-text')?.value ?? '').includes('冒烟改写'), 1000)
    byText('.w1-notedetail .w1-pb.pri', '保存修改')?.click()
    await waitFor(
      () => !one('.w1-notedetail') && (one('.w1-nvlist')?.textContent ?? '').includes('冒烟改写'),
      3000
    )
    // 焦点归位发生在退场动画之后，单独等一次，避免读到 body。
    await waitFor(
      () =>
        document.activeElement?.getAttribute('data-note-id') ===
        noteRow?.getAttribute('data-note-id'),
      2000
    )
    check(
      '笔记编辑后列表同步',
      !one('.w1-notedetail') && (one('.w1-nvlist')?.textContent ?? '').includes('冒烟改写'),
      (one('.w1-nvrow')?.textContent ?? '').slice(0, 40)
    )
    check(
      '笔记详情关闭后焦点回到入口行',
      document.activeElement?.getAttribute('data-note-id') === noteRow?.getAttribute('data-note-id'),
      String(document.activeElement?.getAttribute('data-note-id'))
    )

    // 删除：详情里连点两次确认，删掉刚才那条
    all('.w1-nvrowbtn')[0]?.click()
    await waitFor(() => Boolean(one('.w1-notedetail-text')), 3000)
    byText('.w1-notedetail-del', '删除')?.click()
    await waitFor(() => Boolean(byText('.w1-notedetail-del', '再次点击确认删除')), 2000)
    byText('.w1-notedetail-del', '再次点击确认删除')?.click()
    await waitFor(
      () => !one('.w1-notedetail') && !(one('.w1-nvlist')?.textContent ?? '').includes('冒烟改写'),
      3000
    )
    check(
      '笔记删除后从列表消失',
      !one('.w1-notedetail') && !(one('.w1-nvlist')?.textContent ?? '').includes('冒烟改写'),
      String(all('.w1-nvrow').length)
    )

    // 笔记转卡：详情里点「变成卡片」应跳到学习视图并留下这张卡
    all('.w1-nvrowbtn')[0]?.click()
    await waitFor(() => Boolean(one('.w1-notedetail-text')), 3000)
    const noteTitle = (one('.w1-notedetail-text')?.value ?? '').slice(0, 12)
    byText('.w1-notedetail-card', '变成卡片')?.click()
    await waitFor(
      () =>
        activeNav() === '学习' &&
        all('.w1-litem').some((el) => el.textContent?.includes(noteTitle)),
      4000
    )
    check(
      '笔记可转成学习卡',
      activeNav() === '学习' &&
        all('.w1-litem').some((el) => el.textContent?.includes(noteTitle)),
      activeNav() + '|' + noteTitle
    )
    await navTo('笔记')
    await waitFor(() => all('.w1-nvrowbtn').length > 0, 3000)

    // 笔记双链：建两篇，来源引用目标，详情里能来回跳
    const createNote = async (value) => {
      one('.w1-nvnew:not(.w1-nvgraphbtn)')?.click()
      await waitFor(() => Boolean(one('.w1-modal .w1-noteinput')), 2000)
      setValue(one('.w1-modal .w1-noteinput'), value)
      byText('.w1-modalacts .w1-pb.pri', '保存笔记')?.click()
      await waitFor(
        () =>
          !one('.w1-modal') &&
          (one('.w1-nvlist')?.textContent ?? '').includes(value.split('\\n')[0]),
        3000
      )
    }
    await createNote('冒烟目标笔记\\n这是被引用的目标')
    await createNote('冒烟来源\\n先看 [[冒烟目标笔记]]')
    all('.w1-nvrowbtn')[0]?.click()
    await waitFor(() => (one('.w1-notedetail-text')?.value ?? '').startsWith('冒烟来源'), 3000)
    const linkChip = one('.w1-nlchip')
    check(
      '笔记出链可见',
      Boolean(linkChip) && (linkChip?.textContent ?? '').includes('冒烟目标笔记'),
      linkChip?.textContent ?? ''
    )
    linkChip?.click()
    await waitFor(
      () => (one('.w1-notedetail-text')?.value ?? '').startsWith('冒烟目标笔记'),
      3000
    )
    check(
      '链接跳到目标并显示反向链接',
      (one('.w1-notedetail-text')?.value ?? '').startsWith('冒烟目标笔记') &&
        (one('.w1-nlback')?.textContent ?? '').includes('冒烟来源'),
      (one('.w1-notedetail-text')?.value ?? '').slice(0, 20)
    )
    const detailBox = one('.w1-notedetail')?.getBoundingClientRect()
    check(
      '笔记详情在视口内',
      Boolean(detailBox) && detailBox.top >= 0 && detailBox.bottom <= innerHeight,
      detailBox
        ? Math.round(detailBox.top) + '–' + Math.round(detailBox.bottom) + ' / ' + innerHeight
        : '无详情'
    )
    one('.w1-modalx')?.click()
    await waitFor(() => !one('.w1-notedetail'), 2000)

    // 笔记预览：复用 Markdown 渲染，双链可点，缺失链接只提示
    const sourceRow = all('.w1-nvrowbtn').find((row) =>
      (row.textContent ?? '').includes('冒烟来源')
    )
    sourceRow?.click()
    await waitFor(() => (one('.w1-notedetail-text')?.value ?? '').startsWith('冒烟来源'), 3000)
    const previewInput = one('.w1-notedetail-text')
    const notePreviewDraft =
      (previewInput?.value ?? '') +
      '\\n\\n**加粗重点**\\n\\n- 列表甲\\n- 列表乙\\n\\n另见 [[冒烟目标笔记]] 与 [[缺失笔记]]'
    setValue(previewInput, notePreviewDraft + '\\n\\n[[冒烟')
    const noteSuggestPending = await waitFor(() => !!one('.w1-nlsuggestpending'), 800)
    check('双链补全等待中有 pending 反馈', noteSuggestPending)
    setValue(previewInput, notePreviewDraft)
    await waitFor(() => (one('.w1-notedetail-text')?.value ?? '').includes('加粗重点'), 1000)
    byText('.w1-notedetail [role="tab"]', '预览')?.click()
    const previewReady = await waitFor(() => Boolean(one('.w1-npreview .w1-md')), 2000)
    check(
      '笔记编辑预览使用 tab 语义',
      one('.w1-notedetail [role="tab"][aria-selected="true"]')?.textContent?.includes('预览') === true
    )
    const previewStrong = one('.w1-npreview strong')?.textContent ?? ''
    const previewItems = all('.w1-npreview li').length
    const previewLink = all('.w1-nlink').find(
      (node) => (node.textContent ?? '') === '冒烟目标笔记'
    )
    const previewMissing = one('.w1-nlink.missing')
    check(
      '笔记预览渲染 Markdown 与双链',
      previewReady && previewStrong === '加粗重点' && previewItems === 2 && Boolean(previewLink),
      previewStrong + '|' + previewItems + '|' + Boolean(previewLink)
    )
    check(
      '笔记预览标注缺失双链',
      (previewMissing?.textContent ?? '') === '缺失笔记' &&
        (previewMissing?.getAttribute('title') ?? '').includes('找不到'),
      previewMissing?.getAttribute('title') ?? 'missing'
    )
    byText('.w1-notedetail [role="tab"]', '编辑')?.click()
    const backToEdit = await waitFor(
      () =>
        Boolean(one('.w1-notedetail-text')) &&
        (one('.w1-notedetail-text')?.value ?? '').includes('加粗重点'),
      2000
    )
    check(
      '笔记预览可切回编辑且保留草稿',
      backToEdit,
      one('.w1-notedetail-text')?.value?.slice(-20) ?? 'missing'
    )
    byText('.w1-notedetail [role="tab"]', '预览')?.click()
    await waitFor(() => Boolean(one('.w1-npreview')), 2000)
    all('.w1-nlink')
      .find((node) => (node.textContent ?? '') === '冒烟目标笔记')
      ?.click()
    const previewJumped = await waitFor(
      () => (one('.w1-notedetail-text')?.value ?? '').startsWith('冒烟目标笔记'),
      2500
    )
    check(
      '预览里的双链可打开目标笔记',
      previewJumped,
      one('.w1-notedetail-text')?.value?.slice(0, 20) ?? 'missing'
    )
    one('.w1-modalx')?.click()
    await waitFor(() => !one('.w1-notedetail'), 2000)
`
