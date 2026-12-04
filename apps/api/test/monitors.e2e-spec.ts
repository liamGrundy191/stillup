import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { ChecksService } from '../src/checks/checks.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('Monitors (e2e)', () => {
  const run = Date.now();
  const emails = [`owner-${run}@example.com`, `intruder-${run}@example.com`];
  const password = 'correct-horse';
  let app: INestApplication<App>;
  let owner: string;
  let intruder: string;

  const register = async (email: string) => {
    const res = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email, password })
      .expect(201);
    return ([] as string[])
      .concat(res.headers['set-cookie'] ?? [])
      .find((c) => c.startsWith('session='))!;
  };

  const createMonitor = (cookie: string, body: object) =>
    request(app.getHttpServer()).post('/monitors').set('Cookie', cookie).send(body);

  beforeAll(async () => {
    process.env.SSRF_ALLOW_HOSTS = '';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ChecksService)
      .useValue({})
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
    owner = await register(emails[0]);
    intruder = await register(emails[1]);
  });

  afterAll(async () => {
    await app.get(PrismaService).user.deleteMany({ where: { email: { in: emails } } });
    await app.close();
  });

  it('rejects requests without a session', () =>
    request(app.getHttpServer()).get('/monitors').expect(401));

  it('creates with defaults and never returns internal fields', async () => {
    const res = await createMonitor(owner, {
      name: '  Payments API ',
      url: 'https://example.com',
    }).expect(201);

    expect(res.body).toEqual({
      id: expect.any(String),
      name: 'Payments API',
      url: 'https://example.com',
      checkEverySeconds: 60,
      timeoutSeconds: 10,
      active: true,
      status: 'PENDING',
      createdAt: expect.any(String),
    });
  });

  it.each([
    ['an ftp url', { url: 'ftp://example.com' }],
    ['a javascript url', { url: 'javascript:alert(1)' }],
    ['a nonsense host', { url: 'https://.' }],
    ['a hyphen host', { url: 'https://-' }],
    ['an underscore host', { url: 'https://exa_mple.com' }],
    ['credentials in the url', { url: 'https://user:pw@example.com' }],
    ['a url over 2048 characters', { url: `https://example.com/${'a'.repeat(2048)}` }],
    ['an interval under 30 s', { checkEverySeconds: 5 }],
    ['a fractional interval', { checkEverySeconds: 60.5 }],
    ['a timeout of 0', { timeoutSeconds: 0 }],
    ['a timeout over 30 s', { timeoutSeconds: 31 }],
    ['an empty name', { name: '   ' }],
    ['a name over 100 characters', { name: 'a'.repeat(101) }],
  ])('rejects %s with a readable 400', async (_, overrides) => {
    const res = await createMonitor(owner, {
      name: 'Valid',
      url: 'https://example.com',
      ...overrides,
    }).expect(400);
    const [field] = Object.keys(overrides);
    expect(res.body.message).toContainEqual(expect.stringMatching(new RegExp(`^${field}: \\w`)));
  });

  it.each(['https://Example.COM/Path?q=1', 'https://a-b.example.co.uk', 'https://1.2.3.4'])(
    'accepts %s',
    async (url) => {
      await createMonitor(owner, { name: `ok ${url}`, url }).expect(201);
    },
  );

  it.each([
    'http://localhost:3000/api/demo/flaky',
    'http://10.0.0.1',
    'http://169.254.169.254/latest/meta-data',
    'http://2130706433',
    'http://[::1]',
    'http://[::ffff:127.0.0.1]',
  ])('refuses to monitor the private address %s', async (url) => {
    await createMonitor(owner, { name: `private ${url}`, url }).expect(400);
  });

  it('refuses to move an existing monitor to a private address', async () => {
    const { body } = await createMonitor(owner, {
      name: 'Moving',
      url: 'https://1.2.3.4',
    }).expect(201);

    const res = await request(app.getHttpServer())
      .patch(`/monitors/${body.id}`)
      .set('Cookie', owner)
      .send({ url: 'http://127.0.0.1:5432' })
      .expect(400);
    expect(res.body.message).toBe("This address is private and can't be monitored");
  });

  it('rejects a duplicate name for the same user with 409, but allows it for another user', async () => {
    const body = { name: 'Duplicate', url: 'https://example.com' };
    await createMonitor(owner, body).expect(201);
    await createMonitor(owner, body).expect(409);
    await createMonitor(intruder, body).expect(201);
  });

  it('rejects renaming onto an existing name with 409', async () => {
    await createMonitor(owner, { name: 'Taken', url: 'https://example.com' }).expect(201);
    const { body } = await createMonitor(owner, {
      name: 'Free',
      url: 'https://example.com',
    }).expect(201);

    await request(app.getHttpServer())
      .patch(`/monitors/${body.id}`)
      .set('Cookie', owner)
      .send({ name: 'Taken' })
      .expect(409);
  });

  it("returns 404 when another user reads, updates or deletes someone's monitor", async () => {
    const server = app.getHttpServer();
    const { body } = await createMonitor(owner, {
      name: 'Private',
      url: 'https://example.com',
    }).expect(201);

    await request(server).get(`/monitors/${body.id}`).set('Cookie', intruder).expect(404);
    await request(server)
      .patch(`/monitors/${body.id}`)
      .set('Cookie', intruder)
      .send({ name: 'Hijacked' })
      .expect(404);
    await request(server).delete(`/monitors/${body.id}`).set('Cookie', intruder).expect(404);

    const list = await request(server).get('/monitors').set('Cookie', intruder).expect(200);
    expect(list.body.map((m: { id: string }) => m.id)).not.toContain(body.id);

    const after = await request(server)
      .get(`/monitors/${body.id}`)
      .set('Cookie', owner)
      .expect(200);
    expect(after.body.name).toBe('Private');
  });

  it('pausing resets the failure streak, resuming and changing the url make it due now', async () => {
    const server = app.getHttpServer();
    const prisma = app.get(PrismaService);
    const { body } = await createMonitor(owner, {
      name: 'Lifecycle',
      url: 'https://example.com',
    }).expect(201);
    const later = new Date(Date.now() + 3_600_000);
    const stored = () => prisma.monitor.findUniqueOrThrow({ where: { id: body.id } });

    await prisma.monitor.update({
      where: { id: body.id },
      data: { status: 'DOWN', failures: 3, toCheckOn: later },
    });
    const paused = await request(server)
      .patch(`/monitors/${body.id}`)
      .set('Cookie', owner)
      .send({ active: false })
      .expect(200);
    expect(paused.body).toMatchObject({ active: false, status: 'PENDING' });
    expect((await stored()).failures).toBe(0);

    await request(server)
      .patch(`/monitors/${body.id}`)
      .set('Cookie', owner)
      .send({ active: true })
      .expect(200);
    expect((await stored()).toCheckOn.getTime()).toBeLessThanOrEqual(Date.now());

    await prisma.monitor.update({
      where: { id: body.id },
      data: { status: 'UP', failures: 2, toCheckOn: later },
    });
    await request(server)
      .patch(`/monitors/${body.id}`)
      .set('Cookie', owner)
      .send({ url: 'https://example.com' })
      .expect(200);
    expect(await stored()).toMatchObject({ status: 'UP', failures: 2, toCheckOn: later });

    await request(server)
      .patch(`/monitors/${body.id}`)
      .set('Cookie', owner)
      .send({ url: 'https://example.org' })
      .expect(200);
    const moved = await stored();
    expect(moved).toMatchObject({ status: 'PENDING', failures: 0 });
    expect(moved.toCheckOn.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it('lists newest first and deletes', async () => {
    const server = app.getHttpServer();
    const { body } = await createMonitor(owner, {
      name: 'Newest',
      url: 'https://example.com',
    }).expect(201);

    const list = await request(server).get('/monitors').set('Cookie', owner).expect(200);
    expect(list.body[0].id).toBe(body.id);

    await request(server).delete(`/monitors/${body.id}`).set('Cookie', owner).expect(200);
    await request(server).get(`/monitors/${body.id}`).set('Cookie', owner).expect(404);
  });
});
