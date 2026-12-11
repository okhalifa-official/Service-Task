import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  // FRONTEND_ORIGIN may hold several comma-separated origins.
  const origins = (config.get<string>('FRONTEND_ORIGIN') || 'http://localhost:3002')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  app.enableCors({ origin: origins });

  const port = Number(config.get<string>('PORT')) || 4000;
  await app.listen(port, '0.0.0.0');
  console.log('api-gateway running at http://localhost:' + port);
}
bootstrap();
