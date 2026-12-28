export const MAX_RECORDING_SECONDS = 30
export const MAX_WAV_BYTES = 1024 * 1024
const TARGET_SAMPLE_RATE = 16_000

export interface RecordingSession {
  stop: () => Promise<Blob>
  cancel: () => void
}

export function encodePcmWav16kMono(samples: Float32Array): Blob {
  if (samples.length === 0) {
    throw new Error('Recording is empty. Try speaking again or type your message.')
  }
  if (samples.length > TARGET_SAMPLE_RATE * MAX_RECORDING_SECONDS) {
    throw new Error('Recording must be 30 seconds or shorter.')
  }

  const dataBytes = samples.length * 2
  const buffer = new ArrayBuffer(44 + dataBytes)
  const view = new DataView(buffer)

  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) {
      view.setUint8(offset + i, text.charCodeAt(i))
    }
  }

  writeAscii(0, 'RIFF')
  view.setUint32(4, 36 + dataBytes, true)
  writeAscii(8, 'WAVE')
  writeAscii(12, 'fmt ')
  view.setUint32(16, 16, true) // PCM chunk size
  view.setUint16(20, 1, true) // PCM format
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, TARGET_SAMPLE_RATE, true)
  view.setUint32(28, TARGET_SAMPLE_RATE * 2, true) // byte rate
  view.setUint16(32, 2, true) // block align
  view.setUint16(34, 16, true) // bits per sample
  writeAscii(36, 'data')
  view.setUint32(40, dataBytes, true)

  let offset = 44
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]))
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true)
    offset += 2
  }

  if (buffer.byteLength > MAX_WAV_BYTES) {
    throw new Error('Recording is larger than 1 MiB. Record a shorter clip.')
  }

  return new Blob([buffer], { type: 'audio/wav' })
}

export async function convertBlobToWav16kMono(blob: Blob): Promise<Blob> {
  if (blob.size === 0) {
    throw new Error('Audio clip is empty. Try recording again or choose another file.')
  }
  const AudioCtx = window.AudioContext
    ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AudioCtx || typeof OfflineAudioContext === 'undefined') {
    throw new Error('Audio conversion is not supported in this browser. Type your message instead.')
  }

  const context = new AudioCtx()
  let decoded: AudioBuffer
  try {
    const arrayBuffer = await blob.arrayBuffer()
    decoded = await context.decodeAudioData(arrayBuffer)
  } catch {
    throw new Error('Could not decode this audio clip. Try recording again or typing instead.')
  } finally {
    await context.close().catch(() => {})
  }

  if (decoded.duration <= 0) {
    throw new Error('Audio clip contains no sound. Try recording again.')
  }
  if (decoded.duration > MAX_RECORDING_SECONDS + 0.25) {
    throw new Error('Audio must be 30 seconds or shorter.')
  }

  const frameCount = Math.min(
    TARGET_SAMPLE_RATE * MAX_RECORDING_SECONDS,
    Math.max(1, Math.round(decoded.duration * TARGET_SAMPLE_RATE)),
  )
  const offline = new OfflineAudioContext(1, frameCount, TARGET_SAMPLE_RATE)
  const source = offline.createBufferSource()
  source.buffer = decoded
  source.connect(offline.destination)
  source.start(0)
  const rendered = await offline.startRendering()
  return encodePcmWav16kMono(rendered.getChannelData(0))
}

function pickRecorderMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']
  return candidates.find((type) => MediaRecorder.isTypeSupported(type))
}

export async function startMicrophoneRecording(
  onAutoStop: (blob: Blob) => void,
  onError: () => void,
): Promise<RecordingSession> {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    throw new Error('Microphone recording is not supported in this browser. Type your message or upload an audio clip.')
  }

  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  } catch {
    throw new Error('Microphone access was denied. Allow mic permission, upload a clip, or type instead.')
  }

  const releaseTracks = () => {
    for (const track of stream.getTracks()) track.stop()
  }
  let recorder: MediaRecorder
  try {
    const mimeType = pickRecorderMimeType()
    recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
  } catch (error) {
    releaseTracks()
    throw error
  }
  const chunks: BlobPart[] = []
  let cancelled = false
  let stopped = false
  let finishStop: ((blob: Blob) => void) | null = null
  let failStop: ((error: Error) => void) | null = null

  const timer = window.setTimeout(() => {
    if (!stopped && recorder.state !== 'inactive') {
      recorder.stop()
    }
  }, MAX_RECORDING_SECONDS * 1000)

  recorder.addEventListener('dataavailable', (event) => {
    if (event.data.size > 0) chunks.push(event.data)
  })

  recorder.addEventListener('error', () => {
    window.clearTimeout(timer)
    releaseTracks()
    if (cancelled) return
    cancelled = true
    if (failStop) failStop(new Error('Recording failed. Try again or type instead.'))
    else onError()
  })

  recorder.addEventListener('stop', () => {
    window.clearTimeout(timer)
    releaseTracks()
    stopped = true
    if (cancelled) return
    const rawBlob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' })
    if (finishStop) finishStop(rawBlob)
    else onAutoStop(rawBlob)
  })

  try {
    recorder.start()
  } catch (error) {
    window.clearTimeout(timer)
    releaseTracks()
    throw error
  }

  return {
    stop() {
      if (stopped) {
        return Promise.resolve(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }))
      }
      return new Promise<Blob>((resolve, reject) => {
        finishStop = resolve
        failStop = reject
        if (recorder.state !== 'inactive') recorder.stop()
      })
    },
    cancel() {
      cancelled = true
      window.clearTimeout(timer)
      if (recorder.state !== 'inactive') recorder.stop()
      releaseTracks()
    },
  }
}
