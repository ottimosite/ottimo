import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const refresh = vi.fn(() => Promise.resolve())
let session: { authenticated: boolean; role?: 'admin' | 'client' } = { authenticated: true, role: 'client' }

vi.mock('../auth/AuthBoundary', () => ({
  useAuth: () => ({ session, loading: false, refresh }),
}))
vi.mock('@ottimo/admin-console', () => ({
  AdminAuditInbox: () => <div>Paid audit inbox</div>,
}))

import { AdminGate } from './AdminConsole'

describe('AdminGate', () => {
  it('re-checks the session before declaring a cached non-admin session forbidden', async () => {
    session = { authenticated: true, role: 'client' }
    render(
      <MemoryRouter>
        <AdminGate><div>Admin content</div></AdminGate>
      </MemoryRouter>,
    )
    // Cached role may predate an admin grant: checking state first,
    // forbidden only after the re-check resolves still non-admin.
    expect(screen.getByText('Checking your session…')).toBeInTheDocument()
    expect(refresh).toHaveBeenCalled()
    expect(await screen.findByText('This area is for administrators.')).toBeInTheDocument()
  })

  it('renders children immediately for an admin session without re-checking', () => {
    session = { authenticated: true, role: 'admin' }
    refresh.mockClear()
    render(
      <MemoryRouter>
        <AdminGate><div>Admin content</div></AdminGate>
      </MemoryRouter>,
    )
    expect(screen.getByText('Admin content')).toBeInTheDocument()
    expect(refresh).not.toHaveBeenCalled()
  })
})
