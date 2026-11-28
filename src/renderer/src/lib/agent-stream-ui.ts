export type StreamPresentation = 'idle' | 'waiting' | 'text'

export function shouldShowStandaloneTyping(input: {
  typing: boolean
  hasQuestion: boolean
  hasStreamingMessage: boolean
}): boolean {
  return input.typing && !input.hasQuestion && !input.hasStreamingMessage
}

export function streamPresentation(input: {
  streaming: boolean
  hasText: boolean
}): StreamPresentation {
  if (!input.streaming) return 'idle'
  return input.hasText ? 'text' : 'waiting'
}
