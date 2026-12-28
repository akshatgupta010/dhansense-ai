import { ApiError } from '../middleware/security.js'

const SAMPLE_RATE = 16_000
const CHANNELS = 1
const BITS_PER_SAMPLE = 16
const BYTES_PER_SAMPLE = BITS_PER_SAMPLE / 8
const BYTE_RATE = SAMPLE_RATE * CHANNELS * BYTES_PER_SAMPLE
const BLOCK_ALIGN = CHANNELS * BYTES_PER_SAMPLE
const MAX_DURATION_SECONDS = 30
const MAX_DATA_BYTES = BYTE_RATE * MAX_DURATION_SECONDS

/**
 * Validates that a buffer is a well-formed 16 kHz mono 16-bit PCM RIFF/WAVE file
 * of at most 30 seconds. Returns `{ durationSeconds, dataBytes }`.
 */
export function validatePcmWav(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 44) {
    throw new ApiError(422, 'INVALID_AUDIO', 'Upload a valid 16 kHz mono 16-bit PCM WAV recording.')
  }
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') {
    throw new ApiError(422, 'INVALID_AUDIO', 'Audio must be a valid RIFF/WAVE file.')
  }
  const riffSize = buffer.readUInt32LE(4)
  if (riffSize + 8 !== buffer.length) {
    throw new ApiError(422, 'INVALID_AUDIO', 'Audio length does not match its WAV header.')
  }

  const end = riffSize + 8
  let offset = 12
  let fmt = null
  let dataBytes = null

  while (offset + 8 <= end) {
    const chunkId = buffer.toString('ascii', offset, offset + 4)
    const chunkSize = buffer.readUInt32LE(offset + 4)
    const chunkStart = offset + 8
    const chunkEnd = chunkStart + chunkSize
    if (chunkEnd > end) {
      throw new ApiError(422, 'INVALID_AUDIO', 'Audio chunk exceeds container bounds.')
    }

    if (chunkId === 'fmt ') {
      if (fmt || chunkSize < 16) {
        throw new ApiError(422, 'INVALID_AUDIO', 'Invalid WAV format chunk.')
      }
      fmt = {
        audioFormat: buffer.readUInt16LE(chunkStart),
        channels: buffer.readUInt16LE(chunkStart + 2),
        sampleRate: buffer.readUInt32LE(chunkStart + 4),
        byteRate: buffer.readUInt32LE(chunkStart + 8),
        blockAlign: buffer.readUInt16LE(chunkStart + 12),
        bitsPerSample: buffer.readUInt16LE(chunkStart + 14),
      }
    } else if (chunkId === 'data') {
      if (dataBytes !== null) {
        throw new ApiError(422, 'INVALID_AUDIO', 'Multiple WAV data chunks are not supported.')
      }
      dataBytes = chunkSize
    }

    // RIFF chunks are word-aligned (padded to even byte boundary).
    offset = chunkEnd + (chunkSize % 2)
  }

  if (offset !== end || !fmt || dataBytes === null) {
    throw new ApiError(422, 'INVALID_AUDIO', 'WAV file is missing required format or data chunks.')
  }
  if (
    fmt.audioFormat !== 1
    || fmt.channels !== CHANNELS
    || fmt.sampleRate !== SAMPLE_RATE
    || fmt.bitsPerSample !== BITS_PER_SAMPLE
    || fmt.blockAlign !== BLOCK_ALIGN
    || fmt.byteRate !== BYTE_RATE
  ) {
    throw new ApiError(422, 'INVALID_AUDIO', 'Audio must be 16 kHz mono 16-bit PCM WAV.')
  }
  if (dataBytes === 0 || dataBytes % BLOCK_ALIGN !== 0) {
    throw new ApiError(422, 'INVALID_AUDIO', 'WAV recording contains no complete audio samples.')
  }
  if (dataBytes > MAX_DATA_BYTES) {
    throw new ApiError(422, 'INVALID_AUDIO', 'Recording must be 30 seconds or shorter.')
  }

  return { durationSeconds: dataBytes / BYTE_RATE, dataBytes }
}
