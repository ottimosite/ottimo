import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Websites } from './Websites'

const existingWebsite = { id: 'site-1', name: 'Example', url: 'https://example.com', createdAt: '2026-09-20T00:00:00Z' }

function mockServer() {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input)
    if (url.includes('/.netlify/functions/audits-list')) {
      return new Response(JSON.stringify({ audits: [], websites: [existingWebsite] }), { status: 200 })
    }
    if (url.includes('/.netlify/functions/websites-add')) {
      const body = JSON.parse(String((init as RequestInit | undefined)?.body ?? '{}')) as { name: string; url: string }
      return new Response(JSON.stringify({
        website: { id: 'site-2', name: body.name, url: body.url, createdAt: '2026-09-21T00:00:00Z' },
      }), { status: 200 })
    }
    return new Response('unexpected request: ' + url, { status: 500 })
  })
}

describe('Websites', () => {
  beforeEach(() => {
    mockServer()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('lists the workspace websites from the server', async () => {
    render(<MemoryRouter><Websites /></MemoryRouter>)
    expect(await screen.findByText('Example')).toBeInTheDocument()
    expect(screen.getByText('https://example.com')).toBeInTheDocument()
    expect(screen.getByText('Not audited')).toBeInTheDocument()
    expect(screen.getByText('Your workspace')).toBeInTheDocument()
  })

  it('adds a website through the server and lists it', async () => {
    render(<MemoryRouter><Websites /></MemoryRouter>)
    await screen.findByText('Example')

    fireEvent.change(screen.getByPlaceholderText('My business'), { target: { value: 'Second' } })
    fireEvent.change(screen.getByPlaceholderText('example.com'), { target: { value: 'second.test' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add website' }))

    expect(await screen.findByText('Second')).toBeInTheDocument()
    expect(screen.getByText('https://second.test')).toBeInTheDocument()
  })

  it('rejects a missing name or an invalid URL before contacting the server', async () => {
    render(<MemoryRouter><Websites /></MemoryRouter>)
    await screen.findByText('Example')

    fireEvent.click(screen.getByRole('button', { name: 'Add website' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Add a name and a valid http(s) URL.')
    expect(globalThis.fetch).toHaveBeenCalledTimes(1)
  })
})
