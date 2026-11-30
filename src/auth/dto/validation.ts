import { applyDecorators } from '@nestjs/common';
import { Transform, type TransformFnParams } from 'class-transformer';
import {
  IsEmail,
  IsNotEmpty,
  IsString,
  IsStrongPassword,
  MaxLength,
} from 'class-validator';

export const PASSWORD_RULES = {
  minLength: 10,
  minLowercase: 1,
  minUppercase: 1,
  minNumbers: 1,
  minSymbols: 1,
};

export const PASSWORD_MESSAGE =
  'password must have at least 10 characters, with an uppercase letter, a lowercase letter, a number and a symbol';

const normalizeEmail = ({ value }: TransformFnParams): unknown =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

/** Trimmed and lowercased before validation: one account per address, whatever its case. */
export function NormalizedEmail() {
  return applyDecorators(
    Transform(normalizeEmail),
    IsEmail({}, { message: 'email must be a valid email address' }),
    MaxLength(320),
  );
}

/** For new passwords only; login accepts whatever was set before the rules existed. */
export function StrongPassword() {
  return applyDecorators(
    IsString(),
    MaxLength(128),
    IsStrongPassword(PASSWORD_RULES, { message: PASSWORD_MESSAGE }),
  );
}

/** A password or token as typed: required, with a ceiling so huge inputs can't tie up scrypt. */
export function RequiredSecret(maxLength = 128) {
  return applyDecorators(IsString(), IsNotEmpty(), MaxLength(maxLength));
}
