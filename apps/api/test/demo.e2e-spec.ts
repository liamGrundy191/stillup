import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';

async function startApp(demoEnabled: string) {
  vi.stubEnv('DEMO_ENABLED', demoEnabled);
  vi.resetModules();
  const { AppModule } = await import('../src/app.module.js');
  const { ChecksService } = await import('../src/checks/checks.service.js');
  const { PrismaService } = await import('../src/prisma/prisma.service.js');
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ChecksService)
    .useValue({})
    .compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>();
  await app.init();
  return { app, prisma: app.get(PrismaService) };
}

describe('Demo flaky endpoint (e2e)', () => {
  describe('with DEMO_ENABLED=true', () => {
    const email = `demo-${Date.now()}@example.com`;
    let app: INestApplication<App>;
    let deleteUser: () => Promise<unknown>;
    let cookie: string;

    beforeAll(async () => {
      const started = await startApp('true');
      app = started.app;
      deleteUser = () => started.prisma.user.deleteMany({ where: { email } });
      const res = await request(app.getHttpServer())
        .post('/auth/register')
        .send({ email, password: 'correct-horse' })
        .expect(201);
      cookie = ([] as string[])
        .concat(res.headers['set-cookie'] ?? [])
        .find((c) => c.startsWith('session='))!;
    });

    afterAll(async () => {
      await deleteUser();
      await app.close();
      vi.unstubAllEnvs();
    });

    it('lets anyone read it, but only a logged-in user flip it', async () => {
      const server = app.getHttpServer();
      await request(server).get('/demo/flaky').expect(200, 'ok');
      await request(server).post('/demo/flaky/toggle').expect(401);
      await request(server).get('/demo/flaky').expect(200);
    });

    it('fails with 503 after a toggle and recovers after the next one', async () => {
      const server = app.getHttpServer();
      const toggle = () => request(server).post('/demo/flaky/toggle').set('Cookie', cookie);

      await toggle().expect(200, { failing: true });
      const down = await request(server).get('/demo/flaky').expect(503);
      expect(down.body.message).toBe('down');

      await toggle().expect(200, { failing: false });
      await request(server).get('/demo/flaky').expect(200, 'ok');
    });

    it('never rate-limits the endpoint the checker reads', async () => {
      const server = app.getHttpServer();
      for (let i = 0; i < 15; i++) {
        await request(server).get('/demo/flaky').expect(200);
      }
    });
  });

  describe('without DEMO_ENABLED=true', () => {
    let app: INestApplication<App>;

    beforeAll(async () => {
      ({ app } = await startApp('false'));
    });

    afterAll(async () => {
      await app.close();
      vi.unstubAllEnvs();
    });

    it('answers 404 on both routes, as if they never existed', async () => {
      const server = app.getHttpServer();
      await request(server).get('/demo/flaky').expect(404);
      await request(server).post('/demo/flaky/toggle').expect(404);
    });
  });
});
