import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import multer from 'multer'
import { createSarvamAdapter } from './integrations/sarvam.js'
import {
  ApiError,
  attachRequestContext,
  checkOrigin,
  createAiGuards,
  errorHandler,
  logRequest,
  noStore,
} from './middleware/security.js'
import { textRequestSchema, voiceFieldsSchema } from './sense/schemas.js'
import { createSenseService } from './sense/service.js'
import { validatePcmWav } from './sense/wav.js'

function formatZodFields(error) {
  return error.issues.map((issue) => ({
    path: issue.path.join('.') || 'body',
    code: issue.code,
  }))
}

export function createApp({ config, sarvam, clock } = {}) {
  const adapter = sarvam ?? createSarvamAdapter(config)
  const sense = createSenseService(adapter, config, clock)
  const guards = createAiGuards(config)

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: config.maxAudioBytes,
      files: 1,
      fields: 3,
      parts: 5,
    },
  })

  const app = express()
  app.disable('x-powered-by')
  app.use(attachRequestContext)
  app.use(helmet())
  app.use(cors({ origin: config.clientUrl }))

  app.get('/health', (req, res) => {
    res.json({
      status: 'ok',
      service: 'DhanSense-AI',
    })
  })

  app.post(
    '/api/v1/sense/text',
    noStore,
    checkOrigin(config.clientUrl),
    guards.preCheck,
    express.json({ limit: '100kb' }),
    async (req, res) => {
      const parsed = textRequestSchema.safeParse(req.body)
      if (!parsed.success) {
        const hasConsentIssue = parsed.error.issues.some((issue) => issue.path[0] === 'consent')
        throw new ApiError(
          400,
          hasConsentIssue ? 'CONSENT_REQUIRED' : 'INVALID_REQUEST',
          hasConsentIssue ? 'Explicit consent is required before sending text to AI.' : 'Check your request text and language.',
          { fields: formatZodFields(parsed.error) },
        )
      }

      guards.reserveBudget(1)
      const controller = new AbortController()
      res.on('close', () => {
        if (!res.writableEnded) controller.abort()
      })

      const data = await sense.handleText({
        text: parsed.data.text,
        language: parsed.data.language,
        signal: controller.signal,
      })

      logRequest(req, 200)
      res.json({ data, requestId: req.requestId })
    },
  )

  app.post(
    '/api/v1/sense/voice',
    noStore,
    checkOrigin(config.clientUrl),
    guards.preCheck,
    upload.single('audio'),
    async (req, res) => {
      if (!req.file?.buffer) {
        throw new ApiError(400, 'INVALID_REQUEST', 'Attach a WAV audio recording in the "audio" field.')
      }

      const parsed = voiceFieldsSchema.safeParse(req.body)
      if (!parsed.success) {
        const hasConsentIssue = parsed.error.issues.some((issue) => issue.path[0] === 'consent')
        throw new ApiError(
          400,
          hasConsentIssue ? 'CONSENT_REQUIRED' : 'INVALID_REQUEST',
          hasConsentIssue ? 'Explicit consent is required before sending audio to AI.' : 'Check your language setting.',
          { fields: formatZodFields(parsed.error) },
        )
      }

      const wavBuffer = req.file.buffer
      validatePcmWav(wavBuffer)
      guards.reserveBudget(2)
      const controller = new AbortController()
      res.on('close', () => {
        if (!res.writableEnded) controller.abort()
      })

      try {
        const data = await sense.handleVoice({
          wavBuffer,
          language: parsed.data.language,
          spokenLanguage: parsed.data.spokenLanguage,
          signal: controller.signal,
        })
        logRequest(req, 200)
        res.json({ data, requestId: req.requestId })
      } finally {
        req.file.buffer = undefined
      }
    },
  )

  app.use((req, res, next) => {
    next(new ApiError(404, 'NOT_FOUND', 'Endpoint not found.'))
  })

  app.use(errorHandler)
  return app
}
