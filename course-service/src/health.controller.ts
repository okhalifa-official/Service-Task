import { Controller, Get } from '@nestjs/common';

@Controller('health')
export class HealthController {
  // GET /health
  @Get()
  check() {
    return { service: 'course-service', status: 'ok' };
  }
}
