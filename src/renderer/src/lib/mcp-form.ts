import type {
  ExternalMcpAuthMode,
  ExternalMcpSaveInput,
  ExternalMcpServerRecord,
  ExternalMcpTargets
} from '@shared/ipc'
import { keyPlaceholders, parseKeyValueLines } from './capabilities'

export interface McpFormState {
  id?: string
  name: string
  description: string
  transport: 'stdio' | 'http'
  auth: ExternalMcpAuthMode
  command: string
  args: string
  url: string
  env: string
  headers: string
  targets: ExternalMcpTargets
}

export const EMPTY_MCP_FORM: McpFormState = {
  name: '',
  description: '',
  transport: 'stdio',
  auth: 'headers',
  command: '',
  args: '',
  url: '',
  env: '',
  headers: '',
  targets: 'both'
}

export function mcpFormFromServer(server: ExternalMcpServerRecord): McpFormState {
  return {
    id: server.id,
    name: server.name,
    description: server.description,
    transport: server.transport,
    auth: server.auth,
    command: server.command,
    args: server.args.join('\n'),
    url: server.url,
    env: keyPlaceholders(server.envKeys),
    headers: keyPlaceholders(server.headerKeys),
    targets: server.targets
  }
}

/** stdio 带 command/args，http 带 url；只有 http+oauth 才整个省略 headers 字段。 */
export function mcpSaveInput(form: McpFormState): ExternalMcpSaveInput {
  return {
    name: form.name,
    description: form.description,
    transport: form.transport,
    targets: form.targets,
    auth: form.transport === 'http' ? form.auth : 'headers',
    ...(form.transport === 'stdio'
      ? {
          command: form.command,
          args: form.args
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter(Boolean)
        }
      : { url: form.url }),
    env: parseKeyValueLines(form.env),
    ...(form.transport === 'http' && form.auth === 'oauth'
      ? {}
      : { headers: parseKeyValueLines(form.headers) })
  }
}

export function mcpFormShowsHeaders(form: McpFormState): boolean {
  return form.transport === 'stdio' || form.auth === 'headers'
}
