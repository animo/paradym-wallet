import { type AgentContext, deepEquality, JwsService, TypedArrayEncoder } from '@credo-ts/core'
import type {
  OpenId4VciCredentialConfigurationSupportedWithFormats,
  OpenId4VciResolvedCredentialOffer,
  OpenId4VpResolvedAuthorizationRequest,
} from '@credo-ts/openid4vc'
import {
  type AccessCertificateContact,
  getAccessCertificateSubjectIdentifier,
  parseAccessCertificate,
} from '@owf/eudi-access-certificate'
import {
  checkOverAsking,
  decodeRegistrationCertificateJwt,
  hasAttestationProviderEntitlement,
  type OverAskingResult,
  type ProvidedAttestation,
  type RegistrationCertificatePayload,
} from '@owf/eudi-registration-certificate'
import { getLocale } from '../config/locale'
import { findDisplayByLocale } from '../format/attributes'
import { getTrustedList, type TrustedListConfiguration } from './trustedLists'

/**
 *
 * What a party registered (ETSI TS 119 475 clause 5.2.4), to show to the user.
 *
 */
export type PartyRegistration = {
  /** The intended use of a relying party, in the wallet's language, else English, else the first */
  purpose?: string
  /** An `https` URL */
  infoUri?: string
  /** An `https` URL */
  privacyPolicyUri?: string
  /** An `https` or `mailto` URL */
  supportUri?: string
}

// Only web pages, so a link can't open another app
const getHttpsUrl = (url: string | undefined) => (url?.startsWith('https://') ? url : undefined)

export const getPartyRegistration = (
  registrationCertificate: RegistrationCertificatePayload | undefined,
  accessCertificateContact: AccessCertificateContact
): PartyRegistration => {
  // ETSI TS 119 411-8 GEN-6.6.1-07: the access certificate has a support contact too
  const support =
    registrationCertificate?.support_uri ?? accessCertificateContact.uris[0] ?? accessCertificateContact.emails[0]

  return {
    purpose: findDisplayByLocale(
      registrationCertificate?.purpose?.map(({ lang, value }) => ({ locale: lang, value })),
      getLocale()
    )?.value,
    infoUri: getHttpsUrl(registrationCertificate?.info_uri),
    privacyPolicyUri: getHttpsUrl(registrationCertificate?.privacy_policy),
    supportUri:
      getHttpsUrl(support) ?? (support?.includes('@') && !support.includes(':') ? `mailto:${support}` : undefined),
  }
}

/**
 *
 * Check whether a request asks for credentials or claims beyond the registration certificate
 * (ETSI TS 119 475) it carries, and return that registration certificate once verified. Without a
 * registration certificate that is signed by a provider on the lists of registration certificate
 * providers, unexpired and bound to the access certificate the request is signed with, nothing is
 * registered. `overAsking` is `undefined` when no such lists are configured, or when one isn't loaded
 * and the registration certificate can't be verified.
 *
 */
export const checkRequestForOverAsking = async (
  agentContext: AgentContext,
  trustedLists: TrustedListConfiguration[],
  resolvedAuthorizationRequest: OpenId4VpResolvedAuthorizationRequest,
  accessCertificate: string
): Promise<{ overAsking?: OverAskingResult; registrationCertificate?: RegistrationCertificatePayload }> => {
  if (trustedLists.length === 0) return {}

  const { verifier_info, dcql_query } = resolvedAuthorizationRequest.authorizationRequestPayload
  // ETSI TS 119 472-2 OIDFVP-HAIP-COMMON-REQ-RO-15
  const data = verifier_info?.find(({ format }) => format === 'registration_cert')?.data
  if (typeof data !== 'string') return { overAsking: checkOverAsking(dcql_query, []) }

  const providers = await loadRegistrationCertificateProviders(agentContext, trustedLists)
  const registrationCertificate = await verifyRegistrationCertificate(
    agentContext,
    providers.trustedCertificates,
    accessCertificate,
    data
  )
  if (registrationCertificate) {
    return {
      overAsking: checkOverAsking(dcql_query, registrationCertificate.credentials ?? []),
      registrationCertificate,
    }
  }

  // The provider may be on a list the wallet couldn't load, so whether the party over-asks is unknown
  return { overAsking: providers.isEveryListLoaded ? checkOverAsking(dcql_query, []) : undefined }
}

