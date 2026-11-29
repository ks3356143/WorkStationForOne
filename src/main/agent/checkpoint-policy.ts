import { resolve } from 'node:path'
import type { AgentCheckpointRecord } from '../../shared/ipc'

function normalizeWorkspace(value: string): string {
  const absolute = resolve(value)
  return process.platform === 'win32' ? absolute.toLowerCase() : absolute
}

export function assertCheckpointRollback(input: {
  checkpoint: Pick<AgentCheckpointRecord, 'id' | 'workspace'>
  latest: Pick<AgentCheckpointRecord, 'id' | 'workspace'> | undefined
  sessionWorkspace: string
  active: boolean
}): string {
  if (input.active) throw new Error('会话还在运行，先停止后再回退')
  if (!input.latest || input.latest.id !== input.checkpoint.id) {
    throw new Error('只能回退当前会话的最新检查点')
  }
  if (!input.checkpoint.workspace) throw new Error('旧检查点没有工作区信息，不能安全回退')
  if (
    normalizeWorkspace(input.checkpoint.workspace) !== normalizeWorkspace(input.sessionWorkspace)
  ) {
    throw new Error('检查点与当前会话工作区不一致，不能回退')
  }
  return input.checkpoint.workspace
}
