import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Environment } from '../config/env.validation';
import { ConsoleMailService } from './console-mail.service';
import { MailService } from './mail.service';
import { SmtpMailService } from './smtp-mail.service';

@Module({
  providers: [
    {
      provide: MailService,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Environment, true>): MailService =>
        config.get('SMTP_HOST', { infer: true })
          ? new SmtpMailService(config)
          : new ConsoleMailService(),
    },
  ],
  exports: [MailService],
})
export class MailModule {}
