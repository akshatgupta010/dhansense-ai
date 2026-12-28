import crypto from 'node:crypto'
import { MulterError } from 'multer'

export class ApiError extends Error {
  constructor(status, code, message, { fields, retryAfterSeconds } = {}) {
    super(message)
    this.status = status
    this.code = code
    this.fields = fields
    this.retryAfterSeconds = retryAfterSeconds
  }
}

export function attachRequestContext(req, res, next) {
  req.requestId = `req_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`
  req.startedAt = Date.now()
  res.setHeader('X-Request-Id', req.requestId)
  next()
}

export function noStore(req, res, next) {
  res.setHeader('Cache-Control', 'no-store')
  next()
}

export function checkOrigin(allowedOrigin) {
  return (req, res, next) => {
    const origin = req.headers.origin
    if (origin && origin !== allowedOrigin) {
      return next(new ApiError(403, 'INVALID_REQUEST', 'Request origin is not allowed.'))
    }
    return next()
  }
}

export function createAiGuards(config, now = () => Date.now()) {
  const buckets = new Map()
  let inFlight = 0
  let budgetDay = utcDay(now())
  let budgetUsed = 0

  function utcDay(ms) {
    return new Date(ms).toISOString().slice(0, 10)
  }

  function pruneWindow(clientKey, currentMs) {
    const cutoff = currentMs - config.rateLimitWindowMs
    const recent = (buckets.get(clientKey) ?? []).filter((ts) => ts > cutoff)
    if (recent.length === 0) buckets.delete(clientKey)
    else buckets.set(clientKey, recent)
    return recent
  }

  function preCheck(req, res, next) {
    if (!config.aiEnabled) {
      return next(new ApiError(503, 'AI_DISABLED', 'Sense AI is currently disabled. Use manual entry or local tools.'))
    }

    const currentMs = now()
    const clientKey = req.ip || req.socket?.remoteAddress || 'unknown'
    const recent = pruneWindow(clientKey, currentMs)
    if (recent.length >= config.rateLimitMax) {
      const oldest = recent[0]
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + config.rateLimitWindowMs - currentMs) / 1000))
      return next(new ApiError(429, 'RATE_LIMITED', 'Too many AI requests. Please wait before trying again.', {
        retryAfterSeconds,
      }))
    }
    recent.push(currentMs)
    buckets.set(clientKey, recent)

    if (inFlight >= config.maxInFlight) {
      return next(new ApiError(429, 'RATE_LIMITED', 'Sense AI is busy right now. Please try again in a moment.', {
        retryAfterSeconds: 2,
      }))
    }

    inFlight += 1
    let released = false
    const release = () => {
      if (released) return
      released = true
      inFlight = Math.max(0, inFlight - 1)
    }
    res.on('finish', release)
    res.on('close', release)
    return next()
  }

  function reserveBudget(units) {
    const today = utcDay(now())
    if (today !== budgetDay) {
      budgetDay = today
      budgetUsed = 0
    }
    if (budgetUsed + units > config.dailyBudget) {
      const nextUtcMidnight = Date.parse(`${today}T00:00:00.000Z`) + 86_400_000
      const retryAfterSeconds = Math.max(1, Math.ceil((nextUtcMidnight - now()) / 1000))
      throw new ApiError(429, 'AI_BUDGET_EXHAUSTED', 'Daily AI limit reached. Use manual entry or local tools.', {
        retryAfterSeconds,
      })
    }
    budgetUsed += units
  }

  return { preCheck, reserveBudget }
}

export function logRequest(req, status, errorCode) {
  // Operational metadata only — never log prompts, audio, transcripts, headers, or keys.
  const entry = {
    requestId: req.requestId,
    route: req.route?.path || 'unmatched',
    method: req.method,
    status,
    ...(errorCode ? { errorCode } : {}),
    durationMs: Date.now() - (req.startedAt ?? Date.now()),
  }
  console.log(JSON.stringify(entry))
}

export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err)

  let apiError
  if (err instanceof ApiError) {
    apiError = err
  } else if (err instanceof MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      apiError = new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Audio recording must be 1 MiB or smaller.')
    } else if (err.code === 'LIMIT_UNEXPECTED_FILE' || err.code === 'LIMIT_FILE_COUNT') {
      apiError = new ApiError(400, 'INVALID_REQUEST', 'Upload exactly one audio file in the "audio" field.')
    } else {
      apiError = new ApiError(400, 'INVALID_REQUEST', 'Invalid multipart upload.')
    }
  } else if (err?.type === 'entity.too.large') {
    apiError = new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large.')
  } else if (err instanceof SyntaxError && err?.status === 400) {
    apiError = new ApiError(400, 'INVALID_REQUEST', 'Request body must be valid JSON.')
  } else {
    apiError = new ApiError(500, 'INTERNAL_ERROR', 'Something went wrong. Please try again or use manual entry.')
  }

  if (apiError.retryAfterSeconds) {
    res.setHeader('Retry-After', String(apiError.retryAfterSeconds))
  }
  logRequest(req, apiError.status, apiError.code)

  return res.status(apiError.status).json({
    error: {
      code: apiError.code,
      message: apiError.message,
      ...(apiError.fields ? { fields: apiError.fields } : {}),
    },
    requestId: req.requestId,
  })
}
