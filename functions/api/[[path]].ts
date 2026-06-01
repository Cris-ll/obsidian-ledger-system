interface Env {
  FINANCE_API_ORIGIN?: string
  FINANCE_API_TOKEN?: string
  FINANCE_ACCESS_CLIENT_ID?: string
  FINANCE_ACCESS_CLIENT_SECRET?: string
}

export const onRequest: PagesFunction<Env> = async ({ env, request, params }) => {
  if (!isAllowedHost(request.url)) return Response.json({ error: 'forbidden' }, { status: 403 })

  const upstream = buildUpstreamUrl(request, params.path, env.FINANCE_API_ORIGIN)
  const headers = new Headers(request.headers)
  headers.delete('host')

  if (env.FINANCE_ACCESS_CLIENT_ID && env.FINANCE_ACCESS_CLIENT_SECRET) {
    headers.set('CF-Access-Client-Id', env.FINANCE_ACCESS_CLIENT_ID)
    headers.set('CF-Access-Client-Secret', env.FINANCE_ACCESS_CLIENT_SECRET)
  }
  if (env.FINANCE_API_TOKEN) headers.set('x-finance-token', env.FINANCE_API_TOKEN)

  return fetch(upstream, {
    method: request.method,
    headers,
    body: request.body,
    redirect: 'manual',
  })
}

function isAllowedHost(url: string) {
  const hostname = new URL(url).hostname
  return hostname === 'finance.vsdoex.asia' || hostname === 'localhost' || hostname === '127.0.0.1'
}

function buildUpstreamUrl(request: Request, pathParam: string | string[] | undefined, origin = 'https://finance-api.vsdoex.asia') {
  const path = Array.isArray(pathParam) ? pathParam.join('/') : pathParam || ''
  const source = new URL(request.url)
  const upstream = new URL(`/api/${path}`, origin)
  upstream.search = source.search
  return upstream
}
