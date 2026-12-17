'use client'

import {
  type ConnectionAccess,
  type ConnectionAccessSettings,
  type ConnectionChanges,
  connectionAccessSettingsSchema,
  connectionToolsSchema,
  GENERIC_ERROR_MESSAGE,
  MCP_OPERATIONS,
  MCP_PERMISSIONS,
  type McpAction,
  type McpOperation,
} from '@open-calorie-tracker/shared'
import { useEffect, useId, useState } from 'react'
import { Alert } from '@/components/alert'
import { DANGER_BUTTON, DialogHeader, SECONDARY_BUTTON } from '@/components/dialog-parts'
import { Modal } from '@/components/modal'
import { logInAgain, sendRequest } from '@/components/requests'
import { useSubmission } from '@/components/use-submission'
import { formatDate } from './api-keys/format'
import { Section, SECONDARY_BUTTON as ACTION } from './section'

const CONNECTIONS = '/api/connections'

let clock = 0
const tick = () => ++clock

type Loaded = ConnectionAccessSettings & { at: number }

const useConnections = () => {
  const [result, setResult] = useState<Loaded | 'failed'>()
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const load = async () => {
      const at = tick()
      try {
        const response = await fetch(`${CONNECTIONS}/tools`, { cache: 'no-store', signal })
        if (signal.aborted) return
        if (response.status === 401) return logInAgain()
        const parsed =
          response.ok && connectionAccessSettingsSchema.safeParse(await response.json())
        if (!signal.aborted) setResult(parsed && parsed.success ? { ...parsed.data, at } : 'failed')
      } catch {
        if (!signal.aborted) setResult('failed')
      }
    }
    void load()
    return () => controller.abort()
  }, [revision])

  const reload = () => setRevision((value) => value + 1)
  const retry = () => {
    setResult(undefined)
    reload()
  }
  return { result, reload, retry }
}

type DialogProps = {
  connection: ConnectionAccess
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
    tool: operations.find((operation) => MCP_PERMISSIONS[operation].action === action),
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

type Pending = { id: number; changes: ConnectionChanges }

const withChanges = (tools: readonly McpOperation[], pending: readonly Pending[]) =>
  MCP_OPERATIONS.filter((tool) =>
    pending.reduce((on, { changes }) => changes[tool] ?? on, tools.includes(tool)),
  )

const useTools = (connection: ConnectionAccess, loadedAt: number, reload: () => void) => {
  const [saved, setSaved] = useState<{ tools: McpOperation[]; at: number }>()
  const [pending, setPending] = useState<Pending[]>([])
  const [failed, setFailed] = useState(false)
  const server = saved && saved.at > loadedAt ? saved.tools : connection.tools

  const change = async (changes: ConnectionChanges) => {
    const id = tick()
    setPending((list) => [...list, { id, changes }])
    setFailed(false)
    const url = `${CONNECTIONS}/${connection.grantId}`
    const { outcome, response } = await sendRequest('PATCH', url, { changes }, { keepalive: true })
    const parsed =
      response && connectionToolsSchema.safeParse(await response.json().catch(() => null))
    const at = tick()
    setPending((list) => list.filter((item) => item.id !== id))
    if (parsed?.success) return setSaved({ tools: parsed.data.tools, at })
    if (outcome === 'unauthorized') return
    if (outcome !== 'gone') setFailed(true)
    reload()
  }
  return { tools: withChanges(server, pending), failed, change }
}

const SWITCH_TRACK =
  'relative inline-flex h-6 w-10 shrink-0 items-center rounded-full bg-line-strong transition peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent peer-disabled:opacity-60'
const SWITCH_THUMB =
  'absolute left-1 size-4 rounded-full bg-fg transition group-has-checked:translate-x-4 group-has-checked:bg-on-accent'

type SwitchProps = {
  label: string
  on: boolean
  title: string
  locked: boolean
  readOnly: boolean
  noteId: string
  onToggle: () => void
}

function ToolSwitch({ label, on, title, locked, readOnly, noteId, onToggle }: SwitchProps) {
  return (
    <label
      title={title}
      className="group relative inline-flex min-h-11 min-w-11 items-center justify-center"
    >
      <input
        type="checkbox"
        className="peer absolute inset-0 z-10 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
        aria-label={label}
        aria-describedby={locked ? noteId : undefined}
        checked={on}
        disabled={readOnly || locked}
        onChange={onToggle}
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
  connection: ConnectionAccess
  loadedAt: number
  editable: boolean
  onDisconnect: () => void
  reload: () => void
}

function Connection({ connection, loadedAt, editable, onDisconnect, reload }: ConnectionProps) {
  const { client } = connection
  const { tools, failed, change } = useTools(connection, loadedAt, reload)
  const noteId = useId()
  const lastTool = tools.length === 1 ? tools[0] : undefined
  const preset = (chosen: readonly McpOperation[]) =>
    Object.fromEntries(MCP_OPERATIONS.map((tool) => [tool, chosen.includes(tool)]))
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
          {PRESETS.map(({ label, tools: chosen }) => (
            <button
              key={label}
              type="button"
              aria-pressed={sameTools(tools, chosen)}
              className={PRESET}
              onClick={() => void change(preset(chosen))}
            >
              {label}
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
              {cells.map(({ label, tool }) => (
                <td key={label} className="text-center">
                  {tool === undefined ? (
                    <span className="text-muted">
                      <span aria-hidden>—</span>
                      <span className="sr-only">None</span>
                    </span>
                  ) : (
                    <ToolSwitch
                      label={`${group}: ${label}`}
                      on={tools.includes(tool)}
                      title={MCP_PERMISSIONS[tool].label}
                      locked={editable && tool === lastTool}
                      readOnly={!editable}
                      noteId={noteId}
                      onToggle={() => void change({ [tool]: !tools.includes(tool) })}
                    />
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {editable && lastTool && (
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

const describe = (result: Loaded | 'failed') => {
  if (result !== 'failed' && !result.enabled)
    return 'Access is paused on this server. You can still disconnect apps.'
  return result !== 'failed' && result.editable
    ? 'Choose which tools each app can use.'
    : 'Review which apps can access your account.'
}

export function ConnectionsSection() {
  const { result, reload, retry } = useConnections()
  const [selected, setSelected] = useState<ConnectionAccess>()
  if (!result || (result !== 'failed' && !result.enabled && result.connections.length === 0))
    return null

  return (
    <Section id="connections" title="Connected apps" description={describe(result)}>
      {result === 'failed' ? (
        <div className="flex flex-col items-start gap-3 p-4 sm:p-5">
          <Alert>Couldn’t load connected apps.</Alert>
          <button type="button" className={ACTION} onClick={retry}>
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
              loadedAt={result.at}
              editable={result.editable}
              onDisconnect={() => setSelected(connection)}
              reload={reload}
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
