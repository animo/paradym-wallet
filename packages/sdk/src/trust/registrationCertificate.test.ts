import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { OpenId4VciCredentialConfigurationSupportedWithFormats } from '@credo-ts/openid4vc'
import { checkProvidedAttestations } from './registrationCertificate'

// Only the properties the check reads
const offered = (configuration: Record<string, unknown>) =>
  configuration as unknown as OpenId4VciCredentialConfigurationSupportedWithFormats

const pidMdoc = offered({
  format: 'mso_mdoc',
  doctype: 'eu.europa.ec.eudi.pid.1',
})

const pidSdJwt = offered({
  format: 'dc+sd-jwt',
  vct: 'urn:eudi:pid:1',
})

const providedAttestations = [
  { format: 'mso_mdoc', meta: { doctype_value: 'eu.europa.ec.eudi.pid.1' } },
  { format: 'dc+sd-jwt', meta: { vct_values: ['urn:eudi:pid:1', 'urn:eudi:pid:de:1'] } },
]

test('an offered credential with a dotted configuration id that is provided is registered', () => {
  assert.deepEqual(checkProvidedAttestations('eu.europa.ec.eudi.pid.1', 0, pidMdoc, providedAttestations), {
    valid: true,
    issues: [],
  })
  assert.deepEqual(checkProvidedAttestations('eu.europa.ec.eudi.pid_vc_sd_jwt', 1, pidSdJwt, providedAttestations), {
    valid: true,
    issues: [],
  })
})

test('an offered credential that is not provided is not registered', () => {
  const mdl = offered({
    format: 'mso_mdoc',
    doctype: 'org.iso.18013.5.1.mDL',
  })
  const result = checkProvidedAttestations('org.iso.18013.5.1.mDL', 2, mdl, providedAttestations)
  assert.equal(result.valid, false)
  assert.deepEqual(
    result.issues.map(({ code, path }) => ({ code, path })),
    [{ code: 'credential_not_registered', path: ['credentials', 2, 'meta'] }]
  )

  const ldp = offered({
    format: 'ldp_vc',
    credential_definition: { type: ['VerifiableCredential'] },
  })
  assert.deepEqual(
    checkProvidedAttestations('ldp', 0, ldp, providedAttestations).issues.map(({ path }) => path),
    [['credentials', 0, 'format']]
  )
})

test('a w3c credential is registered by its type values', () => {
  const diploma = offered({
    format: 'jwt_vc_json',
    credential_definition: { type: ['VerifiableCredential', 'DiplomaCredential'] },
  })
  const registered = [{ format: 'jwt_vc_json', meta: { type_values: [['VerifiableCredential', 'DiplomaCredential']] } }]
  assert.equal(checkProvidedAttestations('diploma', 0, diploma, registered).valid, true)
  assert.equal(
    checkProvidedAttestations('diploma', 0, diploma, [{ format: 'jwt_vc_json', meta: { type_values: [['Other']] } }])
      .valid,
    false
  )
})

test('an offered credential is not registered without provided attestations', () => {
  assert.equal(checkProvidedAttestations('eu.europa.ec.eudi.pid.1', 0, pidMdoc, []).valid, false)
})
