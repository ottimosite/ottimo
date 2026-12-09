import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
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
    if (url.includes('/.netlify/functions/websites-delete')) {
      const body = JSON.parse(String((init as RequestInit | undefined)?.body ?? '{}')) as { websiteId: string }
      return new Response(JSON.stringify({ deleted: true, websiteId: body.websiteId }), { status: 200 })
    }
    if (url.includes('/.netlify/functions/websites-rename')) {
      const body = JSON.parse(String((init as RequestInit | undefined)?.body ?? '{}')) as { name: string }
      return new Response(JSON.stringify({
        website: { ...existingWebsite, name: body.name },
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

  it('removes a website only after confirmation', async () => {
    render(<MemoryRouter><Websites /></MemoryRouter>)
    await screen.findByText('Example')

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))

    // The confirm names the website and says what happens to its audits.
    expect(screen.getByText('Remove Example? Its audits will be kept.')).toBeInTheDocument()
    expect(screen.getByText('Example')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Remove website' }))

    await waitFor(() => expect(screen.queryByText('Example')).not.toBeInTheDocument())
    expect(screen.queryByText('https://example.com')).not.toBeInTheDocument()
    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/.netlify/functions/websites-delete'),
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ websiteId: 'site-1' }),
      }),
    )
  })

  it('keeps the website when removal is cancelled', async () => {
    render(<MemoryRouter><Websites /></MemoryRouter>)
    await screen.findByText('Example')

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    expect(screen.getByText('Remove Example? Its audits will be kept.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByText('Remove Example? Its audits will be kept.')).not.toBeInTheDocument()
    expect(screen.getByText('Example')).toBeInTheDocument()
    expect(globalThis.fetch).not.toHaveBeenCalledWith(
      expect.stringContaining('/.netlify/functions/websites-delete'),
      expect.anything(),
    )
  })

  it('renames a website inline through the server', async () => {
    render(<MemoryRouter><Websites /></MemoryRouter>)
    await screen.findByText('Example')

    fireEvent.click(screen.getByRole('button', { name: 'Rename' }))
    fireEvent.change(screen.getByLabelText('New name for Example'), { target: { value: 'Renamed' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Renamed')).toBeInTheDocument()
    expect(screen.getByText('https://example.com')).toBeInTheDocument()
    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/.netlify/functions/websites-rename'),
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ websiteId: 'site-1', name: 'Renamed' }),
      }),
    )
  })
})
