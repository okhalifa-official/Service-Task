// GET /stats (JSON) and GET /stats/stream (SSE), both protected by ?key=ADMIN_KEY; implements Part 2 live statistics.
import { Controller, Get, MessageEvent, Query, Sse, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Observable, map, merge, throttleTime, timer } from 'rxjs';
import { keyMatches } from '../common/admin-key.js';
import { StatsService } from './stats.service.js';

@Controller('stats')
export class StatsController {
  constructor(
    private readonly stats: StatsService,
    private readonly config: ConfigService,
  ) {}

  @Get()
  snapshot(@Query('key') key?: string) {
    this.assertAdmin(key);
    return this.stats.snapshot();
  }

  @Sse('stream')
  stream(@Query('key') key?: string): Observable<MessageEvent> {
    // Thrown before the Observable is returned, so a wrong key gets a normal 401 response instead of a stream.
    this.assertAdmin(key);

    return merge(
      timer(0, 1000), // one snapshot immediately, then every second (keeps the clock and the 60 s window moving)
      this.stats.changes.pipe(throttleTime(250, undefined, { leading: true, trailing: true })), // max ~4/s on changes
    ).pipe(map(() => ({ data: this.stats.snapshot() })));
  }

  private assertAdmin(key: string | undefined) {
    if (!keyMatches(key, this.config.get<string>('ADMIN_KEY'))) {
      throw new UnauthorizedException('Invalid or missing admin key');
    }
  }
}
