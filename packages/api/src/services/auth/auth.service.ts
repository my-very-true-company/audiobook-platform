import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomInt, randomUUID } from 'crypto';
import { IsNull, MoreThan, Repository } from 'typeorm';
import {
  DomainError,
  NarratorProfileStatus,
  UserRole,
  UserStatus,
  permissionsOf,
} from '@nava/domain';
import { appConfig } from 'src/core/config/app-config';
import { SmsSender } from 'src/infrastructure/sms/sms.port';
import { User } from '../users/entities/user.entity';
import { UserPreferences } from '../users/entities/user-preferences.entity';
import { AuthSession, OtpChallenge } from './auth.entities';
import { initialsOf, mediaImageUrl } from 'src/shared/utils/presenters';

const OTP_TTL_MS = 2 * 60 * 1000;
const OTP_RESEND_MS = 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

export const normalizeDigits = (s: string) =>
  s.replace(/[۰-۹٠-٩]/g, (d) => String(Math.max(PERSIAN_DIGITS.indexOf(d), ARABIC_DIGITS.indexOf(d))));

/** Iranian mobile numbers → 09xxxxxxxxx */
export function normalizePhone(raw: string): string {
  let p = normalizeDigits(raw).replace(/[\s\-()]/g, '');
  if (p.startsWith('+98')) p = `0${p.slice(3)}`;
  else if (p.startsWith('0098')) p = `0${p.slice(4)}`;
  else if (p.startsWith('98') && p.length === 12) p = `0${p.slice(2)}`;
  else if (p.startsWith('9') && p.length === 10) p = `0${p}`;
  if (!/^09\d{9}$/.test(p)) {
    throw new DomainError('VALIDATION', 'auth.invalid_phone', 'invalid mobile number');
  }
  return p;
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

export interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
}

@Injectable()
export class AuthService {
  private readonly cfg = appConfig();

  constructor(
    private readonly jwt: JwtService,
    private readonly sms: SmsSender,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(UserPreferences) private readonly prefs: Repository<UserPreferences>,
    @InjectRepository(OtpChallenge) private readonly otps: Repository<OtpChallenge>,
    @InjectRepository(AuthSession) private readonly sessions: Repository<AuthSession>,
  ) {}

  private hashCode(phone: string, code: string) {
    return sha(`${phone}:${code}:${this.cfg.jwt.secret}`);
  }

  async requestOtp(rawPhone: string) {
    const phone = normalizePhone(rawPhone);
    const recent = await this.otps.findOne({
      where: { phone, createdAt: MoreThan(new Date(Date.now() - OTP_RESEND_MS)) },
    });
    if (recent) {
      throw new DomainError('CONFLICT', 'auth.otp_too_soon', 'please wait before requesting a new code');
    }
    // fixed code when SMS is console (local/dev) so OTP login works without a real gateway
    const code =
      this.cfg.sms.provider === 'console' || this.cfg.isMock
        ? this.cfg.sms.devOtpCode
        : String(randomInt(10000, 99999));
    await this.otps.insert({
      phone,
      codeHash: this.hashCode(phone, code),
      expiresAt: new Date(Date.now() + OTP_TTL_MS),
      attempts: 0,
      consumedAt: null,
    });
    await this.sms.sendOtp(phone, code);
    const exists = await this.users.exist({ where: { phone } });
    return { phone, expiresInSeconds: OTP_TTL_MS / 1000, isNewUser: !exists };
  }

  async verifyOtp(rawPhone: string, rawCode: string, displayName?: string, userAgent?: string) {
    const phone = normalizePhone(rawPhone);
    const code = normalizeDigits(rawCode);
    const challenge = await this.otps.findOne({
      where: { phone, consumedAt: IsNull(), expiresAt: MoreThan(new Date()) },
      order: { createdAt: 'DESC' },
    });
    if (!challenge || challenge.attempts >= OTP_MAX_ATTEMPTS) {
      throw new DomainError('INVARIANT', 'auth.otp_expired', 'code expired, request a new one');
    }
    if (challenge.codeHash !== this.hashCode(phone, code)) {
      await this.otps.update(challenge.id, { attempts: challenge.attempts + 1 });
      throw new DomainError('INVARIANT', 'auth.otp_wrong', 'wrong code');
    }
    await this.otps.update(challenge.id, { consumedAt: new Date() });

    let user = await this.users.findOne({ where: { phone } });
    if (!user) {
      user = await this.users.save(
        this.users.create({
          phone,
          displayName: displayName?.trim() || 'کاربر نوا',
          roles: [UserRole.LISTENER],
          status: UserStatus.ACTIVE,
          narratorStatus: NarratorProfileStatus.INACTIVE,
        }),
      );
      await this.prefs.save(this.prefs.create({ userId: user.id }));
    }
    if (user.status !== UserStatus.ACTIVE) {
      throw new DomainError('FORBIDDEN', 'auth.account_inactive', 'this account is suspended');
    }
    await this.users.update(user.id, { lastLoginAt: new Date() });
    return { user, tokens: await this.issue(user, userAgent) };
  }

