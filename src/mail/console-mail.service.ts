import { Injectable, Logger } from '@nestjs/common';
import { MailService, type PasswordResetEmail } from './mail.service';

/** Development only: without an SMTP server, the reset link is logged instead of emailed. */
@Injectable()
export class ConsoleMailService extends MailService {
  private readonly logger = new Logger('Mail');

  sendPasswordReset(email: PasswordResetEmail): Promise<void> {
    this.logger.warn(
      `SMTP_HOST is not set, so this password reset link was not emailed: ${email.resetUrl}`,
    );
    return Promise.resolve();
  }
}
