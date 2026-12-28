import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ParadymWalletSdk } from '../ParadymWalletSdk'
import { credentialMetadataFetcher } from './resolveCredentialMetadataUri'

const metadataUri = 'https://issuer.example/credential-metadata'

// Only the agent's fetch, returning a credential metadata JWT that expires `expiresIn` seconds from now
const sdkWithMetadata = (expiresIn: number) => {
  const payload = { exp: Math.floor(Date.now() / 1000) + expiresIn }
  const jwt = [{ alg: 'ES256', typ: 'credential-metadata+jwt' }, payload]
    .map((part) => Buffer.from(JSON.stringify(part)).toString('base64url'))
    .concat('c2lnbmF0dXJl')
    .join('.')
  return { agent: { config: { fetch: async () => new Response(jwt) } } } as unknown as ParadymWalletSdk
}

test('credential metadata that has expired is rejected', async () => {
  await assert.rejects(credentialMetadataFetcher(sdkWithMetadata(-60))(metadataUri), /expired/)
})

test('credential metadata that has not expired is passed on', async () => {
  const response = await credentialMetadataFetcher(sdkWithMetadata(60))(metadataUri)
  assert.match(await response.text(), /\.c2lnbmF0dXJl$/)
})
