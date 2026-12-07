---
'@paradym/wallet-sdk': patch
---

Declare `expo-asset` as a dependency. The SDK imports it, but it was not listed, so the build inlined copies of `expo-asset`, `expo-constants` and `expo-modules-core` into `dist`. They now come from the app's own Expo install.
