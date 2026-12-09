import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { Home } from '../pages/PublicPages'

describe('public service pages', () => {
  it('marks current and planned live audit coverage on the home page', () => {
    render(<MemoryRouter><Home /></MemoryRouter>)

    expect(screen.getByRole('heading', { name: /Four live audit lenses. Two planned domains./i })).toBeInTheDocument()
    expect(screen.getAllByText('Live audit')).toHaveLength(4)
    expect(screen.getAllByText('Planned for live audit')).toHaveLength(2)
  })
})
