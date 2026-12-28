export interface SignIn {
  issuer: string
  subject: string
  /** Send to your own server for verification. */
  ticket: string
}

export function signInWithDoor(issuer: string): {
  begin(): Promise<void>
  finish(): Promise<SignIn | null>
}
