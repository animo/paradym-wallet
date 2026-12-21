---
'@paradym/wallet-sdk': patch
---

Update `@owf/x509` to 0.9.0, and `@owf/eudi-access-certificate` and `@owf/eudi-lote` to 0.8.0. `@owf/eudi-sca` and `@owf/eudi-registration-certificate` stay at 0.6.0, as newer versions bring a second `@owf/cose` that breaks mdoc issuance. Credential metadata fetched for SCA is rejected once it has expired or when its response is larger than the agent's fetch limit. The registration check of a credential offer matches each offered credential against `provides_attestations` itself instead of through `checkOverAsking`.
