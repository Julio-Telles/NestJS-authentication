import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { IsNull, Repository } from 'typeorm';
import type { Environment } from '../config/env.validation';
import type { Role } from '../users/role.enum';
import type { User } from '../users/user.entity';
import { RefreshToken } from './entities/refresh-token.entity';
import { generateToken, hashToken } from './secure-token';

export interface AccessTokenPayload {
  sub: string;
  role: Role;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  /** Access token lifetime, in seconds. */
  expiresIn: number;
}

const INVALID_REFRESH_TOKEN = 'Invalid or expired refresh token';
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Short-lived JWT access tokens plus opaque, rotating refresh tokens. Every refresh
 * token works once; presenting a spent one means it was copied, so the whole session
 * (its family) is revoked and both the thief and the user must sign in again.
 */
@Injectable()
export class TokensService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Environment, true>,
    @InjectRepository(RefreshToken)
    private readonly refreshTokens: Repository<RefreshToken>,
  ) {}

  /** Starts a new session with its own refresh-token family. */
  issue(user: Pick<User, 'id' | 'role'>): Promise<TokenPair> {
    return this.createPair(user, randomUUID());
  }

  async rotate(refreshToken: string): Promise<TokenPair> {
    const stored = await this.refreshTokens.findOne({
      where: { tokenHash: hashToken(refreshToken) },
      relations: { user: true },
    });
    if (!stored) throw new UnauthorizedException(INVALID_REFRESH_TOKEN);
    if (stored.revokedAt) {
      await this.revokeFamily(stored.familyId);
      throw new UnauthorizedException(INVALID_REFRESH_TOKEN);
    }
    if (stored.expiresAt <= new Date()) {
      throw new UnauthorizedException(INVALID_REFRESH_TOKEN);
    }

    // Conditional update: of two concurrent requests with the same token, only one wins
    const spent = await this.refreshTokens.update(
      { id: stored.id, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
    if (spent.affected !== 1) {
      await this.revokeFamily(stored.familyId);
      throw new UnauthorizedException(INVALID_REFRESH_TOKEN);
    }
    // The new access token carries the user's current role
    return this.createPair(stored.user, stored.familyId);
  }

  /** Logout: ends the session the refresh token belongs to. Unknown tokens are ignored. */
  async revoke(refreshToken: string): Promise<void> {
    const stored = await this.refreshTokens.findOneBy({
      tokenHash: hashToken(refreshToken),
    });
    if (stored) await this.revokeFamily(stored.familyId);
  }

  /** Ends every session of a user, after a password change or reset. */
  async revokeAllForUser(userId: string): Promise<void> {
    await this.refreshTokens.update(
      { userId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }

  private async revokeFamily(familyId: string): Promise<void> {
    await this.refreshTokens.update(
      { familyId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }

  private async createPair(
    user: Pick<User, 'id' | 'role'>,
    familyId: string,
  ): Promise<TokenPair> {
    const expiresIn = this.config.get('ACCESS_TOKEN_TTL_SECONDS', {
      infer: true,
    });
    const payload: AccessTokenPayload = { sub: user.id, role: user.role };
    const accessToken = await this.jwt.signAsync(payload, { expiresIn });

    const refreshToken = generateToken();
    const days = this.config.get('REFRESH_TOKEN_TTL_DAYS', { infer: true });
    await this.refreshTokens.insert({
      tokenHash: hashToken(refreshToken),
      familyId,
      userId: user.id,
      expiresAt: new Date(Date.now() + days * DAY_MS),
    });
    return { accessToken, refreshToken, expiresIn };
  }
}
