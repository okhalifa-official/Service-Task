// Entry point: ONE HTTP server (port 3004) that serves REST, Socket.IO and SSE together (Part 1 + Part 2).
import './env.js'; // must stay first: loads .env before the gateway decorator reads FRONTEND_ORIGIN
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module.js';
import { frontendOrigins } from './env.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // CORS for REST + SSE (the Socket.IO gateway has its own cors option with the same origins).
  app.enableCors({ origin: frontendOrigins() });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));

  const port = Number(process.env.PORT) || 3004;
  await app.listen(port, '0.0.0.0');
  console.log(`chat-service running at http://localhost:${port} (REST + Socket.IO + SSE)`);
}
await bootstrap();
