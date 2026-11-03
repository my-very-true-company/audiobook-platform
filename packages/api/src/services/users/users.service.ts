import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import {
  AudioAssetKind,
  AudioAssetStatus,
  DomainError,
  NarratorProfileStatus,
  ProposalKind,
  UserRole,
  UserStatus,
  assertCanActivate,
  assertReadyForVerification,
  invariant,
  narratorProfileMachine,
  onboardingSteps,
} from '@nava/domain';
import { UnitOfWork } from 'src/core/events/unit-of-work';
import { must } from 'src/shared/utils/text';
import { initialsOf, maskPhone, mediaImageUrl } from 'src/shared/utils/presenters';
import { pageArgs } from 'src/shared/utils/pagination';
import { AuthUser } from 'src/shared/types/auth-user';
import { AuthService } from '../auth/auth.service';
import { User } from './entities/user.entity';
import { NarratorProfile } from './entities/narrator-profile.entity';
import { UserPreferences } from './entities/user-preferences.entity';
import { AudioAsset } from '../media/entities/media.entities';
import { CreativeProposal } from '../proposals/entities/proposal.entities';
import { DirectionVote } from '../directions/entities/direction.entities';
import { ListeningProgress } from '../engagement/entities/engagement.entities';
import {
  AdminUsersQueryDto,
  UpdateAccountDto,
  UpdateNarratorProfileDto,
  UpdatePreferencesDto,
} from './dto/users.dto';

