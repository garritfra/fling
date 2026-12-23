/**
 * An error with a message for the assistant, in English like the descriptions of the functions.
 * The codes are mapped to exceptions in `AssistantTasks.kt`.
 */
export class AssistantError extends Error {
  constructor(
    /** `notReady`: the user has to open the app first, e.g. to sign in. */
    readonly code: 'invalid' | 'notFound' | 'notReady',
    message: string,
  ) {
    super(message);
  }
}
