import type { OpenId4VciCredentialRequestOptions } from '@credo-ts/openid4vc'

/**
 * Asks for an encrypted credential response, which also encrypts the credential request, whenever the issuer
 * supports it. Issuers that require encryption get it either way, and issuers that don't support it get an
 * unencrypted request. Credo creates the response encryption key in the KMS for each request and deletes it
 * afterwards. Credo keeps this mode on deferred credentials, so their requests are encrypted too.
 */
export const credentialResponseEncryption =
  'preferred' satisfies OpenId4VciCredentialRequestOptions['credentialResponseEncryption']