@Injectable()
export class UsersService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly auth: AuthService,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(NarratorProfile) private readonly profiles: Repository<NarratorProfile>,
    @InjectRepository(UserPreferences) private readonly prefs: Repository<UserPreferences>,
    @InjectRepository(AudioAsset) private readonly assets: Repository<AudioAsset>,
    @InjectRepository(CreativeProposal) private readonly proposals: Repository<CreativeProposal>,
    @InjectRepository(DirectionVote) private readonly votes: Repository<DirectionVote>,
    @InjectRepository(ListeningProgress) private readonly progress: Repository<ListeningProgress>,
  ) {}

  private async preferencesOf(userId: string) {
    return (
      (await this.prefs.findOne({ where: { userId } })) ??
      (await this.prefs.save(this.prefs.create({ userId })))
    );
  }

  private async profileOf(userId: string) {
    return (
      (await this.profiles.findOne({ where: { userId } })) ??
      (await this.profiles.save(this.profiles.create({ userId, tags: [], samples: [] })))
    );
  }

  /** "حساب کاربری": identity, both roles, listener stats, preferences */
  async account(userId: string) {
    const user = await must(this.users.findOne({ where: { id: userId } }), 'user');
    const [preferences, profile, proposalCount, includedProposals, voteRows, editionsListened] =
      await Promise.all([
        this.preferencesOf(userId),
        this.profileOf(userId),
        this.proposals.count({ where: { authorId: userId, kind: ProposalKind.COMMUNITY } }),
        this.proposals.count({ where: { authorId: userId, includedInBrief: true } }),
        this.votes.count({ where: { userId } }),
        this.progress
          .createQueryBuilder('p')
          .select('COUNT(DISTINCT p.editionId)', 'n')
          .where('p.userId = :userId', { userId })
          .getRawOne<{ n: string }>(),
      ]);
    return {
      id: user.id,
      displayName: user.displayName,
      initials: initialsOf(user.displayName),
      avatarUrl: mediaImageUrl(user.avatarAssetId),
      avatarAssetId: user.avatarAssetId,
      phone: user.phone,
      phoneMasked: maskPhone(user.phone),
      memberSince: user.createdAt,
      roles: user.roles,
      listener: {
        active: true,
        stats: {
          creativeProposals: proposalCount,
          directionVotes: voteRows,
          editionsListened: Number(editionsListened?.n ?? 0),
          proposalsIncludedInBriefs: includedProposals,
        },
      },
      narrator: this.onboardingView(user, profile),
      preferences,
    };
  }

  private onboardingView(user: User, profile: NarratorProfile) {
    const steps = onboardingSteps(profile);
    return {
      status: user.narratorStatus,
      steps,
      profile: {
        bio: profile.bio,
        headline: profile.headline,
        city: profile.city,
        tags: profile.tags ?? [],
        experience: profile.experience,
        voiceSampleAssetId: profile.voiceSampleAssetId,
        identityVerified: profile.identityVerified,
        identityVerifiedAt: profile.identityVerifiedAt,
        platformVerified: profile.platformVerified,
        reviewNote: profile.reviewNote,
        samples: profile.samples ?? [],
        submittedAt: profile.submittedAt,
        activatedAt: profile.activatedAt,
      },
    };
  }

  async updateAccount(userId: string, dto: UpdateAccountDto) {
    if (dto.displayName) await this.users.update(userId, { displayName: dto.displayName.trim() });
    return this.account(userId);
  }

  async updatePreferences(userId: string, dto: UpdatePreferencesDto) {
    const p = await this.preferencesOf(userId);
    Object.assign(p, dto);
    return this.prefs.save(p);
  }

  async updateNarratorProfile(actor: AuthUser, dto: UpdateNarratorProfileDto) {
    const profile = await this.profileOf(actor.id);
    if (dto.voiceSampleAssetId) {
      const asset = await must(this.assets.findOne({ where: { id: dto.voiceSampleAssetId } }), 'asset');
      invariant(
        asset.ownerId === actor.id && asset.kind === AudioAssetKind.VOICE_SAMPLE,
        'narrator.sample_invalid',
        'the voice sample must be your own uploaded sample',
      );
      invariant(
        asset.status === AudioAssetStatus.READY,
        'narrator.sample_processing',
        'your voice sample is still processing',
      );
    }
    Object.assign(profile, dto);
    await this.profiles.save(profile);
    const user = await must(this.users.findOne({ where: { id: actor.id } }), 'user');
    return this.onboardingView(user, profile);
  }

  /** The user asks for narrator mode; the platform verifies identity and activates. */
  async submitNarratorVerification(actor: AuthUser) {
    return this.uow.run(async (tx) => {
      const user = await must(tx.repo(User).findOne({ where: { id: actor.id } }), 'user');
      const profile = await must(tx.repo(NarratorProfile).findOne({ where: { userId: actor.id } }), 'narrator profile');
      assertReadyForVerification(profile);
      user.narratorStatus = narratorProfileMachine.assert(
        user.narratorStatus,
        NarratorProfileStatus.PENDING_VERIFICATION,
      );
      profile.submittedAt = new Date();
      await tx.repo(User).save(user);
      await tx.repo(NarratorProfile).save(profile);
      return this.onboardingView(user, profile);
    });
  }

  // ---------------- admin ----------------

  async adminList(q: AdminUsersQueryDto) {
    const { skip, take, page, limit } = pageArgs(q);
    const qb = this.users.createQueryBuilder('u').orderBy('u.createdAt', 'DESC').skip(skip).take(take);
    if (q.search) {
      qb.andWhere('(u.displayName LIKE :s OR u.phone LIKE :s)', { s: `%${q.search}%` });
    }
    if (q.narratorStatus) qb.andWhere('u.narratorStatus = :ns', { ns: q.narratorStatus });
    const [rows, total] = await qb.getManyAndCount();
    const filtered = q.role ? rows.filter((u) => u.roles.includes(q.role!)) : rows;
    return { items: filtered, total, page, limit };
  }

  async adminDetail(userId: string) {
    const user = await must(this.users.findOne({ where: { id: userId } }), 'user');
    const [profile, preferences, proposalCount, includedProposals, voteRows, editionsListened] =
      await Promise.all([
        this.profileOf(userId),
        this.preferencesOf(userId),
        this.proposals.count({ where: { authorId: userId, kind: ProposalKind.COMMUNITY } }),
        this.proposals.count({ where: { authorId: userId, includedInBrief: true } }),
        this.votes.count({ where: { userId } }),
        this.progress
          .createQueryBuilder('p')
          .select('COUNT(DISTINCT p.editionId)', 'n')
          .where('p.userId = :userId', { userId })
          .getRawOne<{ n: string }>(),
      ]);
    return {
      id: user.id,
      phone: user.phone,
      displayName: user.displayName,
      avatarUrl: mediaImageUrl(user.avatarAssetId),
      roles: user.roles,
      status: user.status,
      narratorStatus: user.narratorStatus,
      moderationStatus: user.moderationStatus,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      lastLoginAt: user.lastLoginAt,
      listener: {
        active: true,
        stats: {
          creativeProposals: proposalCount,
          directionVotes: voteRows,
          editionsListened: Number(editionsListened?.n ?? 0),
          proposalsIncludedInBriefs: includedProposals,
        },
      },
      preferences: {
        autoplayNext: preferences.autoplayNext,
        resumeAcrossDevices: preferences.resumeAcrossDevices,
        downloadOnWifiOnly: preferences.downloadOnWifiOnly,
        defaultSpeedPercent: preferences.defaultSpeedPercent,
      },
      narrator: this.onboardingView(user, profile),
    };
  }

  async setRoles(actor: AuthUser, userId: string, roles: UserRole[]) {
    invariant(!(actor.id === userId && !roles.includes(UserRole.ADMIN) && actor.roles.includes(UserRole.ADMIN)),
      'user.self_demotion', 'admins cannot remove their own admin role');
    const unique = [...new Set([UserRole.LISTENER, ...roles])];
    await this.users.update(userId, { roles: unique });
    return this.adminDetail(userId);
  }

  async setStatus(actor: AuthUser, userId: string, status: UserStatus) {
    if (actor.id === userId) throw new DomainError('FORBIDDEN', 'user.self_status', 'cannot change your own status');
    await this.users.update(userId, { status });
    if (status !== UserStatus.ACTIVE) await this.auth.revokeAllSessions(userId);
    return this.adminDetail(userId);
  }

  async setNarratorFlags(userId: string, flags: { identityVerified?: boolean; platformVerified?: boolean }) {
    const profile = await this.profileOf(userId);
    if (flags.identityVerified !== undefined) {
      profile.identityVerified = flags.identityVerified;
      profile.identityVerifiedAt = flags.identityVerified ? new Date() : null;
    }
    if (flags.platformVerified !== undefined) profile.platformVerified = flags.platformVerified;
    await this.profiles.save(profile);
    return this.adminDetail(userId);
  }

  async decideNarrator(actor: AuthUser, userId: string, approve: boolean, note?: string) {
    return this.uow.run(async (tx) => {
      const user = await must(tx.repo(User).findOne({ where: { id: userId } }), 'user');
      const profile = await must(tx.repo(NarratorProfile).findOne({ where: { userId } }), 'narrator profile');
      if (approve) {
        assertCanActivate(profile);
        user.narratorStatus = narratorProfileMachine.assert(user.narratorStatus, NarratorProfileStatus.ACTIVE);
        profile.activatedAt = new Date();
        tx.emit('NarratorProfileActivated', { userId }, actor.id);
      } else {
        user.narratorStatus = narratorProfileMachine.assert(
          user.narratorStatus,
          user.narratorStatus === NarratorProfileStatus.ACTIVE
            ? NarratorProfileStatus.SUSPENDED
            : NarratorProfileStatus.INACTIVE,
        );
      }
      profile.reviewNote = note ?? null;
      await tx.repo(User).save(user);
      await tx.repo(NarratorProfile).save(profile);
      return { status: user.narratorStatus };
    });
  }

  async pendingNarrators() {
    const users = await this.users.find({
      where: { narratorStatus: NarratorProfileStatus.PENDING_VERIFICATION },
      order: { updatedAt: 'ASC' },
    });
    const profiles = await this.profiles.find({ where: { userId: In(users.map((u) => u.id)) } });
    return users.map((u) => ({ user: u, profile: profiles.find((p) => p.userId === u.id) ?? null }));
  }

  /** staff list for assignment pickers (e.g. quality reviewer of an edition) */
  async staff(role?: UserRole) {
    const all = await this.users.find({ where: { status: UserStatus.ACTIVE } });
    return all
      .filter((u) => u.roles.some((r) => r !== UserRole.LISTENER) && (!role || u.roles.includes(role)))
      .map((u) => ({ id: u.id, displayName: u.displayName, roles: u.roles }));
  }

  /**
   * Admin-only: become any active user. Always available (including production).
   * Returns the same shape as a normal login so the web can swap cookies/session.
   */
  async impersonate(actor: AuthUser, userId: string, userAgent?: string) {
    if (actor.id === userId) {
      throw new DomainError('VALIDATION', 'user.self_impersonate', 'already signed in as this user');
    }
    const { user, tokens } = await this.auth.loginAs(userId, userAgent);
    return { tokens, profile: await this.auth.profile(user.id), asUserId: user.id, byAdminId: actor.id };
  }
}
