import type { Migration } from './types'
import { migration as v01 } from './v01-tasks'
import { migration as v02 } from './v02-notes'
import { migration as v03 } from './v03-tasks-notes'
import { migration as v04 } from './v04-tasks-deleted-at'
import { migration as v05 } from './v05-notes-fts'
import { migration as v06 } from './v06-tasks-planned-for'
import { migration as v07 } from './v07-learning-items'
import { migration as v08 } from './v08-habits'
import { migration as v09 } from './v09-tasks-repeat'
import { migration as v10 } from './v10-tasks-parent-id'
import { migration as v11 } from './v11-audit-log'
import { migration as v12 } from './v12-learning-items-kind'
import { migration as v13 } from './v13-note-links'
import { migration as v14 } from './v14-learning-items-fsrs'
import { migration as v15 } from './v15-mem-starter-seed'
import { migration as v16 } from './v16-agent-sessions'
import { migration as v17 } from './v17-provider-profiles'
import { migration as v18 } from './v18-mcp-domain-modes'
import { migration as v19 } from './v19-mcp-domain-modes-rebuild'
import { migration as v20 } from './v20-provider-profiles-target'
import { migration as v21 } from './v21-agent-sessions-workspace'
import { migration as v22 } from './v22-agent-plugins'
import { migration as v23 } from './v23-mcp-servers-tools'
import { migration as v24 } from './v24-mcp-server-tools'
import { migration as v25 } from './v25-agent-presets'
import { migration as v26 } from './v26-agent-messages-origin'
import { migration as v27 } from './v27-approval-rules'
import { migration as v28 } from './v28-mcp-servers-targets'
import { migration as v29 } from './v29-builtin-tool-settings'
import { migration as v30 } from './v30-plugin-sources'
import { migration as v31 } from './v31-mcp-oauth'
import { migration as v32 } from './v32-agent-sessions-pinned'
import { migration as v33 } from './v33-agent-sessions-archived'
import { migration as v34 } from './v34-reminder-mutes'
import { migration as v35 } from './v35-agent-sessions-pending-fork'
import { migration as v36 } from './v36-agent-sessions-fork-turn'
import { migration as v37 } from './v37-agent-messages-context-files'
import { migration as v38 } from './v38-agent-sessions-plan-mode'
import { migration as v39 } from './v39-agent-checkpoints'
import { migration as v40 } from './v40-agent-messages-images'
import { migration as v41 } from './v41-agent-tool-prefs'
import { migration as v42 } from './v42-agent-tool-prefs-preferred'
import { migration as v43 } from './v43-tasks-repeat-rebuild'
import { migration as v44 } from './v44-agent-tool-prefs-note'
import { migration as v45 } from './v45-agent-messages-run-id'
import { migration as v46 } from './v46-agent-messages-model'
import { migration as v47 } from './v47-cli-runtime-prefs'
import { migration as v48 } from './v48-agent-experts'
import { migration as v49 } from './v49-agent-tool-calls'
import { migration as v50 } from './v50-agent-sessions-context-digest'
import { migration as v51 } from './v51-provider-profiles-priority'
import { migration as v52 } from './v52-agent-team-notes'
import { migration as v53 } from './v53-local-model-config'
import { migration as v54 } from './v54-prompt-templates'
import { migration as v55 } from './v55-mood-entries'
import { migration as v56 } from './v56-focus-sessions'
import { migration as v57 } from './v57-agent-sessions-task-id'
import { migration as v58 } from './v58-study-tutor'

export type { Migration }

/** 按版本号升序排列；执行器还会再排一次，顺序在这里就要读得懂。 */
export const MIGRATIONS: Migration[] = [
  v01,
  v02,
  v03,
  v04,
  v05,
  v06,
  v07,
  v08,
  v09,
  v10,
  v11,
  v12,
  v13,
  v14,
  v15,
  v16,
  v17,
  v18,
  v19,
  v20,
  v21,
  v22,
  v23,
  v24,
  v25,
  v26,
  v27,
  v28,
  v29,
  v30,
  v31,
  v32,
  v33,
  v34,
  v35,
  v36,
  v37,
  v38,
  v39,
  v40,
  v41,
  v42,
  v43,
  v44,
  v45,
  v46,
  v47,
  v48,
  v49,
  v50,
  v51,
  v52,
  v53,
  v54,
  v55,
  v56,
  v57,
  v58
]
