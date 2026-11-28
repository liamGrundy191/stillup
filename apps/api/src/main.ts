import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api'); // web dev server proxies /api, so the auth cookie stays same-origin
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
