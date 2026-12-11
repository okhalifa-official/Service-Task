// Root module: wires configuration, the health route and the ChatModule (all assignment features live there).
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ChatModule } from './chat/chat.module.js';
import { HealthController } from './health.controller.js';

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), ChatModule],
  controllers: [HealthController],
})
export class AppModule {}
