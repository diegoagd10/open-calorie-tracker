'use client'

import {
  type ConnectionSettings,
  type ConnectionSummary,
  connectionSettingsSchema,
  GENERIC_ERROR_MESSAGE,
  MCP_OPERATIONS,
  MCP_PERMISSIONS,
  type McpAction,
  type McpOperation,
} from '@open-calorie-tracker/shared'
import { useEffect, useId, useRef, useState } from 'react'
import { Alert } from '@/components/alert'
import { DANGER_BUTTON, DialogHeader, SECONDARY_BUTTON } from '@/components/dialog-parts'
import { Modal } from '@/components/modal'
import { logInAgain, sendRequest } from '@/components/requests'
import { useSubmission } from '@/components/use-submission'
import { formatDate } from './api-keys/format'
import { Section, SECONDARY_BUTTON as ACTION } from './section'

const CONNECTIONS = '/api/connections'

const useConnections = () => {
  const [result, setResult] = useState<ConnectionSettings | 'failed'>()
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const load = async () => {
      try {
        const response = await fetch(CONNECTIONS, { cache: 'no-store', signal })
        if (signal.aborted) return
        if (response.status === 401) return logInAgain()
        const parsed = response.ok && connectionSettingsSchema.safeParse(await response.json())
        if (!signal.aborted) setResult(parsed && parsed.success ? parsed.data : 'failed')
      } catch {
        if (!signal.aborted) setResult('failed')
      }
    }
    void load()
    return () => controller.abort()
  }, [revision])

  const reload = () => {
    setResult(undefined)
    setRevision((value) => value + 1)
  }
  return { result, reload }
}

type DialogProps = {
  connection: ConnectionSummary
  onKeep: () => void
  onDisconnected: () => void
}

function DisconnectDialog({ connection, onKeep, onDisconnected }: DialogProps) {
  const titleId = useId()
  const { pending, failed, submit } = useSubmission(onDisconnected)
  const disconnect = async () => {
    const { outcome } = await sendRequest('DELETE', `${CONNECTIONS}/${connection.grantId}`)
    return outcome === 'saved' || outcome === 'unauthorized' ? outcome : 'failed'
  }
  return (
    <Modal labelledBy={titleId} role="alertdialog" onDismiss={() => !pending && onKeep()}>
      <DialogHeader
        titleId={titleId}
        title={`Disconnect ${connection.client}?`}
        subtitle={`${connection.client} will lose access to your account. To reconnect, you’ll need to approve access again.`}
      />
      {failed && <Alert>{GENERIC_ERROR_MESSAGE}</Alert>}
      <div className="grid gap-2 sm:grid-cols-2">
        <button type="button" className={SECONDARY_BUTTON} disabled={pending} onClick={onKeep}>
          Keep connected
        </button>
        <button
          type="button"
          className={DANGER_BUTTON}
          disabled={pending}
          onClick={() => void submit(disconnect)}
        >
          Disconnect
        </button>
      </div>
    </Modal>
  )
}

const ACTIONS: { action: McpAction; label: string }[] = [
  { action: 'view', label: 'View' },
  { action: 'log', label: 'Log' },
  { action: 'edit', label: 'Edit' },
  { action: 'delete', label: 'Delete' },
]

const ROWS = Object.entries(
  Object.groupBy(MCP_OPERATIONS, (operation) => MCP_PERMISSIONS[operation].group),
).map(([group, operations]) => ({
  group,
  cells: ACTIONS.map(({ action, label }) => ({
    label,
    operations: operations.filter((operation) => MCP_PERMISSIONS[operation].action === action),
  })),
}))

const PRESETS: { label: string; tools: McpOperation[] }[] = [
  { label: 'Everything', tools: MCP_OPERATIONS },
  {
    label: 'Read only',
    tools: MCP_OPERATIONS.filter((operation) => MCP_PERMISSIONS[operation].action === 'view'),
  },
]

const sameTools = (a: readonly McpOperation[], b: readonly McpOperation[]) =>
  a.length === b.length && a.every((tool) => b.includes(tool))

const toggled = (tools: readonly McpOperation[], cell: readonly McpOperation[]) => {
  const on = cell.every((tool) => tools.includes(tool))
  return MCP_OPERATIONS.filter((tool) => (cell.includes(tool) ? !on : tools.includes(tool)))
}

const useTools = (grantId: string, initial: McpOperation[], onGone: () => void) => {
  const [tools, setTools] = useState(initial)
  const [failed, setFailed] = useState(false)
  const saved = useRef(initial)
  const wanted = useRef(initial)
  const sending = useRef(false)

  const flush = async () => {
    sending.current = true
    while (wanted.current !== saved.current) {
      const body = wanted.current
      const { outcome } = await sendRequest('PATCH', `${CONNECTIONS}/${grantId}`, { tools: body })
      if (outcome === 'unauthorized') return
      if (outcome === 'gone') return onGone()
      if (outcome !== 'saved') {
        wanted.current = saved.current
        setTools(saved.current)
        setFailed(true)
        break
      }
      saved.current = body
    }
    sending.current = false
  }

  const change = (next: McpOperation[]) => {
    wanted.current = next
    setTools(next)
    setFailed(false)
    if (!sending.current) void flush()
  }
  return { tools, failed, change }
}

const SWITCH_TRACK =
  'relative inline-flex h-6 w-10 shrink-0 items-center rounded-full bg-line-strong transition peer-checked:bg-accent peer-indeterminate:bg-accent/50 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent peer-disabled:opacity-60'
const SWITCH_THUMB =
  'absolute left-1 size-4 rounded-full bg-fg transition group-has-checked:translate-x-4 group-has-checked:bg-on-accent group-has-indeterminate:h-1 group-has-indeterminate:translate-x-2 group-has-indeterminate:bg-on-accent'

