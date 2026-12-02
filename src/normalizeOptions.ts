import type { AuthenticationPrompt, GetOptions, SetOptions } from './types'

export const AUTH_PROMPT_DEFAULTS: Readonly<
  Required<Pick<AuthenticationPrompt, 'title' | 'cancel'>>
> = {
  title: 'Authenticate to retrieve secret',
  cancel: 'Cancel',
}

/**
 * Returns a new options object with default authentication prompt fields filled in,
 * without mutating the caller's options or nested `authenticationPrompt` object.
 */
export function normalizeAuthPrompt<T extends SetOptions | GetOptions>(
  options?: T
): T & { authenticationPrompt: AuthenticationPrompt } {
  const prompt = options?.authenticationPrompt
  const title = prompt?.title ?? AUTH_PROMPT_DEFAULTS.title
  const cancel = prompt?.cancel ?? AUTH_PROMPT_DEFAULTS.cancel

  return {
    ...(options as T),
    authenticationPrompt: {
      ...prompt,
      title,
      cancel,
    },
  }
}
