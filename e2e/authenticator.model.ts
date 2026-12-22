type Authenticator = {
  savePasskey: () => Promise<void>
}

export type AuthFixtures = { storedPasskey: boolean; authenticator: Authenticator }
