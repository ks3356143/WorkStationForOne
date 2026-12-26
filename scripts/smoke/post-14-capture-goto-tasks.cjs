// 捕获窗冒烟小脚本（runCaptureChecks 单独注入）。
module.exports = `(() => {
    const item = [...document.querySelectorAll('.w1-navitem')].find(
      (node) => node.querySelector('.w1-navtext b')?.textContent?.trim() === '任务'
    )
    item?.click()
  })()`