/**
 *
 * Check whether an issuer offers credentials beyond the registration certificates (ETSI TS 119 475)
 * in the `issuer_info` of its signed metadata (ETSI TS 119 472-3), and return the first of them that is
 * verified. Each offered credential is checked against the registration certificates relevant to it by
 * `credential_ids`. A registration certificate that isn't signed by a provider on the lists of
 * registration certificate providers, is expired, isn't bound to the access certificate the metadata is
 * signed with, or isn't for an attestation provider, registers nothing. `issuerRegistration` is
 * `undefined` when no such lists are configured, when the metadata carries no registration certificate,
 * which is optional for an issuer, or when a list isn't loaded and a relevant registration certificate
 * can't be verified.
 *
 */
export const checkOfferForRegistration = async (
  agentContext: AgentContext,
  trustedLists: TrustedListConfiguration[],
  resolvedCredentialOffer: OpenId4VciResolvedCredentialOffer,
  accessCertificate: string
): Promise<{ issuerRegistration?: OverAskingResult; registrationCertificate?: RegistrationCertificatePayload }> => {
  if (trustedLists.length === 0) return {}

  // ETSI TS 119 472-3 ISS-MDATA-REG_CERT-4.2.3-02 and 4.2.3-05, from the signed metadata only
  const registrationCertificates =
    resolvedCredentialOffer.metadata.signedCredentialIssuer?.jwt.payload.issuer_info?.filter(
      ({ format }) => format === 'registration_cert'
    ) ?? []
  if (registrationCertificates.length === 0) return {}

  const offeredCredentials = Object.entries(resolvedCredentialOffer.offeredCredentialConfigurations)
  // As in `verifier_info` of OpenID4VP, an entry without `credential_ids` is relevant to every credential
  const isRelevant = ({ credential_ids }: (typeof registrationCertificates)[number], id: string) =>
    !credential_ids || credential_ids.includes(id)

  // Only the registration certificates relevant to the offer are verified, each once
  const providers = await loadRegistrationCertificateProviders(agentContext, trustedLists)
  const payloads = await Promise.all(
    registrationCertificates.map((registrationCertificate) =>
      typeof registrationCertificate.data === 'string' &&
      offeredCredentials.some(([id]) => isRelevant(registrationCertificate, id))
        ? verifyRegistrationCertificate(
            agentContext,
            providers.trustedCertificates,
            accessCertificate,
            registrationCertificate.data
          )
        : undefined
    )
  )

  // Each offered credential has to be registered by a registration certificate relevant to it
  const results = offeredCredentials.map(([id, configuration], index) => {
    const relevantPayloads = registrationCertificates.flatMap((registrationCertificate, i) =>
      isRelevant(registrationCertificate, id) ? [payloads[i]] : []
    )
    const result = checkProvidedAttestations(
      id,
      index,
      configuration,
      relevantPayloads.flatMap((payload) =>
        payload && hasAttestationProviderEntitlement(payload.entitlements) ? (payload.provides_attestations ?? []) : []
      )
    )

    // A registration certificate that couldn't be verified may be from a provider on a list the wallet couldn't load
    if (!result.valid && !providers.isEveryListLoaded && relevantPayloads.some((payload) => !payload)) return undefined
    return result
  })

  // Each registration certificate is of the same issuer, as it is bound to the same access certificate
  const registrationCertificate = payloads.find((payload) => payload !== undefined)
  if (results.includes(undefined) && results.every((result) => result?.valid !== false)) {
    return { registrationCertificate }
  }
  return {
    issuerRegistration: {
      valid: results.every((result) => result?.valid),
      issues: results.flatMap((result) => result?.issues ?? []),
    },
    registrationCertificate,
  }
}

/**
 *
 * Whether `provides_attestations` registers an offered credential: one of the same format whose `meta` the
 * offered credential stays within, as `checkOverAsking` matches a requested credential. Not `checkOverAsking`
 * itself, as it validates a DCQL query, whose ids can't have the dots of many credential configuration ids.
 *
 */
