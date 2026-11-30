import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import {
  NormalizedEmail,
  PASSWORD_MESSAGE,
  RequiredSecret,
  StrongPassword,
} from './validation';

export class SignUpDto {
  @ApiProperty({ example: 'Ana Souza', maxLength: 120 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @ApiProperty({ example: 'ana@example.com' })
  @NormalizedEmail()
  email: string;

  @ApiProperty({ example: 'Correct-Horse-9', description: PASSWORD_MESSAGE })
  @StrongPassword()
  password: string;
}

export class LoginDto {
  @ApiProperty({ example: 'ana@example.com' })
  @NormalizedEmail()
  email: string;

  @ApiProperty({ example: 'Correct-Horse-9' })
  @RequiredSecret()
  password: string;
}

export class RefreshTokenDto {
  @ApiProperty({
    description: 'The refresh token from sign-up, login or the last refresh',
  })
  @RequiredSecret(200)
  refreshToken: string;
}

export class ChangePasswordDto {
  @ApiProperty({ example: 'Correct-Horse-9' })
  @RequiredSecret()
  currentPassword: string;

  @ApiProperty({ example: 'Battery-Staple-42', description: PASSWORD_MESSAGE })
  @StrongPassword()
  newPassword: string;
}

export class ForgotPasswordDto {
  @ApiProperty({ example: 'ana@example.com' })
  @NormalizedEmail()
  email: string;
}

export class ResetPasswordDto {
  @ApiProperty({ description: 'The token from the emailed reset link' })
  @RequiredSecret(200)
  token: string;

  @ApiProperty({ example: 'Battery-Staple-42', description: PASSWORD_MESSAGE })
  @StrongPassword()
  newPassword: string;
}

export class AuthTokensDto {
  @ApiProperty({ description: 'JWT for the Authorization: Bearer header' })
  accessToken: string;

  @ApiProperty({ description: 'Single-use token for POST /auth/refresh' })
  refreshToken: string;

  @ApiProperty({ example: 'Bearer' })
  tokenType: 'Bearer';

  @ApiProperty({
    example: 900,
    description: 'Access token lifetime, in seconds',
  })
  expiresIn: number;
}
