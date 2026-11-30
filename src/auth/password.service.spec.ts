import { PasswordService } from './password.service';

describe('PasswordService', () => {
  const passwords = new PasswordService();

  it('verifies the right password and rejects a wrong one', async () => {
    const hash = await passwords.hash('Correct-Horse-9');
    await expect(passwords.verify('Correct-Horse-9', hash)).resolves.toBe(true);
    await expect(passwords.verify('Correct-Horse-8', hash)).resolves.toBe(
      false,
    );
  });

  it('salts every hash, so equal passwords give different hashes', async () => {
    const first = await passwords.hash('Correct-Horse-9');
    const second = await passwords.hash('Correct-Horse-9');
    expect(first).not.toBe(second);
    expect(first).toMatch(/^scrypt\$32768\$8\$1\$[^$]+\$[^$]+$/);
  });

  it('treats malformed or foreign hashes as a failed check', async () => {
    for (const stored of [
      '',
      'plain-text',
      'bcrypt$10$abc',
      'scrypt$0$8$1$c2FsdA==$a2V5',
    ]) {
      await expect(passwords.verify('Correct-Horse-9', stored)).resolves.toBe(
        false,
      );
    }
  });

  it('spends a full check on unknown accounts', async () => {
    await expect(
      passwords.verifyAgainstDummy('Correct-Horse-9'),
    ).resolves.toBeUndefined();
  });
});
