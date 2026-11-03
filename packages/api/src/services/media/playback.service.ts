import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  AccessDenial,
  AudioAssetKind,
  AudioAssetStatus,
  DomainError,
  EditionNarratorStatus,
  EntitlementStatus,
  ModerationStatus,
  Permission,
  decideDownloadAccess,
  decideStreamAccess,
  hasPermission,
  isCompeting,
  isProductionMember,
} from '@nava/domain';
import { appConfig } from 'src/core/config/app-config';
import { must } from 'src/shared/utils/text';
import { AuthUser } from 'src/shared/types/auth-user';
import { AudioAsset } from './entities/media.entities';
import { Episode, EpisodeRevision } from '../production/entities/production.entities';
import { Edition, EditionNarrator } from '../editions/entities/edition.entities';
import { Entitlement } from '../commerce/entities/commerce.entities';
import { NarratorApplication } from '../casting/entities/casting.entities';
import { CreativeProposal } from '../proposals/entities/proposal.entities';
import { RightsService } from '../books/rights.service';

interface GrantPayload {
  a: string; // asset id
  u: string | null; // user id
  d: 0 | 1; // download
}

const DENIAL_MESSAGES: Record<AccessDenial, string> = {
  [AccessDenial.EDITION_UNAVAILABLE]: 'this edition is not available',
  [AccessDenial.EPISODE_UNAVAILABLE]: 'this episode is not available',
  [AccessDenial.NOT_ENTITLED]: 'purchase this edition to listen',
  [AccessDenial.LOGIN_REQUIRED]: 'log in to listen',
  [AccessDenial.DOWNLOADS_DISABLED]: 'downloads are not available for this edition',
};

/**
 * The only way to obtain audio bytes: an authorized, short-lived grant. The
 * business decision is made by the domain access policy.
 */
@Injectable()
export class PlaybackService {
  private readonly cfg = appConfig();

  constructor(
    private readonly jwt: JwtService,
    private readonly rights: RightsService,
    @InjectRepository(AudioAsset) private readonly assets: Repository<AudioAsset>,
    @InjectRepository(Episode) private readonly episodes: Repository<Episode>,
    @InjectRepository(EpisodeRevision) private readonly revisions: Repository<EpisodeRevision>,
    @InjectRepository(Edition) private readonly editions: Repository<Edition>,
    @InjectRepository(EditionNarrator) private readonly narrators: Repository<EditionNarrator>,
    @InjectRepository(Entitlement) private readonly entitlements: Repository<Entitlement>,
    @InjectRepository(NarratorApplication) private readonly applications: Repository<NarratorApplication>,
    @InjectRepository(CreativeProposal) private readonly proposals: Repository<CreativeProposal>,
  ) {}

  private async sign(assetId: string, userId: string | null, download = false) {
    const ttl = this.cfg.media.grantTtlSeconds;
    const token = await this.jwt.signAsync({ a: assetId, u: userId, d: download ? 1 : 0 } satisfies GrantPayload, {
      secret: this.cfg.media.signingSecret,
      expiresIn: ttl,
    });
    return {
      url: `${this.cfg.publicApiUrl}/media/stream/${token}`,
      expiresAt: new Date(Date.now() + ttl * 1000),
    };
  }

  async verify(token: string): Promise<GrantPayload> {
    try {
      return await this.jwt.verifyAsync<GrantPayload>(token, { secret: this.cfg.media.signingSecret });
    } catch {
      throw new DomainError('FORBIDDEN', 'media.grant_invalid', 'playback link expired');
    }
  }

  async storageKeyOf(assetId: string) {
    const a = await this.assets.findOne({
      where: { id: assetId },
      select: { id: true, storageKey: true, contentType: true, sizeBytes: true, status: true, originalFilename: true },
    });
    if (!a?.storageKey || a.status !== AudioAssetStatus.READY) {
      throw new DomainError('NOT_FOUND', 'media.not_ready', 'audio not available');
    }
    return a;
  }

  private deny(denial: AccessDenial): never {
    throw new DomainError('FORBIDDEN', `playback.${denial}`, DENIAL_MESSAGES[denial], { denial });
  }

