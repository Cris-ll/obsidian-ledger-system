import { afterEach, describe, expect, it, vi } from 'vitest'
import { request } from './api'

describe('finance api client', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('GET 请求不发送 JSON 请求头，避免首屏跨域预检', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({ ok: true }))

    await request('/dashboard')

    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/^\/api\/dashboard\?_=\d+$/), {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      headers: undefined,
      body: undefined,
    })
  })

  it('带请求体时发送 JSON 请求头', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({ ok: true }))

    await request('/entries', { method: 'POST', body: { amount: 16.5 } })

    expect(fetchMock).toHaveBeenCalledWith('/api/entries', {
      method: 'POST',
      credentials: 'include',
      cache: 'default',
      headers: {
        'content-type': 'application/json',
      },
      body: '{"amount":16.5}',
    })
  })
})

function jsonResponse(data: unknown) {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: {
      'content-type': 'application/json',
    },
  })
}
