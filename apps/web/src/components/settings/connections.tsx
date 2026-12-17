'use client'

import {
  type ConnectionSettings,
  type ConnectionSummary,
  connectionSettingsSchema,
  GENERIC_ERROR_MESSAGE,
  MCP_OPERATIONS,
  MCP_PERMISSIONS,
  mcpScope,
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

const permissions = (scopes: ConnectionSummary['scopes']) => {
  if (scopes.includes('meals:read'))
    return scopes.includes('meals:append') ? 'Read and log meals' : 'Read meals'
  return MCP_OPERATIONS.filter((operation) => scopes.includes(mcpScope(operation)))
    .map((operation) => MCP_PERMISSIONS[operation].label)
    .join(' · ')
}

export function ConnectionsSection() {
  const { result, reload } = useConnections()
  const [selected, setSelected] = useState<ConnectionSummary>()
  if (!result || (result !== 'failed' && !result.enabled && result.connections.length === 0))
    return null

  const description =
    result !== 'failed' && !result.enabled
      ? 'Access is paused on this server. You can still disconnect apps.'
      : 'Review which apps can access your account.'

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
            <li
              key={connection.grantId}
              className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex flex-col gap-0.5">
                <p className="font-semibold">{connection.client}</p>
                <p className="text-sm text-fg-soft">
                  {permissions(connection.scopes)}
                  {connection.scopes.includes('offline_access') && ' · Offline access'}
                </p>
                <p className="text-xs text-muted">
                  Connected {formatDate(connection.approvedAt)} ·{' '}
                  {connection.expiresAt === null
                    ? 'Never expires'
                    : `Expires ${formatDate(connection.expiresAt)}`}
                </p>
              </div>
              <button
                type="button"
                aria-label={`Disconnect ${connection.client}`}
                className={ACTION}
                onClick={() => setSelected(connection)}
              >
                Disconnect
              </button>
            </li>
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
