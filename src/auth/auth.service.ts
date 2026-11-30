import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, QueryFailedError, Repository } from 'typeorm';
import type { Environment } from '../config/env.validation';
import { MailService } from '../mail/mail.service';
import { UsersService } from '../users/users.service';
import type {
  AuthTokensDto,
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  ResetPasswordDto,
  SignUpDto,
} from './dto/auth.dto';
import { PasswordResetToken } from './entities/password-reset-token.entity';
import { PasswordService } from './password.service';
import { generateToken, hashToken } from './secure-token';
import { TokensService, type TokenPair } from './tokens.service';

/** One message for unknown email and wrong password alike. */
const INVALID_CREDENTIALS = 'Invalid email or password';
const INVALID_RESET_TOKEN = 'Invalid or expired reset token';
const UNIQUE_VIOLATION = '23505';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokensService,
    private readonly mail: MailService,
    private readonly config: ConfigService<Environment, true>,
    @InjectRepository(PasswordResetToken)
    private readonly resetTokens: Repository<PasswordResetToken>,
  ) {}

  async signUp(dto: SignUpDto): Promise<AuthTokensDto> {
    if (await this.users.findByEmail(dto.email)) {
      throw new ConflictException('Email already registered');
    }
    const passwordHash = await this.passwords.hash(dto.password);
    try {
      const user = await this.users.create({
        name: dto.name,
        email: dto.email,
        passwordHash,
      });
      return bearer(await this.tokens.issue(user));
    } catch (error) {
      // Two simultaneous sign-ups with one email: the unique index decides
      if (isUniqueViolation(error)) {
        throw new ConflictException('Email already registered');
      }
      throw error;
    }
  }

  async login(dto: LoginDto): Promise<AuthTokensDto> {
    const user = await this.users.findByEmail(dto.email);
    if (!user) {
      await this.passwords.verifyAgainstDummy(dto.password);
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }
    if (!(await this.passwords.verify(dto.password, user.passwordHash))) {
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }
    return bearer(await this.tokens.issue(user));
  }

  async refresh(refreshToken: string): Promise<AuthTokensDto> {
    return bearer(await this.tokens.rotate(refreshToken));
  }

  logout(refreshToken: string): Promise<void> {
    return this.tokens.revoke(refreshToken);
  }

  /** Signs out every device: a password change usually means the old one may be known. */
  async changePassword(userId: string, dto: ChangePasswordDto): Promise<void> {
    const user = await this.users.findById(userId);
    if (
      !user ||
      !(await this.passwords.verify(dto.currentPassword, user.passwordHash))
    ) {
      throw new BadRequestException('Current password is incorrect');
    }
    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException(
        'The new password must differ from the current one',
      );
    }
    await this.users.updatePassword(
      user.id,
      await this.passwords.hash(dto.newPassword),
    );
    await this.tokens.revokeAllForUser(user.id);
  }

  /**
   * Answers the same whether or not the email has an account, so it can't be used to
   * find out who is registered. The email is sent in the background for the same reason.
   */
  async forgotPassword(dto: ForgotPasswordDto): Promise<void> {
    const user = await this.users.findByEmail(dto.email);
    if (!user) return;

    // A new link replaces any earlier one
    await this.resetTokens.update(
      { userId: user.id, usedAt: IsNull() },
      { usedAt: new Date() },
    );
    const token = generateToken();
    const minutes = this.config.get('PASSWORD_RESET_TTL_MINUTES', {
      infer: true,
    });
    await this.resetTokens.insert({
      tokenHash: hashToken(token),
      userId: user.id,
      expiresAt: new Date(Date.now() + minutes * 60_000),
    });

    const resetUrl = new URL(
      '/reset-password',
      this.config.get('APP_URL', { infer: true }),
    );
    resetUrl.searchParams.set('token', token);
    this.mail
      .sendPasswordReset({
        to: user.email,
        name: user.name,
        resetUrl: resetUrl.toString(),
        expiresInMinutes: minutes,
      })
      .catch((error: unknown) =>
        // Ids only: email addresses don't belong in logs
        this.logger.error(
          `Password reset email for user ${user.id} failed: ${String(error)}`,
        ),
      );
  }

  async resetPassword(dto: ResetPasswordDto): Promise<void> {
    const stored = await this.resetTokens.findOneBy({
      tokenHash: hashToken(dto.token),
    });
    if (!stored || stored.usedAt || stored.expiresAt <= new Date()) {
      throw new BadRequestException(INVALID_RESET_TOKEN);
    }
    // Single use, even when the link is submitted twice at the same moment
    const claimed = await this.resetTokens.update(
      { id: stored.id, usedAt: IsNull() },
      { usedAt: new Date() },
    );
    if (claimed.affected !== 1) {
      throw new BadRequestException(INVALID_RESET_TOKEN);
    }
    await this.users.updatePassword(
      stored.userId,
      await this.passwords.hash(dto.newPassword),
    );
    await this.tokens.revokeAllForUser(stored.userId);
  }
}

function bearer(pair: TokenPair): AuthTokensDto {
  return { ...pair, tokenType: 'Bearer' };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof QueryFailedError &&
    (error.driverError as { code?: string } | undefined)?.code ===
      UNIQUE_VIOLATION
  );
}
