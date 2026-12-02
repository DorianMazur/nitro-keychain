import { ERROR_CODE } from './enums'

const KNOWN_ERROR_CODES = new Set<string>(Object.values(ERROR_CODE))
const CODE_PREFIX_PATTERN = /(?:^|:\s*)\[(E_[A-Z0-9_]+)\]\s*(.*)$/s

function stripNativeStackTrace(message: string): string {
  const stackStart = message.search(/\r?\n\s*(?:at\s+|Caused by:)/)
  const trimmed = (stackStart >= 0 ? message.slice(0, stackStart) : message).trim()
  return trimmed
}

/**
 * Error thrown when a native keychain operation fails.
 * Exposes a standardized `code` from {@link ERROR_CODE}.
 */
export class KeychainError extends Error {
  readonly code: ERROR_CODE

  constructor(code: ERROR_CODE, message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'KeychainError'
    this.code = code
  }
}

/**
 * Normalizes a rejected native error into a {@link KeychainError} with a
 * standardized `code` property.
 */
export function normalizeNativeError(error: unknown): KeychainError {
  if (error instanceof KeychainError) {
    return error
  }

  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : 'Unknown keychain error'

  const match = CODE_PREFIX_PATTERN.exec(rawMessage)
  if (match) {
    const [, rawCode, rawDetail] = match
    const code = KNOWN_ERROR_CODES.has(rawCode)
      ? (rawCode as ERROR_CODE)
      : ERROR_CODE.INTERNAL_ERROR
    const cleanMessage = stripNativeStackTrace(rawDetail)
    return new KeychainError(
      code,
      cleanMessage.length > 0 ? cleanMessage : rawCode,
      { cause: error }
    )
  }

  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof (error as { code?: unknown }).code === 'string' &&
    KNOWN_ERROR_CODES.has((error as { code: string }).code)
  ) {
    return new KeychainError(
      (error as { code: ERROR_CODE }).code,
      rawMessage,
      { cause: error }
    )
  }

  return new KeychainError(ERROR_CODE.INTERNAL_ERROR, rawMessage, {
    cause: error,
  })
}

export async function wrapNativeCall<T>(promise: Promise<T>): Promise<T> {
  try {
    return await promise
  } catch (error) {
    throw normalizeNativeError(error)
  }
}
