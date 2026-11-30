import { createHash } from 'node:crypto';
import type { PrismaService } from '../prisma/prisma.service.js';
import { SESSION_TTL_MS, SessionsService } from './sessions.service.js';

describe('SessionsService', () => {
  let session: {
    create: ReturnType<typeof vi.fn>;
    findUnique: ReturnType<typeof vi.fn>;
    deleteMany: ReturnType<typeof vi.fn>;
  };
  let service: SessionsService;

  beforeEach(() => {
    session = { create: vi.fn(), findUnique: vi.fn(), deleteMany: vi.fn() };
    service = new SessionsService({ session } as unknown as PrismaService);
  });

  it('stores only the hash of a random token, expiring after the TTL', async () => {
    const token = await service.create('u1');
    const { data } = session.create.mock.calls[0][0] as {
      data: { tokenHash: string; userId: string; expiresAt: Date };
    };

    expect(token).toMatch(/^[\w-]{43}$/);
    expect(data.tokenHash).not.toBe(token);
    expect(data.tokenHash).toBe(createHash('sha256').update(token).digest('hex'));
    expect(data.userId).toBe('u1');
    expect(data.expiresAt.getTime() - Date.now()).toBeGreaterThan(SESSION_TTL_MS - 1000);
  });

  it('issues a different token every time', async () => {
    expect(await service.create('u1')).not.toBe(await service.create('u1'));
  });

  it('deletes a session by the hash of its token', async () => {
    await service.delete('abc');
    expect(session.deleteMany).toHaveBeenCalledWith({
      where: { tokenHash: createHash('sha256').update('abc').digest('hex') },
    });
  });

  it('looks a session up by hash and only if it has not expired', async () => {
    session.findUnique.mockResolvedValue(null);
    expect(await service.findUser('abc')).toBeNull();

    const { where } = session.findUnique.mock.calls[0][0] as {
      where: { tokenHash: string; expiresAt: { gt: Date } };
    };
    expect(where.tokenHash).toBe(createHash('sha256').update('abc').digest('hex'));
    expect(where.expiresAt.gt).toBeInstanceOf(Date);
  });
});
