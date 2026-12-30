import { LEARNING_LIMITS } from './learning-csv'

export const MAX_EXTRACTED_CARDS = 20

export interface QaPair {
  front: string
  back: string
}

const Q_RE =
  /^\s*(?:[-*+]\s+|\d{1,2}[.、)]\s*)?(?:\*\*|__)?(?:问(?:题)?\s*\d*\s*[：:]|Q(?:uestion)?\s*\d*\s*[：:])(?:\*\*|__)?\s*(.+)$/i
const A_RE =
  /^\s*(?:[-*+]\s+)?(?:\*\*|__)?(?:答(?:案)?\s*\d*\s*[：:]|A(?:nswer)?\s*\d*\s*[：:])(?:\*\*|__)?\s*(.+)$/i

function stripEmphasis(text: string): string {
  return text
    .replace(/\*\*/g, '')
    .replace(/__([^_]+)__/g, '$1')
    .trim()
}

function limitFront(text: string): string {
  const clean = stripEmphasis(text)
  return clean.length <= LEARNING_LIMITS.title ? clean : clean.slice(0, LEARNING_LIMITS.title - 1)
}

function limitBack(text: string): string {
  const clean = text.trim()
  return clean.length <= LEARNING_LIMITS.text
    ? clean
    : `${clean.slice(0, LEARNING_LIMITS.text - 1)}…`
}

/** 从学习助手回复中提取成对的「问 / 答」练习题；没有明确答案标签的普通聊天不硬拆。 */
export function extractQaPairs(text: string): QaPair[] {
  // 去掉围栏代码块，避免代码注释里的 A: / Q: 干扰
  const cleaned = text.replace(/^[ \t]*(`{3,}|~{3,})[^\n]*\r?\n[\s\S]*?^[ \t]*\1[ \t]*$/gm, '')
  const lines = cleaned.split(/\r?\n/)
  const pairs: QaPair[] = []
  let pendingFront: string | null = null
  let pendingBack: string[] | null = null

  const flush = () => {
    if (pendingFront && pendingBack) {
      const front = limitFront(pendingFront)
      const back = limitBack(pendingBack.join(' '))
      if (front && back && pairs.length < MAX_EXTRACTED_CARDS) {
        if (!pairs.some((p) => p.front === front)) pairs.push({ front, back })
      }
    }
    pendingFront = null
    pendingBack = null
  }

  for (const line of lines) {
    const q = Q_RE.exec(line)
    const numberedQ = /^\s*\d{1,2}[.、)]\s+(.+[？?])\s*$/.exec(line)
    const questionText = q?.[1] ?? numberedQ?.[1]
    if (questionText) {
      flush()
      pendingFront = questionText
      pendingBack = []
      continue
    }
    const a = A_RE.exec(line)
    if (a && pendingFront !== null) {
      pendingBack = [a[1]]
      continue
    }
    // 属于答案段的多行续写：非空、非普通标题/列表项，并入背面
    if (
      pendingBack &&
      pendingBack.length > 0 &&
      line.trim() &&
      !Q_RE.test(line) &&
      !/^#{1,6}\s/.test(line.trim())
    ) {
      const trimmed = line.trim()
      // 避免把分隔横线或无关正文吞进答案
      if (/^[-—=]{3,}$/.test(trimmed)) {
        flush()
        continue
      }
      pendingBack.push(trimmed)
      continue
    }
    // 空行或非题目行：若有完整对先收起来
    if (line.trim() === '' || (pendingBack && pendingBack.length > 0)) {
      flush()
    }
  }
  flush()
  return pairs
}
