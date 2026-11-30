---
'@paradym/wallet-sdk': patch
---

Update `@owf/x509` to 0.9.0, and `@owf/eudi-sca`, `@owf/eudi-access-certificate`, `@owf/eudi-lote` and `@owf/eudi-registration-certificate` to 0.8.0. Credential metadata fetched for SCA is rejected once it has expired or when its response is larger than 10 MiB. The registration check of a credential offer accepts credential configuration ids with dots, which the DCQL parsing of `checkOverAsking` rejects.
