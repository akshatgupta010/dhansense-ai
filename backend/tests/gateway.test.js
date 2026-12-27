import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createApp } from '../src/app.js'
import { loadConfig } from '../src/config.js'
import { createSarvamAdapter } from '../src/integrations/sarvam.js'
import { ApiError } from '../src/middleware/security.js'
import { validatePcmWav } from '../src/sense/wav.js'

function makeTestWav(samplesCount = 1600, sampleRate = 16_000, channels = 1, bits = 16) {
  const blockAlign = channels * (bits / 8)
  const dataBytes = samplesCount * blockAlign
  const buf = Buffer.alloc(44 + dataBytes)
  buf.write('RIFF', 0, 'ascii')
  buf.writeUInt32LE(36 + dataBytes, 4)
  buf.write('WAVE', 8, 'ascii')
  buf.write('fmt ', 12, 'ascii')
  buf.writeUInt32LE(16, 16)
  buf.writeUInt16LE(1, 20)
  buf.writeUInt16LE(channels, 22)
  buf.writeUInt32LE(sampleRate, 24)
  buf.writeUInt32LE(sampleRate * blockAlign, 28)
  buf.writeUInt16LE(blockAlign, 32)
  buf.writeUInt16LE(bits, 34)
  buf.write('data', 36, 'ascii')
  buf.writeUInt32LE(dataBytes, 40)
  return buf
}

function testConfig(overrides = {}) {
  return {
    ...loadConfig({
      NODE_ENV: 'test',
      CLIENT_URL: 'http://localhost:5173',
      SARVAM_API_KEY: 'test-key',
      AI_ENABLED: 'true',
      AI_DAILY_BUDGET: '10',
      AI_RATE_LIMIT_MAX: '10',
    }),
    ...overrides,
  }
}