type SwitchProps = {
  label: string
  operations: McpOperation[]
  tools: McpOperation[]
  locked: boolean
  readOnly: boolean
  noteId: string
  onChange: (tools: McpOperation[]) => void
}

function ToolSwitch({ label, operations, tools, locked, readOnly, noteId, onChange }: SwitchProps) {
  const on = operations.filter((tool) => tools.includes(tool)).length
  const mixed = on > 0 && on < operations.length
  return (
    <label
      title={operations.map((tool) => MCP_PERMISSIONS[tool].label).join('\n')}
      className="group relative inline-flex min-h-11 min-w-11 items-center justify-center"
    >
      <input
        ref={(input) => {
          if (input) input.indeterminate = mixed
        }}
        type="checkbox"
        className="peer absolute inset-0 z-10 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
        aria-label={label}
        aria-describedby={locked ? noteId : undefined}
        checked={on === operations.length}
        disabled={readOnly || locked}
        onChange={() => onChange(toggled(tools, operations))}
      />
      <span aria-hidden className={SWITCH_TRACK}>
        <span className={SWITCH_THUMB} />
      </span>
    </label>
  )
}

const PRESET =
  'h-9 rounded-full border border-line-strong bg-bg px-4 text-sm whitespace-nowrap transition aria-pressed:border-accent aria-pressed:font-semibold aria-pressed:text-accent-text disabled:cursor-not-allowed disabled:opacity-60'

type ConnectionProps = {
  connection: ConnectionSummary
  editable: boolean
  onDisconnect: () => void
  onGone: () => void
}

function Connection({ connection, editable, onDisconnect, onGone }: ConnectionProps) {
  const { client, grantId } = connection
  const { tools, failed, change } = useTools(grantId, connection.tools, onGone)
  const noteId = useId()
  const lockedCell = ROWS.flatMap((row) => row.cells).some(
    ({ operations }) => operations.length > 0 && toggled(tools, operations).length === 0,
  )
  return (
    <li className="flex flex-col gap-4 py-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-0.5">
          <p className="font-semibold">{client}</p>
          <p className="text-xs text-muted">
            Connected {formatDate(connection.approvedAt)} ·{' '}
            {connection.expiresAt === null
              ? 'Never expires'
              : `Expires ${formatDate(connection.expiresAt)}`}
            {connection.offline && ' · Offline access'}
          </p>
        </div>
        <button
          type="button"
          aria-label={`Disconnect ${client}`}
          className={ACTION}
          onClick={onDisconnect}
        >
          Disconnect
        </button>
      </div>
      {editable && (
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              aria-pressed={sameTools(tools, preset.tools)}
              className={PRESET}
              onClick={() => change(preset.tools)}
            >
              {preset.label}
            </button>
          ))}
        </div>
      )}
      {failed && <Alert>Couldn’t update {client}’s access. Try again.</Alert>}
      <table className="w-full table-fixed text-sm">
        <caption className="sr-only">{client} tool access</caption>
        <thead>
          <tr className="text-xs text-muted">
            <th scope="col" className="w-[28%] text-left font-medium">
              <span className="sr-only">Area</span>
            </th>
            {ACTIONS.map(({ label }) => (
              <th key={label} scope="col" className="font-medium">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {ROWS.map(({ group, cells }) => (
            <tr key={group}>
              <th scope="row" className="py-0.5 pr-1 text-left font-normal text-fg-soft">
                {group}
              </th>
              {cells.map(({ label, operations }) => (
                <td key={label} className="text-center">
                  {operations.length === 0 ? (
                    <span className="text-muted">
                      <span aria-hidden>—</span>
                      <span className="sr-only">None</span>
                    </span>
                  ) : (
                    <ToolSwitch
                      label={`${group}: ${label}`}
                      operations={operations}
                      tools={tools}
                      locked={toggled(tools, operations).length === 0}
                      readOnly={!editable}
                      noteId={noteId}
                      onChange={change}
                    />
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {editable && lockedCell && (
        <p id={noteId} className="text-xs text-muted">
          To remove all access, disconnect.
        </p>
      )}
      <p className="text-xs text-muted">
        {editable
          ? `Changes apply to ${client} on its next request.`
          : `You can’t change ${client}’s access on this server.`}
      </p>
    </li>
  )
}

export function ConnectionsSection() {
  const { result, reload } = useConnections()
  const [selected, setSelected] = useState<ConnectionSummary>()
  if (!result || (result !== 'failed' && !result.enabled && result.connections.length === 0))
    return null

  const description =
    result !== 'failed' && !result.enabled
      ? 'Access is paused on this server. You can still disconnect apps.'
      : 'Choose which tools each app can use.'

  return (
    <Section id="connections" title="Connected apps" description={description}>
      {result === 'failed' ? (
        <div className="flex flex-col items-start gap-3 p-4 sm:p-5">
          <Alert>Couldn’t load connected apps.</Alert>
          <button type="button" className={ACTION} onClick={reload}>
            Try again
          </button>
        </div>
      ) : result.connections.length === 0 ? (
        <p className="p-4 text-sm text-muted sm:p-5">No connected apps yet.</p>
      ) : (
        <ul className="mx-4 divide-y divide-line sm:mx-5">
          {result.connections.map((connection) => (
            <Connection
              key={connection.grantId}
              connection={connection}
              editable={result.editable}
              onDisconnect={() => setSelected(connection)}
              onGone={reload}
            />
          ))}
        </ul>
      )}
      {selected && (
        <DisconnectDialog
          connection={selected}
          onKeep={() => setSelected(undefined)}
          onDisconnected={() => {
            setSelected(undefined)
            reload()
          }}
        />
      )}
    </Section>
  )
}
