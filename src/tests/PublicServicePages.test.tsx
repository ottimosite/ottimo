import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { Home } from '../pages/PublicPages'

describe('public service pages', () => {
  it('marks current and planned live audit coverage on the home page', () => {
    render(<MemoryRouter><Home /></MemoryRouter>)

    expect(screen.getByRole('heading', { name: /Five lenses, measured on every audit./i })).toBeInTheDocument()
    expect(screen.getAllByText('Live audit')).toHaveLength(5)
    expect(screen.getAllByText('Planned — not measured yet')).toHaveLength(1)
  })
})