async function withServer(app, fn) {
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  const { port } = server.address()
  try {
    await fn(`http://127.0.0.1:${port}`)
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
}

describe('WAV validation', () => {
  it('accepts valid 16 kHz mono 16-bit PCM WAV', () => {
    const info = validatePcmWav(makeTestWav(16_000))
    assert.equal(info.durationSeconds, 1)
    assert.equal(info.dataBytes, 32_000)
  })

  it('rejects MP3/ID3 headers, wrong sample rate, stereo, and clips > 30s', () => {
    assert.throws(() => validatePcmWav(Buffer.from('ID3\x04fake mp3 bytes'.padEnd(64, 'x'))), { code: 'INVALID_AUDIO' })
    assert.throws(() => validatePcmWav(makeTestWav(1600, 44_100)), { code: 'INVALID_AUDIO' })
    assert.throws(() => validatePcmWav(makeTestWav(1600, 16_000, 2)), { code: 'INVALID_AUDIO' })
    assert.throws(() => validatePcmWav(makeTestWav(16_000 * 31)), { code: 'INVALID_AUDIO' })
  })
})

describe('Express AI gateway', () => {
  it('serves /health even when AI is disabled without calling Sarvam', async () => {
    let calls = 0
    const sarvam = {
      transcribeAudio: async () => { calls += 1; return { transcript: 'hi' } },
      classifyAndExtract: async () => { calls += 1; return { status: 'unsupported' } },
    }
    const app = createApp({ config: testConfig({ aiEnabled: false }), sarvam })
    await withServer(app, async (base) => {
      const health = await fetch(`${base}/health`)
      assert.equal(health.status, 200)
      assert.deepEqual(await health.json(), { status: 'ok', service: 'DhanSense-AI' })

      const textRes = await fetch(`${base}/api/v1/sense/text`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'spent 100 today', language: 'en', consent: true }),
      })
      assert.equal(textRes.status, 503)
      assert.equal((await textRes.json()).error.code, 'AI_DISABLED')
      assert.equal(calls, 0)
    })
  })

  it('rejects missing consent and disallowed Origin with zero provider calls', async () => {
    let calls = 0
    const sarvam = {
      transcribeAudio: async () => { calls += 1; return { transcript: 'x' } },
      classifyAndExtract: async () => { calls += 1; return { status: 'unsupported' } },
    }
    const app = createApp({ config: testConfig(), sarvam })
    await withServer(app, async (base) => {
      const badConsent = await fetch(`${base}/api/v1/sense/text`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'lunch 150', language: 'en', consent: false }),
      })
      assert.equal(badConsent.status, 400)
      assert.equal((await badConsent.json()).error.code, 'CONSENT_REQUIRED')

      const badOrigin = await fetch(`${base}/api/v1/sense/text`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
        body: JSON.stringify({ text: 'lunch 150', language: 'en', consent: true }),
      })
      assert.equal(badOrigin.status, 403)
      assert.equal(calls, 0)
    })
  })

  it('skips STT for text input and converts future dates to clarification (AC-08/09)', async () => {
    let sttCalls = 0
    let llmCalls = 0
    const sarvam = {
      transcribeAudio: async () => { sttCalls += 1; return { transcript: '' } },
      classifyAndExtract: async (text, language, today) => {
        llmCalls += 1
        assert.equal(today, '2026-12-26')
        assert.equal(language, 'en')
        if (text.includes('tomorrow')) {
          return {
            status: 'recognized',
            intent: 'add_transactions',
            drafts: [{ date: '2026-12-27', type: 'expense', amountPaise: 10000, description: 'Future' }],
          }
        }
        return {
          status: 'recognized',
          intent: 'add_transactions',
          drafts: [
            { date: today, type: 'expense', amountPaise: 20000, description: 'Petrol', category: 'Transport' },
            { date: today, type: 'expense', amountPaise: 15000, description: 'Lunch', category: 'Food' },
          ],
        }
      },
    }
    const app = createApp({
      config: testConfig(),
      sarvam,
      clock: () => new Date('2026-12-26T10:00:00Z'),
    })
    await withServer(app, async (base) => {
      const ok = await fetch(`${base}/api/v1/sense/text`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
        body: JSON.stringify({ text: 'Aaj petrol pe 200 aur lunch pe 150', language: 'en', consent: true }),
      })
      assert.equal(ok.status, 200)
      assert.equal(ok.headers.get('cache-control'), 'no-store')
      const body = await ok.json()
      assert.equal(body.data.intent, 'add_transactions')
      assert.equal(body.data.drafts.length, 2)
      assert.equal(sttCalls, 0)
      assert.equal(llmCalls, 1)

      const future = await fetch(`${base}/api/v1/sense/text`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'spent 100 tomorrow', language: 'en', consent: true }),
      })
      assert.equal(future.status, 200)
      assert.deepEqual((await future.json()).data, { status: 'needs_clarification', missingFields: ['date'] })
    })
  })

  it('handles voice flow, blocks empty transcript before LLM, and rejects fake WAV', async () => {
    let llmCalls = 0
    let transcript = 'Aaj lunch pe 150'
    const sarvam = {
      transcribeAudio: async () => {
        if (!transcript) throw new ApiError(422, 'TRANSCRIPT_EMPTY', 'No speech detected.')
        return { transcript }
      },
      classifyAndExtract: async (text, _lang, today) => {
        llmCalls += 1
        assert.equal(text, 'Aaj lunch pe 150')
        return {
          status: 'recognized',
          intent: 'add_transactions',
          drafts: [{ date: today, type: 'expense', amountPaise: 15000, description: 'Lunch', category: 'Food' }],
        }
      },
    }
    const app = createApp({
      config: testConfig(),
      sarvam,
      clock: () => new Date('2026-12-26T10:00:00Z'),
    })
    await withServer(app, async (base) => {
      const formOk = new FormData()
      formOk.append('audio', new Blob([makeTestWav(1600)], { type: 'audio/wav' }), 'ok.wav')
      formOk.append('language', 'en')
      formOk.append('consent', 'true')
      const ok = await fetch(`${base}/api/v1/sense/voice`, { method: 'POST', body: formOk })
      assert.equal(ok.status, 200)
      const body = await ok.json()
      assert.equal(body.data.transcript, 'Aaj lunch pe 150')
      assert.equal(body.data.drafts[0].amountPaise, 15000)
      assert.equal(llmCalls, 1)

      transcript = ''
      const formEmpty = new FormData()
      formEmpty.append('audio', new Blob([makeTestWav(1600)], { type: 'audio/wav' }), 'empty.wav')
      formEmpty.append('language', 'en')
      formEmpty.append('consent', 'true')
      const empty = await fetch(`${base}/api/v1/sense/voice`, { method: 'POST', body: formEmpty })
      assert.equal(empty.status, 422)
      assert.equal((await empty.json()).error.code, 'TRANSCRIPT_EMPTY')
      assert.equal(llmCalls, 1)

      const formBad = new FormData()
      formBad.append('audio', new Blob([Buffer.from('ID3\x04not a wav'.padEnd(64, '0'))], { type: 'audio/wav' }), 'fake.wav')
      formBad.append('language', 'en')
      formBad.append('consent', 'true')
      const bad = await fetch(`${base}/api/v1/sense/voice`, { method: 'POST', body: formBad })
      assert.equal(bad.status, 422)
      assert.equal((await bad.json()).error.code, 'INVALID_AUDIO')
    })
  })

  it('enforces daily budget and rate limit', async () => {
    const sarvam = {
      transcribeAudio: async () => ({ transcript: 'hi' }),
      classifyAndExtract: async () => ({ status: 'unsupported' }),
    }
    const app = createApp({ config: testConfig({ dailyBudget: 1 }), sarvam })
    await withServer(app, async (base) => {
      const first = await fetch(`${base}/api/v1/sense/text`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'hello', language: 'en', consent: true }),
      })
      assert.equal(first.status, 200)

      const second = await fetch(`${base}/api/v1/sense/text`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'hello again', language: 'en', consent: true }),
      })
      assert.equal(second.status, 429)
      assert.equal((await second.json()).error.code, 'AI_BUDGET_EXHAUSTED')
    })
  })
})

