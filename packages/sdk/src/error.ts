import type { AgentType } from './agent'
import { cancelCodes, cancelMessages, notEnabledCodes, notEnabledMessages } from './error/biometrics'

export class ParadymWalletSdkError extends Error {
  constructor(message: string = new.target.name) {
    super(message)
  }
}

export class ParadymWalletMustBeAgentTypeError extends ParadymWalletSdkError {
  public constructor(public agentType: AgentType) {
    super(`Expected paradym wallet to be of type ${agentType}`)
  }
}
export class ParadymWalletMustBeInitializedError extends ParadymWalletSdkError {}

export class ParadymWalletUnsupportedCredentialRecordTypeError extends ParadymWalletSdkError {}

export class ParadymWalletNoMediatorDidProvidedError extends ParadymWalletSdkError {}

export class ParadymWalletInvitationError extends ParadymWalletSdkError {}
export class ParadymWalletInvitationReceiveError extends ParadymWalletInvitationError {}
export class ParadymWalletInvitationMultipleRequestsError extends ParadymWalletInvitationError {}
export class ParadymWalletInvitationNotRecognizedError extends ParadymWalletInvitationError {}
export class ParadymWalletInvitationParseError extends ParadymWalletInvitationError {}
export class ParadymWalletInvitationRetrievalError extends ParadymWalletInvitationError {}
export class ParadymWalletInvitationDidcommHandlerMustBeDefinedError extends ParadymWalletInvitationError {}
export class ParadymWalletInvitationAlreadyUsedError extends ParadymWalletInvitationError {}
export class ParadymWalletInvitationDidcommUnsupportedProtocolError extends ParadymWalletInvitationError {}
export class ParadymWalletInvitationOpenIdCredentialHandlerMustBeDefinedError extends ParadymWalletInvitationError {}
export class ParadymWalletInvitationOpenIdAuthorizationRequestHandlerMustBeDefinedError extends ParadymWalletInvitationError {}

export class ParadymWalletDidCommMissingResolvedParameter extends ParadymWalletInvitationError {}

export class ParadymWalletNoRequestToResolveError extends ParadymWalletInvitationError {}

export class ParadymWalletInvalidTrustMechnismError extends ParadymWalletSdkError {}

export class ParadymWalletAuthenticationInvalidPinError extends ParadymWalletSdkError {}

/**
 * The wallet store has not been created, so the wallet has never been unlocked on this device.
 *
 * Only the credential request UI runs into this: it opens the store the app created, and must not
 * create one itself.
 */
export class ParadymWalletNoStoreError extends ParadymWalletSdkError {}

export class ParadymWalletInvalidTransactionCodeError extends ParadymWalletSdkError {}

export class ParadymWalletBiometricAuthenticationError extends ParadymWalletSdkError {
  /**
   * Looks through the `cause` chain as well: the key management service wraps whatever the secure
   * environment threw, so the biometric error is usually one or more levels down.
   */
  public static tryParseFromError(error: unknown): ParadymWalletBiometricAuthenticationError | null {
    for (let current = error; current instanceof Error; current = current.cause) {
      if (ParadymWalletBiometricAuthenticationCancelledError.isBiometricAuthenticationCancelledError(current)) {
        return new ParadymWalletBiometricAuthenticationCancelledError()
      }

      if (ParadymWalletBiometricAuthenticationNotEnabledError.isBiometricAuthenticationNotEnabledError(current)) {
        return new ParadymWalletBiometricAuthenticationNotEnabledError()
      }
    }

    return null
  }
}

export class ParadymWalletBiometricAuthenticationCancelledError extends ParadymWalletBiometricAuthenticationError {
  public static isBiometricAuthenticationCancelledError(error: unknown) {
    return (
      error instanceof Error &&
      // `UserAuthenticationCanceledError` from @animo-id/expo-secure-environment, matched by name so the SDK doesn't import it
      (error.name === 'UserAuthenticationCanceledError' ||
        ('code' in error && cancelCodes.includes(error.code as string)) ||
        cancelMessages.some((m) => error.message.toLowerCase().includes(m)))
    )
  }
}

export class ParadymWalletBiometricAuthenticationNotEnabledError extends ParadymWalletBiometricAuthenticationError {
  public static isBiometricAuthenticationNotEnabledError(error: unknown) {
    return (
      error instanceof Error &&
      (error.name === 'UserAuthenticationUnavailableError' ||
        ('code' in error && notEnabledCodes.includes(error.code as string)) ||
        notEnabledMessages.some((m) => error.message.toLowerCase().includes(m)))
    )
  }
}
