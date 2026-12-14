import assert from 'node:assert/strict'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { test } from 'node:test'
import { type AgentContext, ConsoleLogger, JweService, JwsService, Kms, LogLevel } from '@credo-ts/core'
import {
  OpenId4VcHolderApi,
  OpenId4VciHolderService,
  type OpenId4VciResolvedCredentialOffer,
} from '@credo-ts/openid4vc'
import { credentialResponseEncryption } from './credentialResponseEncryption'

// These tests run Credo's holder with the mode the SDK passes, against a fake issuer. The KMS, JWS and JWE services
// are stubbed, so they check what the wallet sends and which keys it uses, not the cryptography.

const credentialIssuer = 'https://issuer.example'
const requestEncryptionKid = 'issuer-request-encryption-key'
const transactionId = 'transaction-1'

const newP256Jwk = () => generateKeyPairSync('ec', { namedCurve: 'P-256' }).publicKey.export({ format: 'jwk' })

const base64Url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')

// An issuer that publishes credential request and response encryption, required or not
const encryptionMetadata = (encryptionRequired: boolean) => ({
  credential_request_encryption: {
    jwks: { keys: [{ ...newP256Jwk(), kid: requestEncryptionKid, use: 'enc', alg: 'ECDH-ES' }] },
    enc_values_supported: ['A128GCM'],
    encryption_required: encryptionRequired,
  },
  credential_response_encryption: {
    alg_values_supported: ['ECDH-ES'],
    enc_values_supported: ['A128GCM'],
    encryption_required: encryptionRequired,
  },
})

function setup(issuerEncryptionMetadata: object) {
  const credentialConfiguration = {
    format: 'dc+sd-jwt',
    vct: `${credentialIssuer}/pid`,
    cryptographic_binding_methods_supported: ['jwk'],
    proof_types_supported: { jwt: { proof_signing_alg_values_supported: ['ES256'] } },
  }
  const metadata = {
    originalDraftVersion: 'V1',
    credentialIssuer: {
      credential_issuer: credentialIssuer,
      credential_endpoint: `${credentialIssuer}/credential`,
      deferred_credential_endpoint: `${credentialIssuer}/deferred-credential`,
      credential_configurations_supported: { pid: credentialConfiguration },
      ...issuerEncryptionMetadata,
    },
    authorizationServers: [],
    knownCredentialConfigurations: { pid: credentialConfiguration },
  }
  const resolvedCredentialOffer = {
    metadata,
    credentialOfferPayload: { credential_issuer: credentialIssuer, credential_configuration_ids: ['pid'] },
    offeredCredentialConfigurations: { pid: credentialConfiguration },
  } as unknown as OpenId4VciResolvedCredentialOffer

  // What the issuer receives: the request, and the plaintext of each encrypted request
  const requests: Array<{ url: string; contentType: string | null; body: string }> = []
  const encryptedRequests: Array<{ recipientKid: string; enc: string; request: Record<string, unknown> }> = []
  // The response encryption keys the wallet creates, decrypts with and deletes
  const createdKeys: string[] = []
  const decryptionKeys: string[] = []
  const deletedKeys: string[] = []

  // The issuer defers the credential, so there is no credential to verify. It encrypts the response when asked to.
  const deferredResponse = { transaction_id: transactionId, interval: 5 }
  const fetch = async (url: string, init: RequestInit) => {
    const contentType = new Headers(init.headers).get('Content-Type')
    requests.push({ url: url.toString(), contentType, body: init.body as string })
    if (contentType !== 'application/jwt') return Response.json(deferredResponse)

    const { credential_response_encryption } = encryptedRequests[encryptedRequests.length - 1].request as {
      credential_response_encryption?: { jwk: { kid: string }; enc: string }
    }
    if (!credential_response_encryption) return Response.json(deferredResponse)
    const { jwk, enc } = credential_response_encryption
    return new Response(`${base64Url({ alg: 'ECDH-ES', enc, kid: jwk.kid })}..iv.ciphertext.tag`, {
      headers: { 'Content-Type': 'application/jwt' },
    })
  }

  const kms = {
    supportedJwaSignatureAlgorithms: () => ['ES256'],
    supportedBackendsForOperation: () => ['test'],
    randomBytes: ({ length }: { length: number }) => randomBytes(length),
    createKey: async () => {
      const keyId = `response-encryption-key-${createdKeys.length + 1}`
      createdKeys.push(keyId)
      return { keyId, publicJwk: { ...newP256Jwk(), kid: keyId }, backend: 'test' }
    },
    deleteKey: async ({ keyId }: { keyId: string }) => {
      deletedKeys.push(keyId)
      return true
    },
  }
  const jwsService = {
    createJwsCompact: async () => `${base64Url({ alg: 'ES256' })}.${base64Url({})}.signature`,
  }
  const jweService = {
    encryptJweCompact: async (
      _agentContext: AgentContext,
      options: { keyAgreement: { recipient: { publicJwk: Kms.PublicJwk } }; enc: string; data: Uint8Array }
    ) => {
      encryptedRequests.push({
        recipientKid: options.keyAgreement.recipient.publicJwk.keyId,
        enc: options.enc,
        request: JSON.parse(Buffer.from(options.data).toString()),
      })
      return `${base64Url({ alg: 'ECDH-ES', enc: options.enc })}..iv.ciphertext.tag`
    },
    decryptJwe: async (_agentContext: AgentContext, { recipientKey }: { recipientKey: Kms.PublicJwk }) => {
      decryptionKeys.push(recipientKey.keyId)
      return { data: Buffer.from(JSON.stringify(deferredResponse)), protectedHeader: {} }
    },
  }

  const services = new Map<unknown, unknown>([
    [Kms.KeyManagementApi, kms],
    [JwsService, jwsService],
    [JweService, jweService],
  ])
  const resolve = (token: unknown) => services.get(token) ?? {}
  const logger = new ConsoleLogger(LogLevel.Off)
  const agentContext = {
    resolve,
    dependencyManager: { resolve },
    config: { logger, agentDependencies: { fetch } },
  } as unknown as AgentContext
  const holder = new OpenId4VcHolderApi(
    agentContext,
    new OpenId4VciHolderService(logger, undefined as never, undefined as never, {} as never),
    undefined as never,
    undefined as never,
    undefined as never
  )

  // The options of `receiveCredentialFromOpenId4VciOffer` that matter here
  const requestCredentials = () =>
    holder.requestCredentials({
      resolvedCredentialOffer,
      accessToken: 'access-token',
      cNonce: 'c-nonce',
      credentialConfigurationIds: ['pid'],
      allowedProofOfPossessionSignatureAlgorithms: [Kms.KnownJwaSignatureAlgorithms.ES256],
      credentialBindingResolver: () => {
        const key = Kms.PublicJwk.fromUnknown(newP256Jwk())
        key.keyId = 'credential-key'
        return { method: 'jwk', keys: [key] }
      },
      credentialResponseEncryption,
    })

  return { holder, metadata, requestCredentials, requests, encryptedRequests, createdKeys, decryptionKeys, deletedKeys }
}

