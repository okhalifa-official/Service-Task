// Groups everything real-time: gateway, state, persistence, moderation, stats and the REST/SSE controllers (Part 1 + 2).
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DatabaseService } from '../database.js';
import { RoomsController } from '../rooms/rooms.controller.js';
import { StatsController } from '../stats/stats.controller.js';
import { StatsService } from '../stats/stats.service.js';
import { ChatGateway } from './chat.gateway.js';
import { MessagesService } from './messages.service.js';
import { ModerationService } from './moderation.service.js';
import { RateLimiter } from './rate-limiter.js';
import { RoomStateService } from './room-state.service.js';

@Module({
  controllers: [RoomsController, StatsController],
  providers: [
    DatabaseService,
    RoomStateService,
    MessagesService,
    ModerationService,
    StatsService,
    ChatGateway,
    {
      // RateLimiter is a plain class, so we build it with the limits from .env (defaults: 2 messages / 1000 ms).
      provide: RateLimiter,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        new RateLimiter(
          Number(config.get('RATE_LIMIT_MAX')) || 2,
          Number(config.get('RATE_LIMIT_WINDOW_MS')) || 1000,
        ),
    },
  ],
})
export class ChatModule {}
