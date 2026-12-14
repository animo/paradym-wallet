---
'@paradym/wallet-sdk': patch
---

OpenID4VCI credential requests and responses are now encrypted when the issuer supports it, not only when it requires it. Issuers that don't support encryption still get an unencrypted request. Deferred credential requests use the same mode.
