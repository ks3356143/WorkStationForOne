import type { ChatMessage } from '../types'

/** 存笔记 / 建任务：助手、非错误、有正文。导入的消息也可以存。 */
export function canCaptureReply(message: ChatMessage): boolean {
  return message.role === 'assistant' && !message.error && message.text.trim().length > 0
}

/** 提炼专家：额外要求非导入且真的调用过工具；不检查正文。 */
export function canEvolveExpert(message: ChatMessage): boolean {
  return (
    message.role === 'assistant' &&
    !message.error &&
    !message.imported &&
    (message.tools?.length ?? 0) > 0
  )
}

/** 重试要重发的是这条回复之前最近的用户消息；找不到就不重试。 */
export function previousUserMessage(
  thread: ChatMessage[],
  messageId: string
): ChatMessage | undefined {
  for (
    let cursor = thread.findIndex((entry) => entry.id === messageId) - 1;
    cursor >= 0;
    cursor -= 1
  ) {
    const previous = thread[cursor]
    if (previous?.role === 'user') return previous
  }
  return undefined
}

export function latestAssistantMessageId(thread: ChatMessage[]): string | undefined {
  for (let cursor = thread.length - 1; cursor >= 0; cursor -= 1) {
    const entry = thread[cursor]
    if (
      entry?.role === 'assistant' &&
      !entry.imported &&
      (entry.text.trim().length > 0 || (entry.tools?.length ?? 0) > 0 || entry.error === true)
    ) {
      return entry.id
    }
  }
  return undefined
}
