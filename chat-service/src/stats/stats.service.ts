// Keeps activity windows (seeded from MongoDB at boot) and builds snapshots; feeds Part 2 (SSE stats).
import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { Subject } from 'rxjs';
import { MessagesService } from '../chat/messages.service.js';
import { RoomStateService } from '../chat/room-state.service.js';
import { ChatMessage, DEFAULT_ROOMS, StatsSnapshot } from '../chat/types.js';
import { ACTIVE_USER_WINDOW_MS, ActivityRecord, computeStats } from './stats.calc.js';

@Injectable()
export class StatsService implements OnApplicationBootstrap {
  /** Emits whenever something changes (message or presence); the SSE controller throttles it. */
  readonly changes = new Subject<void>();

  private activity: ActivityRecord[] = []; // user messages of the last 10 minutes, oldest first
  private totalMessages = 0;

  constructor(
    private readonly rooms: RoomStateService,
    private readonly messages: MessagesService,
  ) {}

  /** After the DB is connected: rebuild the windows so stats are right after a restart. */
  async onApplicationBootstrap() {
    const since = new Date(Date.now() - ACTIVE_USER_WINDOW_MS);
    const recent = await this.messages.userMessagesSince(since);
    this.activity = recent.map((m) => ({ at: m.createdAt.getTime(), room: m.room, username: m.username }));
    this.totalMessages = await this.messages.countAll();
  }

  /** Call for every persisted message (user or system). Only user messages count as activity. */
  recordMessage(message: ChatMessage): void {
    this.totalMessages++;
    if (message.type === 'user') {
      this.activity.push({ at: Date.parse(message.createdAt), room: message.room, username: message.username });
    }
    this.notifyChange();
  }

  notifyChange(): void {
    this.changes.next();
  }

  snapshot(now: number = Date.now()): StatsSnapshot {
    const cutoff = now - ACTIVE_USER_WINDOW_MS;
    while (this.activity.length > 0 && this.activity[0].at <= cutoff) this.activity.shift();

    return computeStats({
      now,
      activity: this.activity,
      onlineByRoom: this.rooms.onlineByRoom(),
      connectedUsers: this.rooms.connectedUsers(),
      connectedSockets: this.rooms.connectedSockets(),
      totalMessages: this.totalMessages,
      defaultRooms: DEFAULT_ROOMS,
    });
  }
}
