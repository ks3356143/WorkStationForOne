import { SessionRail } from '../SessionRail'
import { AgentDock } from './AgentDock'
import type { ExtractedTaskItem } from '../../lib/extract-tasks'

interface AgentWorkspaceProps {
  notify: (text: string, action?: { label: string; run: () => void }, duration?: number) => void
  onExtractTasks?: (items: ExtractedTaskItem[]) => void
}

export function AgentWorkspace({ notify, onExtractTasks }: AgentWorkspaceProps) {
  return (
    <section className="w1-workspace w1-agent" aria-label="Agent 工作区">
      <SessionRail />
      <AgentDock notify={notify} onExtractTasks={onExtractTasks} />
    </section>
  )
}
