export interface PasswordResetEmail {
  to: string;
  name: string;
  resetUrl: string;
  expiresInMinutes: number;
}

export interface MailContent {
  subject: string;
  text: string;
  html: string;
}

/** Sends the API's emails: through SMTP, or to the log when no SMTP server is set. */
export abstract class MailService {
  abstract sendPasswordReset(email: PasswordResetEmail): Promise<void>;
}

export function passwordResetContent(email: PasswordResetEmail): MailContent {
  const intro = `Hi ${email.name}, someone asked to reset the password of your account.`;
  const outro = `The link works once and expires in ${email.expiresInMinutes} minutes. If it wasn't you, ignore this email: your password stays the same.`;
  return {
    subject: 'Reset your password',
    text: `${intro}\n\nChoose a new password: ${email.resetUrl}\n\n${outro}`,
    // The name comes from the user, so it is escaped before going into HTML
    html: `<p>${escapeHtml(intro)}</p><p><a href="${escapeHtml(email.resetUrl)}">Choose a new password</a></p><p>${escapeHtml(outro)}</p>`,
  };
}

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (char) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        char
      ] ?? char,
  );
}
