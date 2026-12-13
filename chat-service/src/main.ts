// Entry point: ONE HTTP server (port 3004) that serves REST, Socket.IO and SSE together (Part 1 + Part 2).
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { INestApplicationContext, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IoAdapter } from '@nestjs/platform-socket.io';
import type { ServerOptions } from 'socket.io';
import { AppModule } from './app.module.js';

/** Socket.IO adapter that applies the same CORS origins as the REST + SSE routes. */
class CorsIoAdapter extends IoAdapter {
  constructor(app: INestApplicationContext, private readonly origins: string[]) {
    super(app);
  }

  createIOServer(port: number, options?: ServerOptions) {
    return super.createIOServer(port, { ...options, cors: { origin: this.origins } } as ServerOptions);
  }
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  // FRONTEND_ORIGIN may hold several comma-separated origins.
  const origins = (config.get<string>('FRONTEND_ORIGIN') || 'http://localhost:3002')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  
  app.enableCors({ origin: origins }); // REST + SSE
  
  app.useWebSocketAdapter(
    new CorsIoAdapter(app, origins)
  ); // Socket.IO

  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })
  );

  const port = Number(config.get<string>('PORT')) || 3004;
  await app.listen(port, '0.0.0.0');
  console.log(`chat-service running at http://localhost:${port} (REST + Socket.IO + SSE)`);
}
await bootstrap();
