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
  type WaitingChange as Waiting,
  waitingChangesSchema,
} from '@open-calorie-tracker/shared'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useId, useRef, useState } from 'react'
import { disconnectApp } from '@/app/settings/actions'
import { Alert } from '@/components/alert'
import { DANGER_BUTTON, DialogHeader, SECONDARY_BUTTON } from '@/components/dialog-parts'
import { Modal } from '@/components/modal'
import { logInAgain, sendRequest } from '@/components/requests'
import { useSubmission } from '@/components/use-submission'
import { RequestError, requestJson } from '@/lib/request-json'
import { formatDate } from './api-keys/format'
import { Section, SECONDARY_BUTTON as ACTION } from './section'

const CONNECTIONS = '/api/connections'
const WAITING = 'oct.connections.waiting'
const REPLAY_FOR = 30_000

const stored = (): Waiting[] => {
  try {
    const parsed = waitingChangesSchema.safeParse(
      JSON.parse(sessionStorage.getItem(WAITING) ?? '[]'),
    )
    return parsed.success ? parsed.data.filter(({ at }) => at > Date.now() - REPLAY_FOR) : []
  } catch {
    return []
  }
}

const loadAccess = async () =>
  connectionAccessSettingsSchema.parse(await requestJson<unknown>(`${CONNECTIONS}/tools`))

const withTools = (
  list: ConnectionAccessSettings | 'failed' | undefined,
  grantId: string,
  tools: McpOperation[],
) =>
  list && list !== 'failed'
    ? {
        ...list,
        connections: list.connections.map((connection) =>
          connection.grantId === grantId ? { ...connection, tools } : connection,
        ),
      }
    : list

const useConnections = () => {
  const { refetch } = useQuery({
    queryKey: ['connection-access'],
    queryFn: loadAccess,
    enabled: false,
    gcTime: 0,
  })
  const [list, setList] = useState<ConnectionAccessSettings | 'failed'>()
  const [waiting, setWaiting] = useState<Waiting[]>([])
  const [notice, setNotice] = useState<string>()
  const queue = useRef<Waiting[]>([])
  const tasks = useRef(Promise.resolve())
  const started = useRef(false)

  const run = (task: () => Promise<unknown>) => {
    tasks.current = tasks.current.then(task).then(
      () => {},
      () => {},
    )
  }
  const keep = (items: Waiting[]) => {
    queue.current = items
    setWaiting(items)
  }
  const remember = (items: Waiting[]) => sessionStorage.setItem(WAITING, JSON.stringify(items))
  const confirm = (done: (item: Waiting) => boolean) =>
    remember(stored().filter((item) => !done(item)))
  const refresh = async () => {
    const { data, error } = await refetch()
    if (error instanceof RequestError && error.status === 401) {
      logInAgain()
      return 'unauthorized'
    }
    const result = data ?? 'failed'
    setList(result)
    return result
  }

  const send = async (item: Waiting) => {
    if (!queue.current.includes(item)) return
    const url = `${CONNECTIONS}/${item.grantId}`
    const body = { changes: item.changes }
    const { outcome, response } = await sendRequest('PATCH', url, body, { keepalive: true })
    const parsed =
      response && connectionToolsSchema.safeParse(await response.json().catch(() => null))
    const sameGrant = ({ grantId }: Waiting) => grantId === item.grantId
    const done = outcome === 'gone' ? sameGrant : ({ id }: Waiting) => id === item.id
    if (parsed?.success || outcome === 'unauthorized') {
      keep(queue.current.filter((other) => !done(other)))
      confirm(done)
      if (parsed?.success) setList((current) => withTools(current, item.grantId, parsed.data.tools))
      return
    }
    const result = await refresh()
    keep(queue.current.filter((other) => !done(other)))
    if (typeof result !== 'object') return
    confirm(done)
    if (outcome === 'gone') {
      if (result.connections.some(({ client }) => client === item.client))
        setNotice(`${item.client} reconnected. Showing its current access.`)
      return
    }
    const now = result.connections.find(({ grantId }) => grantId === item.grantId)
    const asked = Object.entries(item.changes) as [McpOperation, boolean][]
    if (now && asked.some(([tool, on]) => now.tools.includes(tool) !== on))
      setNotice(`Couldn’t update ${item.client}’s access. Try again.`)
  }

  useEffect(() => {
    if (started.current) return
    started.current = true
    run(async () => {
      const result = await refresh()
      if (typeof result !== 'object') return
      const live = ({ grantId }: Waiting) =>
        result.connections.some((connection) => connection.grantId === grantId)
      confirm((item) => !live(item))
      const replay = stored()
      keep([...replay, ...queue.current])
      replay.forEach((item) => run(() => send(item)))
    })
  })

  useEffect(() => {
    const reloadIdle = () => {
      if (document.visibilityState === 'visible' && queue.current.length === 0) run(refresh)
    }
    window.addEventListener('focus', reloadIdle)
    document.addEventListener('visibilitychange', reloadIdle)
    return () => {
      window.removeEventListener('focus', reloadIdle)
      document.removeEventListener('visibilitychange', reloadIdle)
    }
  })

  const change = ({ grantId, client }: ConnectionAccess, changes: ConnectionChanges) => {
    const item = { id: crypto.randomUUID(), grantId, client, changes, at: Date.now() }
    keep([...queue.current, item])
    remember([...stored(), item])
    setNotice(undefined)
    run(() => send(item))
  }
  const reload = () => run(refresh)
  const retry = () => {
    setList(undefined)
    reload()
  }
  return { list, waiting, notice, change, reload, retry }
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
    const { status } = await disconnectApp(connection.grantId).catch(() => ({
      status: 'failed' as const,
    }))
    if (status === 'unauthorized') logInAgain()
    return status === 'saved' || status === 'unauthorized' ? status : 'failed'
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

const withChanges = (tools: readonly McpOperation[], waiting: readonly Waiting[]) =>
  MCP_OPERATIONS.filter((tool) =>
    waiting.reduce((on, { changes }) => changes[tool] ?? on, tools.includes(tool)),
  )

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
  waiting: readonly Waiting[]
  editable: boolean
  onDisconnect: () => void
  change: (changes: ConnectionChanges) => void
}

function Connection({ connection, waiting, editable, onDisconnect, change }: ConnectionProps) {
  const { client } = connection
  const tools = withChanges(
    connection.tools,
    waiting.filter(({ grantId }) => grantId === connection.grantId),
  )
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
              onClick={() => change(preset(chosen))}
            >
              {label}
            </button>
          ))}
        </div>
      )}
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
                      onToggle={() => change({ [tool]: !tools.includes(tool) })}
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

const describe = (result: ConnectionAccessSettings | 'failed') => {
  if (result !== 'failed' && !result.enabled)
    return 'Access is paused on this server. You can still disconnect apps.'
  return result !== 'failed' && result.editable
    ? 'Choose which tools each app can use.'
    : 'Review which apps can access your account.'
}

export function ConnectionsSection() {
  const { list: result, waiting, notice, change, reload, retry } = useConnections()
  const [selected, setSelected] = useState<ConnectionAccess>()
  if (!result || (result !== 'failed' && !result.enabled && result.connections.length === 0))
    return null

  return (
    <Section id="connections" title="Connected apps" description={describe(result)}>
      {notice && (
        <div className="px-4 pt-4 sm:px-5">
          <Alert>{notice}</Alert>
        </div>
      )}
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
              waiting={waiting}
              editable={result.editable}
              onDisconnect={() => setSelected(connection)}
              change={(changes) => change(connection, changes)}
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
