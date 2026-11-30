import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, type Transporter } from 'nodemailer';
import type { Environment } from '../config/env.validation';
import {
  MailService,
  passwordResetContent,
  type PasswordResetEmail,
} from './mail.service';

@Injectable()
export class SmtpMailService extends MailService {
  private readonly transporter: Transporter;
  private readonly from: string;

  constructor(config: ConfigService<Environment, true>) {
    super();
    const port = config.get('SMTP_PORT', { infer: true });
    const user = config.get('SMTP_USER', { infer: true });
    this.transporter = createTransport({
      host: config.get('SMTP_HOST', { infer: true }),
      port,
      // Port 465 speaks TLS from the start; 587 and 25 upgrade with STARTTLS
      secure: port === 465,
      auth: user
        ? { user, pass: config.get('SMTP_PASSWORD', { infer: true }) }
        : undefined,
    });
    this.from = config.get('MAIL_FROM', { infer: true });
  }

  async sendPasswordReset(email: PasswordResetEmail): Promise<void> {
    await this.transporter.sendMail({
      from: this.from,
      to: email.to,
      ...passwordResetContent(email),
    });
  }
}
