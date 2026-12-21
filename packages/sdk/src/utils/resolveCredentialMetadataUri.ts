import { Jwt, TypedArrayEncoder, X509Service } from '@credo-ts/core'
import { fetchCredentialMetadata } from '@owf/eudi-sca'
import type { ParadymWalletSdk } from '../ParadymWalletSdk'

export const jwtSignatureVerifier = (sdk: ParadymWalletSdk) => {
  return async (x5c: Array<string>, toBeVerified: string, signature: Uint8Array): Promise<void> => {
    // Use the first certificate in the chain (buffer number: 1)
    const leafCertificateEncoded = x5c[0]

    if (!leafCertificateEncoded) {
      throw new Error('No X.509 certificate provided in x5c header')
    }

    // Parse the certificate and get the public JWK
    const leafCertificate = X509Service.parseCertificate(sdk.agent.context, {
      encodedCertificate: leafCertificateEncoded,
    })
    const publicJwk = leafCertificate.publicJwk

    const verifyResult = await sdk.agent.kms.verify({
      signature,
      key: { publicJwk: publicJwk.toJson() },
      data: TypedArrayEncoder.fromUtf8String(toBeVerified),
      algorithm: publicJwk.signatureAlgorithm,
    })

    if (!verifyResult.verified) {
      throw new Error('JWT signature verification failed')
    }
  }
}

// shortcut: @owf/eudi-sca 0.6.0 doesn't limit the response size or reject expired metadata. Drop this fetcher once
// @owf/eudi-sca is updated, as 0.7.0 does both.
export const credentialMetadataFetcher =
  (sdk: ParadymWalletSdk): typeof fetch =>
  async (url, init) => {
    // The agent's fetch limits the response size, to 10 MiB by default
    const response = await sdk.agent.config.fetch(url, init)
    const { exp } = Jwt.fromSerializedJwt(await response.clone().text()).payload
    if (exp === undefined || exp * 1000 <= Date.now()) throw new Error('The credential metadata has expired')
    return response
  }

export const resolveCredentialMetadataUri = async (sdk: ParadymWalletSdk, credentialMetadataUri: string) => {
  const credentialMetadata = await fetchCredentialMetadata(
    jwtSignatureVerifier(sdk),
    credentialMetadataUri,
    credentialMetadataFetcher(sdk)
  )
  return credentialMetadata
}