  async issue(user: User, userAgent?: string): Promise<IssuedTokens> {
    const sid = randomUUID();
    const refreshToken = await this.jwt.signAsync(
      { sub: user.id, sid },
      { secret: this.cfg.jwt.refreshSecret, expiresIn: this.cfg.jwt.refreshTtlSeconds },
    );
    await this.sessions.insert({
      id: sid,
      userId: user.id,
      tokenHash: sha(refreshToken),
      expiresAt: new Date(Date.now() + this.cfg.jwt.refreshTtlSeconds * 1000),
      revokedAt: null,
      userAgent: userAgent?.slice(0, 255) ?? null,
    });
    const accessToken = await this.jwt.signAsync(
      { sub: user.id },
      { secret: this.cfg.jwt.secret, expiresIn: this.cfg.jwt.accessTtlSeconds },
    );
    return { accessToken, refreshToken };
  }

  async refresh(refreshToken: string): Promise<IssuedTokens> {
    let payload: { sub: string; sid: string };
    try {
      payload = await this.jwt.verifyAsync(refreshToken, { secret: this.cfg.jwt.refreshSecret });
    } catch {
      throw new UnauthorizedException('invalid refresh token');
    }
    const session = await this.sessions.findOne({ where: { id: payload.sid } });
    if (!session || session.revokedAt || session.tokenHash !== sha(refreshToken) || session.expiresAt < new Date()) {
      throw new UnauthorizedException('session expired');
    }
    const user = await this.users.findOne({ where: { id: payload.sub } });
    if (!user || user.status !== UserStatus.ACTIVE) throw new UnauthorizedException('account inactive');
    // rotate: the old refresh token can't be reused
    await this.sessions.update(session.id, { revokedAt: new Date() });
    return this.issue(user, session.userAgent ?? undefined);
  }

  async logout(refreshToken: string | undefined) {
    if (!refreshToken) return;
    await this.sessions.update({ tokenHash: sha(refreshToken) }, { revokedAt: new Date() });
  }

  async revokeAllSessions(userId: string) {
    await this.sessions.update({ userId, revokedAt: IsNull() }, { revokedAt: new Date() });
  }

  async profile(userId: string) {
    const user = await this.users.findOneOrFail({ where: { id: userId } });
    return {
      id: user.id,
      phone: user.phone,
      displayName: user.displayName,
      initials: initialsOf(user.displayName),
      avatarUrl: mediaImageUrl(user.avatarAssetId),
      roles: user.roles,
      status: user.status,
      narratorStatus: user.narratorStatus,
      permissions: [...permissionsOf(user.roles)],
      isStaff: user.roles.some((r) => r !== UserRole.LISTENER),
      createdAt: user.createdAt,
    };
  }

  /** Named demo accounts for one-click login in local development. */
  async personas() {
    // the generated community pool (0915…) is left out — only the named demo accounts
    const users = (await this.users.find({ order: { createdAt: 'ASC' } })).filter(
      (u) => !u.phone.startsWith('0915') && u.status === UserStatus.ACTIVE,
    );
    return users.map((u) => ({
      id: u.id,
      displayName: u.displayName,
      roles: u.roles,
      narratorStatus: u.narratorStatus,
      phone: u.phone,
    }));
  }

  /** Issue a session as another user (dev personas or admin impersonation). */
  async loginAs(userId: string, userAgent?: string) {
    const user = await this.users.findOneOrFail({ where: { id: userId } });
    if (user.status !== UserStatus.ACTIVE) {
      throw new DomainError('FORBIDDEN', 'auth.account_inactive', 'this account is suspended');
    }
    await this.users.update(user.id, { lastLoginAt: new Date() });
    return { user, tokens: await this.issue(user, userAgent) };
  }
}
