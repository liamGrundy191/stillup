import { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { ChecksService } from '../src/checks/checks.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('Auth (e2e)', () => {
  const email = `e2e-${Date.now()}@example.com`;
  const credentials = { email, password: 'correct-horse' };
  let app: INestApplication<App>;

  const sessionCookie = (res: request.Response) =>
    ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith('session='));

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ChecksService)
      .useValue({})
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false });
    (app as NestExpressApplication).useBodyParser('json');
    await app.init();
  });

  afterAll(async () => {
    await app.get(PrismaService).user.deleteMany({ where: { email } });
    await app.close();
  });

  it.each(['application/x-www-form-urlencoded', 'text/plain'])(
    'ignores a %s login, so a forged cross-site form cannot start a session',
    async (type) => {
      const res = await request(app.getHttpServer())
        .post('/auth/login')
        .set('Content-Type', type)
        .send(`email=${encodeURIComponent(email)}&password=${credentials.password}`)
        .expect(400);
      expect(sessionCookie(res)).toBeUndefined();
    },
  );

  it('rejects me without a session', () =>
    request(app.getHttpServer()).get('/auth/me').expect(401));

  it('register, me, logout, then the same cookie is revoked', async () => {
    const server = app.getHttpServer();

    const registered = await request(server).post('/auth/register').send(credentials).expect(201);
    const cookie = sessionCookie(registered);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(registered.body).toEqual({
      id: expect.any(String),
      email,
      createdAt: expect.any(String),
    });

    const me = await request(server).get('/auth/me').set('Cookie', cookie!).expect(200);
    expect(me.body.email).toBe(email);

    await request(server).post('/auth/logout').set('Cookie', cookie!).expect(204);
    await request(server).get('/auth/me').set('Cookie', cookie!).expect(401);
  });

  it('logging in again revokes the previous session', async () => {
    const server = app.getHttpServer();
    const first = sessionCookie(
      await request(server).post('/auth/login').send(credentials).expect(200),
    );
    const second = sessionCookie(
      await request(server).post('/auth/login').set('Cookie', first!).send(credentials).expect(200),
    );

    await request(server).get('/auth/me').set('Cookie', first!).expect(401);
    await request(server).get('/auth/me').set('Cookie', second!).expect(200);
  });
});
