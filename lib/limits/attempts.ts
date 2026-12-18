/** The user repeated an action too many times in a short while. The caller answers with "wait a few minutes". */
export class TooManyAttemptsError extends Error {
  constructor(action: string) {
    super(`Too many attempts: ${action}`);
    this.name = "TooManyAttemptsError";
  }
}