type Setup = ReturnType<typeof setup>

function assertEncryptedRequest(
  { requests, encryptedRequests, createdKeys, decryptionKeys, deletedKeys }: Setup,
  { url, requestNumber }: { url: string; requestNumber: number }
) {
  const index = requestNumber - 1
  assert.equal(requests.length, requestNumber)
  assert.equal(requests[index].url, url)
  assert.equal(requests[index].contentType, 'application/jwt')

  // The request is encrypted to the issuer's key, and asks for a response encrypted to a new key
  const { recipientKid, request } = encryptedRequests[index]
  assert.equal(recipientKid, requestEncryptionKid)
  const { jwk, enc } = request.credential_response_encryption as { jwk: Record<string, string>; enc: string }
  assert.deepEqual(
    { kty: jwk.kty, crv: jwk.crv, alg: jwk.alg, use: jwk.use, enc },
    { kty: 'EC', crv: 'P-256', alg: 'ECDH-ES', use: 'enc', enc: 'A128GCM' }
  )

  // The response is decrypted with that key, which is deleted once the response is handled
  assert.equal(createdKeys.length, requestNumber)
  assert.equal(decryptionKeys[index], createdKeys[index])
  assert.equal(deletedKeys[index], createdKeys[index])
}

test('the credential request and response are encrypted for an issuer that requires encryption', async () => {
  const issuer = setup(encryptionMetadata(true))
  const { deferredCredentials } = await issuer.requestCredentials()

  assertEncryptedRequest(issuer, { url: `${credentialIssuer}/credential`, requestNumber: 1 })
  assert.equal(deferredCredentials[0].transactionId, transactionId)
})

test('the credential request and response are encrypted for an issuer that supports encryption', async () => {
  const issuer = setup(encryptionMetadata(false))
  const { deferredCredentials } = await issuer.requestCredentials()

  assertEncryptedRequest(issuer, { url: `${credentialIssuer}/credential`, requestNumber: 1 })
  assert.equal(deferredCredentials[0].transactionId, transactionId)
})

test('the credential request and response are not encrypted for an issuer that does not support encryption', async () => {
  const { requestCredentials, requests, encryptedRequests, createdKeys } = setup({})
  const { deferredCredentials } = await requestCredentials()

  assert.equal(requests.length, 1)
  assert.equal(requests[0].contentType, 'application/json')
  assert.equal(JSON.parse(requests[0].body).credential_response_encryption, undefined)
  assert.deepEqual(encryptedRequests, [])
  assert.deepEqual(createdKeys, [])
  assert.equal(deferredCredentials[0].transactionId, transactionId)
})

test('a deferred credential request is encrypted for an issuer that supports encryption', async () => {
  const issuer = setup(encryptionMetadata(false))
  const { deferredCredentials } = await issuer.requestCredentials()

  // The SDK stores the deferred credential as JSON, and spreads it back into the deferred credential request
  const storedDeferredCredential = JSON.parse(JSON.stringify(deferredCredentials[0]))
  assert.equal(storedDeferredCredential.credentialResponseEncryption, credentialResponseEncryption)
  await issuer.holder.requestDeferredCredentials({
    ...storedDeferredCredential,
    accessToken: 'access-token',
    issuerMetadata: issuer.metadata,
    verifyCredentialStatus: false,
  })

  assertEncryptedRequest(issuer, { url: `${credentialIssuer}/deferred-credential`, requestNumber: 2 })
})
