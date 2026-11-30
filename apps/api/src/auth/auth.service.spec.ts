import { ConflictException, UnauthorizedException } from '@nestjs/common';
import argon2 from 'argon2';
import { Prisma } from '../generated/prisma/client.js';
import type { UsersService } from '../users/users.service.js';
import { AuthService } from './auth.service.js';

describe('AuthService', () => {
  const user = { id: 'u1', email: 'a@b.co', createdAt: new Date() };
  let users: { findByEmailWithHash: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn> };
  let service: AuthService;

  beforeEach(async () => {
    users = { findByEmailWithHash: vi.fn(), create: vi.fn() };
    service = new AuthService(users as unknown as UsersService);
    await service.onModuleInit();
  });

  describe('login', () => {
    beforeEach(async () => {
      users.findByEmailWithHash.mockResolvedValue({
        ...user,
        passwordHash: await argon2.hash('correct-password'),
      });
    });

    it('returns the user without the hash on the right password', async () => {
      const result = await service.login({ email: user.email, password: 'correct-password' });
      expect(result).toEqual(user);
      expect(result).not.toHaveProperty('passwordHash');
    });

    it('throws the same error for a wrong password and an unknown email', async () => {
      const wrong = service.login({ email: user.email, password: 'wrong-password' });
      await expect(wrong).rejects.toThrow(UnauthorizedException);
      const wrongMessage = await wrong.catch((e: Error) => e.message);

      users.findByEmailWithHash.mockResolvedValue(null);
      const unknown = service.login({ email: 'nobody@b.co', password: 'wrong-password' });
      await expect(unknown).rejects.toThrow(UnauthorizedException);
      expect(await unknown.catch((e: Error) => e.message)).toBe(wrongMessage);
    });

    it('still runs argon2.verify when the email is unknown (timing)', async () => {
      users.findByEmailWithHash.mockResolvedValue(null);
      const verify = vi.spyOn(argon2, 'verify');
      await expect(
        service.login({ email: 'nobody@b.co', password: 'x'.repeat(8) }),
      ).rejects.toThrow();
      expect(verify).toHaveBeenCalledOnce();
      verify.mockRestore();
    });
  });

  describe('register', () => {
    it('stores a hash, never the password', async () => {
      users.create.mockResolvedValue(user);
      await service.register({ email: user.email, password: 'correct-password' });
      const [, storedHash] = users.create.mock.calls[0] as [string, string];
      expect(storedHash).not.toBe('correct-password');
      expect(await argon2.verify(storedHash, 'correct-password')).toBe(true);
    });

    it('maps a duplicate email (P2002) to 409', async () => {
      users.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'test' }),
      );
      await expect(
        service.register({ email: user.email, password: 'correct-password' }),
      ).rejects.toThrow(ConflictException);
    });
  });
});
