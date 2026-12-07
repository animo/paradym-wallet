import { ERROR_CODE } from 'react-native-keychain'

export const cancelMessages = [
  // From @animo-id/expo-secure-environment
  'authentication canceled',

  // From react-native-keychain
  // https://github.com/oblador/react-native-keychain/issues/609
  // iOS
  'user canceled the operation',
]

// Error codes react-native-keychain rejects with. On Android these map the BiometricPrompt errors
// https://developer.android.com/reference/androidx/biometric/BiometricPrompt#constants_1
export const cancelCodes: string[] = [
  ERROR_CODE.AUTH_CANCELED,
  ERROR_CODE.BIOMETRIC_TIMEOUT,
  ERROR_CODE.BIOMETRIC_VENDOR_ERROR,
]

export const notEnabledMessages = [
  // From @animo-id/expo-secure-environment
  'biometry is not available for this app',

  // From react-native-keychain
  // iOS
  'the user name or passphrase you entered is not correct.',

  // Android
  // Happens when no fingerprints are configured
  'at least one biometric must be enrolled to create keys requiring user authentication for every use',
]

export const notEnabledCodes: string[] = [
  ERROR_CODE.BIOMETRIC_NOT_ENROLLED,
  ERROR_CODE.BIOMETRIC_UNAVAILABLE,
  ERROR_CODE.BIOMETRIC_TEMPORARILY_UNAVAILABLE,
  ERROR_CODE.BIOMETRIC_LOCKOUT,
  ERROR_CODE.BIOMETRIC_LOCKOUT_PERMANENT,
  ERROR_CODE.PASSCODE_NOT_SET,
]