export const checkProvidedAttestations = (
  id: string,
  index: number,
  configuration: OpenId4VciCredentialConfigurationSupportedWithFormats,
  providedAttestations: ProvidedAttestation[]
): OverAskingResult => {
  const meta = getCredentialMeta(configuration)
  const sameFormat = providedAttestations.filter(({ format }) => format === configuration.format)
  if (sameFormat.some((attestation) => isMetaCovered(meta, attestation.meta))) return { valid: true, issues: [] }

  return {
    valid: false,
    issues: [
      {
        severity: 'error',
        code: 'credential_not_registered',
        path: ['credentials', index, sameFormat.length === 0 ? 'format' : 'meta'],
        message:
          sameFormat.length === 0
            ? `Credential ${id} is a ${configuration.format} credential, and none of this format is registered`
            : `Credential ${id} is a ${configuration.format} credential with meta ${JSON.stringify(meta)}, which no registered ${configuration.format} credential covers`,
      },
    ],
  }
}

// Every registered property is in the offered `meta` and covered by it, and an offered array, such as
// `vct_values`, only holds registered elements
const isMetaCovered = (offered: unknown, registered: unknown): boolean => {
  if (Array.isArray(registered)) {
    return (
      Array.isArray(offered) && offered.every((element) => registered.some((other) => deepEquality(element, other)))
    )
  }
  if (isRecord(registered)) {
    return (
      isRecord(offered) &&
      Object.entries(registered).every(([key, value]) => key in offered && isMetaCovered(offered[key], value))
    )
  }
  return deepEquality(offered, registered)
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

// The DCQL `meta` of an offered credential
const getCredentialMeta = (configuration: OpenId4VciCredentialConfigurationSupportedWithFormats) => {
  if ('vct' in configuration && typeof configuration.vct === 'string') return { vct_values: [configuration.vct] }
  if ('doctype' in configuration) return { doctype_value: configuration.doctype }
  if (
    configuration.format === 'jwt_vc_json' ||
    configuration.format === 'jwt_vc_json-ld' ||
    configuration.format === 'ldp_vc'
  ) {
    return { type_values: [configuration.credential_definition.type] }
  }
  return {}
}

const loadRegistrationCertificateProviders = async (
  agentContext: AgentContext,
  trustedLists: TrustedListConfiguration[]
) => {
  const loadedLists = await Promise.all(
    trustedLists.map((config) => getTrustedList(agentContext, config, 'registrationCertificate'))
  )

  return {
    trustedCertificates: loadedLists.flatMap(
      (trustedList) => trustedList?.providers.flatMap(({ certificates }) => certificates) ?? []
    ),
    isEveryListLoaded: loadedLists.every(Boolean),
  }
}

/**
 *
 * The payload of a registration certificate that is signed by a provider on the lists, bound to the
 * access certificate and unexpired, or `undefined` when it isn't.
 *
 */
const verifyRegistrationCertificate = async (
  agentContext: AgentContext,
  trustedCertificates: string[],
  accessCertificate: string,
  data: string
): Promise<RegistrationCertificatePayload | undefined> => {
  try {
    if (trustedCertificates.length === 0) throw new Error('No registration certificate providers are loaded')

    // ETSI TS 119 472-2 asks for the base64url encoding of the compact JWS, which is base64url already
    const jws = data.includes('.') ? data : TypedArrayEncoder.toUtf8String(TypedArrayEncoder.fromBase64Url(data))

    // Validates the chain up to a listed provider, revocation included
    const { isValid } = await agentContext.dependencyManager.resolve(JwsService).verifyJws(agentContext, {
      jws,
      allowedJwsSignerMethods: ['x5c'],
      trustedCertificates,
    })
    if (!isValid) throw new Error('The signature of the registration certificate is invalid')

    const accessCertificateSub = getAccessCertificateSubjectIdentifier(parseAccessCertificate(accessCertificate))
    if (!accessCertificateSub) throw new Error('The access certificate has no semantic identifier')

    // Checks it follows ETSI TS 119 475 and is bound to the access certificate
    const { payload } = decodeRegistrationCertificateJwt(jws, accessCertificateSub)
    if (payload.exp !== undefined && payload.exp * 1000 <= Date.now()) {
      throw new Error('The registration certificate has expired')
    }

    // shortcut: the status list of the registration certificate is not checked, so a revoked one still counts
    return payload
  } catch (error) {
    agentContext.config.logger.warn('Could not verify the registration certificate', { error })
    return undefined
  }
}
