// GET /health liveness check, same shape as every other service in the platform (Lab 6 pattern).
import { Controller, Get } from '@nestjs/common';

@Controller('health')
export class HealthController {
  @Get()
  check() {
    return { service: 'chat-service', status: 'ok' };
  }
}
