import Link from 'next/link'

import { PageShell } from '../../../_shared/ui/PageShell'
import { isRole, roles } from '../../_shared/roles'
import { can } from '../_lib/permissions'

export const metadata = { title: 'Admin' }

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const requested = (await searchParams).role
  const role = isRole(requested) ? requested : 'user'
  const allowed = can(role, 'admin:access')

  return (
    <PageShell title="Admin">
      <p role="status">
        Role <strong>{role}</strong> {allowed ? 'may' : 'may not'} access the admin area.
      </p>
      <p>
        Check another role:{' '}
        {roles.map((option) => (
          <Link key={option} href={`/admin?role=${option}`} style={{ marginRight: '0.5rem' }}>
            {option}
          </Link>
        ))}
      </p>
    </PageShell>
  )
}
