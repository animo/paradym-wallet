import { type SlideStep, SlideWizard } from '@package/app'
import type { FormattedSubmission } from '@paradym/wallet-sdk'
import { LoadingRequestSlide } from '../receive/slides/LoadingRequestSlide'
import { PinSlide } from './slides/PinSlide'
import { PresentationSuccessSlide } from './slides/PresentationSuccessSlide'
import { ShareCredentialsSlide } from './slides/ShareCredentialsSlide'

interface OfflineSharingScreenProps {
  submission?: FormattedSubmission
  usePin: boolean
  isAccepting: boolean
  onAccept: () => Promise<void>
  onDecline: () => void
  onComplete: () => void
  onSelectCredential: (inputDescriptorId: string, credentialRecordId: string) => void
}

export function OfflineSharingScreen({
  submission,
  usePin,
  isAccepting,
  onAccept,
  onDecline,
  onComplete,
  onSelectCredential,
}: OfflineSharingScreenProps) {
  return (
    <SlideWizard
      steps={
        [
          {
            step: 'loading-request',
            progress: 30,
            screen: <LoadingRequestSlide key="loading-request" isLoading={!submission} isError={false} />,
          },
          {
            step: 'share-credentials',
            progress: 60,
            backIsCancel: true,
            screen: (
              <ShareCredentialsSlide
                key="share-credentials"
                onAccept={usePin ? undefined : onAccept}
                submission={submission as FormattedSubmission}
                onDecline={onDecline}
                isAccepting={isAccepting}
                isOffline
                onSelectCredential={onSelectCredential}
              />
            ),
          },
          usePin && {
            step: 'pin-enter',
            scrollsOwnContent: true,
            progress: 80,
            screen: <PinSlide key="pin-enter" isLoading={isAccepting} onPinSubmit={onAccept} />,
          },
          {
            step: 'success',
            progress: 100,
            backIsCancel: true,
            scrollsOwnContent: true,
            // The second pane lists the shared cards
            ownsWideLayout: !!submission,
            screen: <PresentationSuccessSlide onComplete={onComplete} submission={submission} />,
          },
        ].filter(Boolean) as SlideStep[]
      }
      onCancel={onDecline}
    />
  )
}
