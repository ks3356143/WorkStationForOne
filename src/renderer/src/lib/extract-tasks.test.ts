import { describe, expect, it } from 'vitest'
import { MAX_EXTRACT_TASKS, extractTaskItems, shouldOpenExtractSheet } from './extract-tasks'

const TODAY = '2026-12-26'

describe('extractTaskItems', () => {
  it('纯段落无列表时不提取条目', () => {
    expect(extractTaskItems('已完成联调，一切正常。', TODAY)).toEqual([])
    expect(shouldOpenExtractSheet('只有一行总结文本', TODAY)).toBe(false)
  })

  it('识别 - [ ] 待办与无序 / 有序列表，复用 todo-parser 提取日期、时间、优先级与清单', () => {
    const text = [
      '本周收尾安排如下：',
      '',
      '- [ ] 明天 14:00 提交周报 !高 #工作',
      '- 周五前整理季度复盘 !中',
      '1. 修复登录页样式',
      '2、补充回归用例'
    ].join('\n')
    const items = extractTaskItems(text, TODAY)
    expect(items).toHaveLength(4)
    expect(items[0].draft).toMatchObject({
      title: '提交周报',
      time: '14:00',
      priority: 1,
      list: '工作'
    })
    expect(items[0].draft.dueDate).toBe('2026-12-27')
    expect(items[1].draft.title).toBe('整理季度复盘')
    expect(items[1].draft.priority).toBe(2)
    expect(items[1].draft.dueDate).toBe('2027-01-01')
    expect(items[2].draft).toEqual({ title: '修复登录页样式' })
    expect(items[3].draft).toEqual({ title: '补充回归用例' })
  })

  it('跳过围栏代码块与行内代码里的列表符号、跳过已勾选 [x] 项与纯标记空标题', () => {
    const text = [
      '```bash',
      '- 这是代码注释不是待办',
      '1. echo 假任务',
      '```',
      '- [x] 已经完成的事项',
      '- [ ] !高 #工作',
      '- 真正要做的事',
      '- `- 行内代码示例` 说明'
    ].join('\n')
    const items = extractTaskItems(text, TODAY)
    expect(items.map((item) => item.draft.title)).toEqual(['真正要做的事', '说明'])
  })

  it('清理条目里的 Markdown 粗体与链接语法但保留可读文字', () => {
    const items = extractTaskItems('- **发布前检查** [文档](https://example.com)', TODAY)
    expect(items).toHaveLength(1)
    expect(items[0].draft.title).toBe('发布前检查 文档')
  })

  it('超过上限时截断到 MAX_EXTRACT_TASKS', () => {
    const lines = Array.from({ length: MAX_EXTRACT_TASKS + 15 }, (_, i) => `- 第 ${i + 1} 项`)
    expect(extractTaskItems(lines.join('\n'), TODAY)).toHaveLength(MAX_EXTRACT_TASKS)
  })

  it('识别 * 与 + 无序符号及 1) 编号，忽略引用块与普通续行', () => {
    const text = ['> 引用不算列表', '* 星号项', '+ 加号项', '1) 括号编号项', '普通补充说明'].join(
      '\n'
    )
    expect(extractTaskItems(text, TODAY).map((item) => item.draft.title)).toEqual([
      '星号项',
      '加号项',
      '括号编号项'
    ])
  })

  it('只有一条列表项时 shouldOpenExtractSheet 为 false（走原单任务路径）', () => {
    expect(shouldOpenExtractSheet('- 只有一件事', TODAY)).toBe(false)
    expect(shouldOpenExtractSheet('- 第一件事\n- 第二件事', TODAY)).toBe(true)
  })
})

describe('extractTaskItems 误剥边界与围栏配对', () => {
  it('保守提取不误剥中文量词「三点」、issue 号「#1024」与「周日历」等词内字', () => {
    const text = ['- 总结三点改进意见', '- 跟进 #1024 号缺陷', '- 修复周日历组件样式'].join('\n')
    const items = extractTaskItems(text, TODAY)
    expect(items.map((item) => item.draft)).toEqual([
      { title: '总结三点改进意见' },
      { title: '跟进 #1024 号缺陷' },
      { title: '修复周日历组件样式' }
    ])
  })

  it('仍解析规范日期时间、优先级与文字清单，不误伤带后缀的「周五前」', () => {
    const text = ['- 明天 15:00 交周报 !高 #工作', '- 周五前核对清单', '- 下午 3 点复盘'].join('\n')
    const items = extractTaskItems(text, TODAY)
    expect(items[0].draft).toMatchObject({
      title: '交周报',
      dueDate: '2026-12-27',
      time: '15:00',
      priority: 1,
      list: '工作'
    })
    expect(items[1].draft).toMatchObject({ title: '核对清单', dueDate: '2027-01-01' })
    expect(items[2].draft).toMatchObject({ title: '复盘', time: '15:00' })
  })

  it('四反引号外层围栏内嵌三反引号代码示例时，不会提前闭合吞掉真实待办', () => {
    const text = [
      '````markdown',
      '- 代码内示例甲',
      '```',
      '- 代码内示例乙',
      '````',
      '- 真实待办丙',
      '- 真实待办丁'
    ].join('\n')
    const titles = extractTaskItems(text, TODAY).map((item) => item.draft.title)
    expect(titles).toEqual(['真实待办丙', '真实待办丁'])
  })
})
