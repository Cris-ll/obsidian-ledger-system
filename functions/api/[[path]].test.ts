import { afterEach, describe, expect, it, vi } from 'vitest'
import { onRequest } from './[[path]]'

describe('finance Pages API proxy', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('正式域名请求会带服务凭据转发到 API', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'))

    await onRequest({
      env: {
        FINANCE_API_ORIGIN: 'https://api.example.test',
        FINANCE_API_TOKEN: 'finance-token',
        FINANCE_ACCESS_CLIENT_ID: 'client-id',
        FINANCE_ACCESS_CLIENT_SECRET: 'client-secret',
      },
      request: new Request('https://finance.vsdoex.asia/api/self-test?check=1'),
      params: { path: 'self-test' },
    } as unknown as EventContext<unknown, string, Record<string, unknown>>)

    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toBe('https://api.example.test/api/self-test?check=1')
    const headers = new Headers((init as RequestInit).headers)
    expect(headers.get('x-finance-token')).toBe('finance-token')
    expect(headers.get('CF-Access-Client-Id')).toBe('client-id')
    expect(headers.get('CF-Access-Client-Secret')).toBe('client-secret')
  })

  it('Pages 默认域名不能代理财务 API', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'))

    const response = await onRequest({
      env: {},
      request: new Request('https://finance-dashboard-dq3.pages.dev/api/self-test'),
      params: { path: 'self-test' },
    } as unknown as EventContext<unknown, string, Record<string, unknown>>)

    expect(response.status).toBe(403)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
