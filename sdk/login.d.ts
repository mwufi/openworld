export interface SignIn {
  issuer: string
  subject: string
  /** Send to your own server for verification. */
  ticket: string
}

/** Needs a browser, so don't call it during server rendering. */
export function signInWithDoor(issuer: string): {
  begin(): Promise<void>
  finish(): Promise<SignIn | null>
}