describe('Sarvam adapter safety', () => {
  it('keeps auto-detection separate from response language and resolves explicit today in a batch', async () => {
    const config = testConfig()
    const draft = { type: 'expense', date: ' Today ', description: 'चहा', amountPaise: 3500 }
    const adapter = createSarvamAdapter(config, async (url, options) => {
      if (url.endsWith('/speech-to-text')) {
        assert.equal(options.body.has('language_code'), false)
        return Response.json({ transcript: 'आज चहा आणि बसवर खर्च केला.' })
      }
      const body = JSON.parse(options.body)
      assert.match(body.messages[0].content, /Marathi/)
      const content = JSON.stringify({
        status: 'recognized', intent: 'add_transactions',
        drafts: [draft, { ...draft, description: 'बस', amountPaise: 6000 }],
      })
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content } }] })
    })
    const { transcript } = await adapter.transcribeAudio(makeTestWav())
    const result = await adapter.classifyAndExtract(transcript, 'mr', '2026-12-27')
    assert.deepEqual(result.drafts.map(row => row.date), ['2026-12-27', '2026-12-27'])
  })

  it('rejects truncated or malformed LLM output', async () => {
    const truncated = createSarvamAdapter(testConfig(), async () =>
      new Response(JSON.stringify({
        choices: [{ finish_reason: 'length', message: { content: '{"status":"unsupported"}' } }],
      }), { status: 200 }),
    )
    await assert.rejects(() => truncated.classifyAndExtract('hi', 'en', '2026-12-26'), { code: 'AI_INVALID_RESPONSE' })

    const badFocus = createSarvamAdapter(testConfig(), async () =>
      new Response(JSON.stringify({
        choices: [{
          finish_reason: 'stop',
          message: {
            content: JSON.stringify({
              status: 'recognized',
              intent: 'explain_finances',
              topic: 'runway',
              focus: 'allocation_breakdown',
              drafts: null,
              amountPaise: null,
              missingFields: null,
            }),
          },
        }],
      }), { status: 200 }),
    )
    await assert.rejects(() => badFocus.classifyAndExtract('runway?', 'en', '2026-12-26'), { code: 'AI_INVALID_RESPONSE' })
  })
})
