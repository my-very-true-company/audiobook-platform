import { StateMachine } from '../shared/state-machine';
import { invariant } from '../shared/errors';
import { NarratorProfileStatus } from './roles';

/**
 * "One account, two identities": a listener activates narrator mode on the same
 * account. Activation requires three steps; the platform then verifies.
 */
export const narratorProfileMachine = new StateMachine<NarratorProfileStatus>('narrator_profile', {
  [NarratorProfileStatus.INACTIVE]: [NarratorProfileStatus.PENDING_VERIFICATION],
  [NarratorProfileStatus.PENDING_VERIFICATION]: [
    NarratorProfileStatus.ACTIVE,
    NarratorProfileStatus.INACTIVE, // verification declined → back to listener, may retry
  ],
  [NarratorProfileStatus.ACTIVE]: [NarratorProfileStatus.SUSPENDED],
  [NarratorProfileStatus.SUSPENDED]: [NarratorProfileStatus.ACTIVE],
});

export interface NarratorOnboarding {
  voiceSampleAssetId: string | null; // ~2 minute sample
  experience: string | null; // background & expertise
  identityVerified: boolean; // KYC, required for contracts & settlement
}

export const onboardingSteps = (o: NarratorOnboarding) => ({
  voiceSample: Boolean(o.voiceSampleAssetId),
  experience: Boolean(o.experience && o.experience.trim().length >= 20),
  identity: o.identityVerified,
});

export function assertReadyForVerification(o: NarratorOnboarding): void {
  const steps = onboardingSteps(o);
  invariant(steps.voiceSample, 'narrator.sample_missing', 'a voice sample is required');
  invariant(steps.experience, 'narrator.experience_missing', 'experience description is required');
}

export function assertCanActivate(o: NarratorOnboarding): void {
  assertReadyForVerification(o);
  invariant(
    o.identityVerified,
    'narrator.identity_unverified',
    'identity must be verified before narrator mode is activated',
  );
}
