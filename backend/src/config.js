export function loadConfig(env = process.env) {
  const nodeEnv = env.NODE_ENV || 'development'
  const isProd = nodeEnv === 'production'
  const port = Number.parseInt(env.PORT || '5000', 10)
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error('PORT must be a valid TCP port number.')
  }

  const clientUrl = (env.CLIENT_URL || (isProd ? '' : 'http://localhost:5173')).trim().replace(/\/+$/, '')
  if (!clientUrl) {
    throw new Error('CLIENT_URL is required in production.')
  }
  const parsedClient = new URL(clientUrl)
  if (isProd && parsedClient.protocol !== 'https:') {
    throw new Error('CLIENT_URL must use HTTPS in production.')
  }

  const apiKey = (env.SARVAM_API_KEY || '').trim()
  const explicitFlag = env.AI_ENABLED?.trim().toLowerCase()
  const aiEnabled = explicitFlag === 'true'
    ? true
    : explicitFlag === 'false'
      ? false
      : !isProd && apiKey.length > 0

  if (aiEnabled && !apiKey) {
    throw new Error('SARVAM_API_KEY is required when AI_ENABLED is true.')
  }

  const sarvamBaseUrl = (env.SARVAM_BASE_URL || 'https://api.sarvam.ai').trim().replace(/\/+$/, '')
  const parsedSarvam = new URL(sarvamBaseUrl)
  if (parsedSarvam.protocol !== 'https:' && parsedSarvam.protocol !== 'http:') {
    throw new Error('SARVAM_BASE_URL must be an HTTP(S) URL.')
  }

  const dailyBudget = Number.parseInt(env.AI_DAILY_BUDGET || '100', 10)
  if (!Number.isInteger(dailyBudget) || dailyBudget < 1) {
    throw new Error('AI_DAILY_BUDGET must be a positive integer.')
  }

  const rateLimitMax = Number.parseInt(env.AI_RATE_LIMIT_MAX || '10', 10)
  const rateLimitWindowMs = Number.parseInt(env.AI_RATE_LIMIT_WINDOW_MS || String(5 * 60_000), 10)
  const maxInFlight = Number.parseInt(env.AI_MAX_IN_FLIGHT || '4', 10)

  return {
    nodeEnv,
    isProd,
    port,
    clientUrl: parsedClient.origin,
    aiEnabled,
    sarvamApiKey: apiKey,
    sarvamBaseUrl: parsedSarvam.origin,
    dailyBudget,
    rateLimitMax: Number.isInteger(rateLimitMax) && rateLimitMax > 0 ? rateLimitMax : 10,
    rateLimitWindowMs: Number.isInteger(rateLimitWindowMs) && rateLimitWindowMs > 0 ? rateLimitWindowMs : 300_000,
    maxInFlight: Number.isInteger(maxInFlight) && maxInFlight > 0 ? maxInFlight : 4,
    sttModel: 'saaras:v4',
    llmModel: 'sarvam-105b',
    sttTimeoutMs: 10_000,
    llmTimeoutMs: 12_000,
    requestDeadlineMs: 25_000,
    maxAudioBytes: 1024 * 1024,
    maxAudioSeconds: 30,
    maxProviderResponseBytes: 64 * 1024,
  }
}