  /** Episode playback: published revision for listeners, active revision preview for the production team. */
  async episodeGrant(actor: AuthUser | null, episodeId: string, opts: { quality?: 'hq' | 'lq'; download?: boolean; preview?: boolean } = {}) {
    const ep = await must(this.episodes.findOne({ where: { id: episodeId } }), 'episode');
    const edition = await this.editions.findOneByOrFail({ id: ep.editionId });
    const narratorIds = (
      await this.narrators.find({ where: { editionId: edition.id, status: EditionNarratorStatus.ACTIVE } })
    ).map((n) => n.userId);
    const member = !!actor && isProductionMember(actor, narratorIds);
    const entitled = actor
      ? await this.entitlements.exist({ where: { userId: actor.id, editionId: edition.id, status: EntitlementStatus.ACTIVE } })
      : false;

    const input = {
      userId: actor?.id ?? null,
      edition,
      episode: { number: ep.number, listenable: ep.publishedRevisionId !== null, moderationStatus: ep.moderationStatus },
      hasActiveEntitlement: entitled,
      isProductionMember: member && !!opts.preview,
    };
    const decision = opts.download
      ? decideDownloadAccess({ ...input, rightsAllowDownload: await this.rights.allowsDownload(edition.bookId) })
      : decideStreamAccess(input);
    if (!decision.allowed) this.deny(decision.denial);

    const revisionId = opts.preview && member ? (ep.activeRevisionId ?? ep.publishedRevisionId) : ep.publishedRevisionId;
    const revision = revisionId ? await this.revisions.findOne({ where: { id: revisionId } }) : null;
    const assetId = opts.quality === 'lq' ? (revision?.streamLqAssetId ?? revision?.streamHqAssetId) : revision?.streamHqAssetId;
    if (!assetId) throw new DomainError('NOT_FOUND', 'media.not_ready', 'audio is still processing');
    const grant = await this.sign(assetId, actor?.id ?? null, !!opts.download);
    return { ...grant, durationSec: ep.durationSec, markers: ep.markers, access: decision.reason };
  }

  /** Auditions are public while competing; owners and evaluators can always listen. */
  async applicationGrant(actor: AuthUser | null, applicationId: string) {
    const app = await must(this.applications.findOne({ where: { id: applicationId } }), 'application');
    const allowed =
      isCompeting(app) ||
      (actor && (actor.id === app.narratorId || hasPermission(actor, Permission.CASTING_EVALUATE)));
    if (!allowed || !app.auditionAssetId) this.deny(AccessDenial.EPISODE_UNAVAILABLE);
    const stream = await this.streamAssetOf(app.auditionAssetId!);
    return { ...(await this.sign(stream, actor?.id ?? null)), durationSec: app.auditionDurationSec, markers: app.auditionMarkers };
  }

  /** Samples: voice samples, proposal samples, reference samples. */
  async sampleGrant(actor: AuthUser | null, assetId: string) {
    const asset = await must(this.assets.findOne({ where: { id: assetId } }), 'asset');
    const owner = !!actor && actor.id === asset.ownerId;
    let allowed = owner || asset.kind === AudioAssetKind.REFERENCE_SAMPLE || asset.kind === AudioAssetKind.VOICE_SAMPLE;
    if (asset.kind === AudioAssetKind.PROPOSAL_SAMPLE && !owner) {
      allowed = await this.proposals.exist({ where: { sampleAssetId: assetId, moderationStatus: ModerationStatus.VISIBLE } });
    }
    if (!allowed || asset.moderationStatus !== ModerationStatus.VISIBLE) this.deny(AccessDenial.EPISODE_UNAVAILABLE);
    const stream = await this.streamAssetOf(asset.id);
    return { ...(await this.sign(stream, actor?.id ?? null)), durationSec: asset.durationSec };
  }

  /** The streaming rendition derived from an uploaded original (never the original itself). */
  private async streamAssetOf(originalId: string) {
    const rendition = await this.assets.findOne({
      where: { sourceAssetId: originalId, kind: AudioAssetKind.STREAM_HQ, status: AudioAssetStatus.READY },
      order: { createdAt: 'DESC' },
    });
    if (!rendition) throw new DomainError('NOT_FOUND', 'media.not_ready', 'audio is still processing');
    return rendition.id;
  }
}
