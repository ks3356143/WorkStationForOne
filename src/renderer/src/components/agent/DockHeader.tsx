import { AGENT_META } from '../../lib/agent'
import type { AgentId, SessionStatus } from '../../types'
import { ClaudeGlyph, CodexGlyph } from '../Glyphs'

interface DockHeaderProps {
  agent: AgentId
  counts: Record<AgentId, number>
  status: SessionStatus
  onSwitch: (agent: AgentId) => void
  /** 关联会话的来源任务；任务已删除时置 deleted */
  sourceTask?: { id: string; title: string; deleted?: boolean }
  onOpenTask?: (taskId: string) => void
}

const STATUS_LABEL: Record<SessionStatus, string> = {
  run: '运行中',
  wait: '待确认',
  idle: '空闲'
}

export function DockHeader({
  agent,
  counts,
  status,
  onSwitch,
  sourceTask,
  onOpenTask
}: DockHeaderProps) {
  return (
    <div className="w1-dhead">
      <div className="w1-tabs">
        <button
          className={`w1-tab${agent === 'claude' ? ' on' : ''}`}
          type="button"
          onClick={() => onSwitch('claude')}
        >
          <ClaudeGlyph width={10} height={10} />
          {AGENT_META.claude.name}
          <i>[{counts.claude}]</i>
        </button>
        <button
          className={`w1-tab${agent === 'codex' ? ' on' : ''}`}
          type="button"
          onClick={() => onSwitch('codex')}
        >
          <CodexGlyph width={10} height={10} />
          {AGENT_META.codex.name}
          <i>[{counts.codex}]</i>
        </button>
      </div>
      {sourceTask ? (
        <button
          type="button"
          className="w1-agenttask"
          title={sourceTask.deleted ? '来源任务已删除' : `返回任务：${sourceTask.title}`}
          disabled={sourceTask.deleted}
          onClick={() => sourceTask.id && onOpenTask?.(sourceTask.id)}
        >
          <span>来源任务</span>
          <b>{sourceTask.deleted ? '来源任务已删除' : sourceTask.title}</b>
        </button>
      ) : null}
      <span className={`w1-live${status === 'run' ? '' : ' idle'}`}>
        <i />
        {STATUS_LABEL[status]}
      </span>
    </div>
  )
}
