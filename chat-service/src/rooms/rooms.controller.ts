// REST read access to rooms and history: GET /rooms and GET /rooms/:room/messages (2.1 rooms, 2.3 history, 2.6 persistence).
import { Controller, Get, Param, Query } from '@nestjs/common';
import { MessagesService } from '../chat/messages.service.js';
import { RoomStateService } from '../chat/room-state.service.js';
import { DEFAULT_ROOMS } from '../chat/types.js';
import { MessagesQueryDto, RoomParamDto } from './rooms.dto.js';

@Controller('rooms')
export class RoomsController {
  constructor(
    private readonly rooms: RoomStateService,
    private readonly messages: MessagesService,
  ) {}

  /** Default rooms + any room that has messages or members. */
  @Get()
  async list() {
    const counts = await this.messages.roomCounts();
    const online = this.rooms.onlineByRoom();
    const names = new Set([...DEFAULT_ROOMS, ...counts.keys(), ...online.keys()]);
    return [...names].sort().map((name) => ({
      name,
      online: online.get(name) ?? 0,
      messageCount: counts.get(name) ?? 0,
    }));
  }

  @Get(':room/messages')
  messagesOf(@Param() params: RoomParamDto, @Query() query: MessagesQueryDto) {
    return this.messages.history(params.room, query.after, query.limit ?? 50);
  }
}
