// Keep the browser's connection policy in sync with the Vite build.
const api = process.env.VITE_API_BASE_URL?.trim()
if (api && (!api.startsWith('https://') || new URL(api).origin !== api)) {
  throw new Error('VITE_API_BASE_URL must be an HTTPS origin without a path.')
}

const policy = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  api ? `connect-src 'self' ${api}` : "connect-src 'self'",
].join('; ')

export const config = {
  headers: [{
    source: '/(.*)',
    headers: [
      { key: 'Content-Security-Policy', value: policy },
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'Permissions-Policy', value: 'microphone=(self), camera=(), geolocation=()' },
    ],
  }],
}
