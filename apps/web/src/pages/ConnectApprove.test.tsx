import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { ConnectApprove } from './ConnectApprove'

const auth = { isAuthenticated: true, loading: false }
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth }))

const assign = vi.fn()
const fetchMock = vi.fn()

beforeEach(() => {
  auth.isAuthenticated = true
  assign.mockReset()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.stubGlobal('location', { ...window.location, assign })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/connect?request=abc']}>
      <ConnectApprove />
    </MemoryRouter>,
  )
}

test('approves only the permissions left switched on and returns to the app', async () => {
  fetchMock
    .mockResolvedValueOnce(
      Response.json({
        client_name: 'ChatGPT',
        redirect_host: 'chatgpt.com',
        scopes: ['brain:read', 'fitness:read'],
      }),
    )
    .mockResolvedValueOnce(
      Response.json({ redirect_url: 'https://chatgpt.com/cb?code=1' }),
    )
  renderPage()

  expect(await screen.findByText('Connect ChatGPT')).toBeInTheDocument()
  fireEvent.click(
    screen.getByRole('switch', {
      name: 'Read workouts, meals and body metrics',
    }),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Allow' }))

  await waitFor(() =>
    expect(assign).toHaveBeenCalledWith('https://chatgpt.com/cb?code=1'),
  )
  const [url, options] = fetchMock.mock.calls[1]
  expect(url).toBe('/api/connect/requests/abc')
  expect(JSON.parse(options.body)).toEqual({
    approve: true,
    scopes: ['brain:read'],
  })
})

test('asks signed-out visitors to log in and come back', () => {
  auth.isAuthenticated = false
  renderPage()
  expect(
    screen.getByRole('link', { name: 'Log in to continue' }),
  ).toHaveAttribute('href', '/login?next=%2Fconnect%3Frequest%3Dabc')
  expect(fetchMock).not.toHaveBeenCalled()
})
