---
'@paradym/wallet-sdk': patch
---

Update `react-native-keychain` to 11.0.0, which requires React Native 0.82+ with the New Architecture.

- A canceled or unavailable biometric authentication on Android is recognized from the library's new `E_*` error codes, since its error messages no longer include the `BiometricPrompt` error code. It's still reported as `ParadymWalletBiometricAuthenticationCancelledError` or `ParadymWalletBiometricAuthenticationNotEnabledError`.
