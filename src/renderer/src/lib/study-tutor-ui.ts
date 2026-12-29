import type { StudyTutorContext } from '@shared/ipc'
import { dateKey } from '@shared/date-key'

export function contextChipLabel(context: StudyTutorContext): string {
  if (context.mode === 'card') return `当前卡片：${context.cardTitle.slice(0, 24)}`
  if (context.mode === 'subject') return `当前科目：${context.subject}`
  return '自由提问'
}

export function suggestPrompts(context: StudyTutorContext): string[] {
  if (context.mode === 'card') {
    return [
      '用大白话解释一下这张卡的知识点',
      '帮我出 2 道围绕这张卡的变式题（先不给答案）',
      '给我一个好记的口诀或联想方法'
    ]
  }
  if (context.mode === 'subject') {
    return [
      `帮我梳理「${context.subject}」最容易混淆的知识点`,
      `出 2 道「${context.subject}」的常见考题考考我`,
      '这张卡片我老是记不住，有什么记忆技巧？'
    ]
  }
  return [
    '帮我把一个复杂概念讲明白：',
    '给我制定一个 20 分钟的高效复习小计划',
    '帮我检查一段我的理解有没有误区'
  ]
}

export function threadTimeLabel(updatedAt: number, now = Date.now()): string {
  const d = new Date(updatedAt)
  const pad = (n: number) => String(n).padStart(2, '0')
  if (dateKey(d) === dateKey(new Date(now))) {
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`
  }
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
