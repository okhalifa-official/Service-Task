// Socket.IO gateway: join/rooms, typing, rate-limited sendMessage, presence, admin kick/mute. Implements 2.1-2.7.
// Thin on purpose: validation lives in validation.ts, in-memory state in RoomStateService, storage in the services.
import { Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { keyMatches } from '../common/admin-key.js';
import { StatsService } from '../stats/stats.service.js';
import { MessagesService } from './messages.service.js';
import { ModerationService } from './moderation.service.js';
import { RateLimiter } from './rate-limiter.js';
import { RoomStateService } from './room-state.service.js';
import { Ack, AckError, ChatMessage, SYSTEM_USERNAME, fail } from './types.js';
import { asObject, cleanText, isRoom, isUsername } from './validation.js';

/** Socket.IO room name for a chat room (prefix avoids clashing with the per-socket private rooms). */
const roomKey = (room: string) => `room:${room}`;

// No port argument: the gateway attaches to the SAME HTTP server as REST and SSE.
// CORS for Socket.IO is set in main.ts (CorsIoAdapter), from the same FRONTEND_ORIGIN list.
@WebSocketGateway()
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect, OnApplicationBootstrap {
  @WebSocketServer() server!: Server;
  private readonly logger = new Logger(ChatGateway.name);

  constructor(
    private readonly state: RoomStateService,
    private readonly limiter: RateLimiter,
    private readonly messages: MessagesService,
    private readonly moderation: ModerationService,
    private readonly stats: StatsService,
    private readonly config: ConfigService,
  ) {}

  /** People who chatted before this restart appear in the presence list as offline (2.5). */
  async onApplicationBootstrap() {
    this.state.seedKnownUsers(await this.messages.lastSeenByUser());
    // Banned/muted users may never have chatted; they must stay "known" so an admin can unban/unmute after a restart.
    const now = new Date();
    this.state.seedKnownUsers(this.moderation.moderatedUsernames().map((username) => ({ username, lastSeen: now })));
  }

  handleConnection(client: Socket) {
    this.logger.debug(`socket connected: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    const info = this.state.removeSocket(client.id);
    if (!info) return; // never joined, nothing to announce
    if (info.room && info.wasTyping) this.emitTyping(info.room, info.username, false);
    this.broadcastPresence();
  }

  // ---------- 2.1 rooms + 2.3 recovery ----------
  @SubscribeMessage('join')
  async join(@ConnectedSocket() client: Socket, @MessageBody() body: unknown) {
    return this.safely(async (): Promise<Ack> => {
      const { room, username, adminKey, lastMessageId } = asObject(body);
      if (!isUsername(username)) return fail('INVALID', 'username must be 2-20 chars: letters, digits, _ or -');
      if (username.toLowerCase() === SYSTEM_USERNAME) return fail('INVALID', `username "${SYSTEM_USERNAME}" is reserved for system notices`);
      if (!isRoom(room)) return fail('INVALID', 'room must be 2-30 chars: lowercase letters, digits or -');
      if (this.moderation.isBanned(room, username)) return fail('BANNED', `You are banned from #${room}`);

      const isAdmin = keyMatches(adminKey, this.config.get<string>('ADMIN_KEY'));

      // One room per socket: leave the previous room first (2.1). A different username = start a new identity.
      const existing = this.state.get(client.id);
      if (existing && existing.username !== username) this.detach(client);
      else this.leaveRoom(client);

      this.state.join(client.id, username, room, isAdmin);
      await client.join(roomKey(room)); // join BEFORE reading history so no message can fall in a gap

      // 2.3: a numeric lastMessageId means "send me everything I missed"; otherwise the last 50.
      const recovered = Number.isInteger(lastMessageId) && (lastMessageId as number) >= 0;
      const history = await this.messages.history(room, recovered ? (lastMessageId as number) : undefined);

      this.broadcastPresence();
      return { ok: true, room, username, isAdmin, muted: this.moderation.isMuted(room, username), history, recovered };
    });
  }

  // ---------- 2.4 rate limiting + 2.6 persistence ----------
  @SubscribeMessage('sendMessage')
  async sendMessage(@ConnectedSocket() client: Socket, @MessageBody() body: unknown) {
    return this.safely(async (): Promise<Ack> => {
      const info = this.state.get(client.id);
      if (!info || !info.room) return fail('NOT_JOINED', 'Join a room first');

      const text = cleanText(asObject(body).text);
      if (!text) return fail('INVALID', 'text must be 1-500 characters');
      if (this.moderation.isMuted(info.room, info.username)) return fail('MUTED', 'You are muted in this room');

      const verdict = this.limiter.tryConsume(info.username);
      if (!verdict.allowed) {
        return fail('RATE_LIMITED', 'Too many messages, slow down', { retryAfterMs: verdict.retryAfterMs });
      }

      const message = await this.publish(info.room, info.username, text, 'user');
      if (this.state.clearTyping(client.id)) this.emitTyping(info.room, info.username, false);
      return { ok: true, message };
    });
  }

  // ---------- 2.2 typing indicator ----------
  @SubscribeMessage('typing')
  typing(@ConnectedSocket() client: Socket, @MessageBody() body: unknown) {
    const info = this.state.get(client.id);
    if (!info || !info.room) return;
    const isTyping = asObject(body).isTyping === true;
    this.state.setTyping(client.id, isTyping);
    // socket.to(...) = everyone in the room EXCEPT the sender.
    client.to(roomKey(info.room)).emit('typing', { room: info.room, username: info.username, isTyping });
  }

  // ---------- 2.7 admin: kick, unban, mute ----------
  @SubscribeMessage('kick')
  async kick(@ConnectedSocket() client: Socket, @MessageBody() body: unknown) {
    return this.safely(async (): Promise<Ack> => {
      const target = this.adminTarget(client, body);
      if (target.error) return target.error;
      const { admin, room, username } = target;

      await this.moderation.ban(room, username, admin);
      for (const id of this.state.socketIdsOfUserInRoom(username, room)) {
        const socket = this.server.sockets.sockets.get(id);
        if (!socket) continue;
        this.leaveRoom(socket);
        socket.emit('kicked', { room, by: admin });
      }
      await this.publish(room, SYSTEM_USERNAME, `${username} was kicked by ${admin}`, 'system');
      this.broadcastPresence();
      return { ok: true };
    });
  }

  @SubscribeMessage('unban')
  async unban(@ConnectedSocket() client: Socket, @MessageBody() body: unknown) {
    return this.safely(async (): Promise<Ack> => {
      const target = this.adminTarget(client, body, { allowSelf: true });
      if (target.error) return target.error;
      const { admin, room, username } = target;

      if (!(await this.moderation.unban(room, username))) return fail('NOT_FOUND', `${username} is not banned`);
      await this.publish(room, SYSTEM_USERNAME, `${username} was unbanned by ${admin}`, 'system');
      this.broadcastPresence();
      return { ok: true };
    });
  }

  @SubscribeMessage('mute')
  async mute(@ConnectedSocket() client: Socket, @MessageBody() body: unknown) {
    return this.safely(async (): Promise<Ack> => {
      const target = this.adminTarget(client, body);
      if (target.error) return target.error;
      const { admin, room, username } = target;

      const muted = asObject(body).muted;
      if (typeof muted !== 'boolean') return fail('INVALID', 'muted must be true or false');

      await this.moderation.setMuted(room, username, muted, admin);
      this.server.to(roomKey(room)).emit('muted', { room, username, muted, by: admin });
      await this.publish(room, SYSTEM_USERNAME, `${username} was ${muted ? 'muted' : 'unmuted'} by ${admin}`, 'system');
      this.broadcastPresence();
      return { ok: true };
    });
  }

  // ---------- helpers ----------

  /** Persist a message, send it to everyone in the room and count it in the stats. */
  private async publish(room: string, username: string, text: string, type: 'user' | 'system'): Promise<ChatMessage> {
    const message = await this.messages.save(room, username, text, type); // persist first (2.6)
    this.server.to(roomKey(room)).emit('message', message);
    this.stats.recordMessage(message);
    return message;
  }

  /** 2.5: everybody gets the full presence list whenever someone joins, switches, leaves, is kicked or muted. */
  private broadcastPresence() {
    this.server.emit(
      'presence',
      this.state.presence(
        (username) => this.moderation.mutedRooms(username),
        (username) => this.moderation.bannedRooms(username),
      ),
    );
    this.stats.notifyChange();
  }

  private emitTyping(room: string, username: string, isTyping: boolean) {
    this.server.to(roomKey(room)).emit('typing', { room, username, isTyping });
  }

  /** Leave the current chat room but stay connected; tells the room the user stopped typing. */
  private leaveRoom(client: Socket) {
    const left = this.state.leaveRoom(client.id);
    if (!left) return;
    void client.leave(roomKey(left.room));
    if (left.wasTyping) this.emitTyping(left.room, left.username, false);
  }

  /** Forget this socket's identity entirely (used when the same connection joins under a new username). */
  private detach(client: Socket) {
    this.leaveRoom(client);
    this.state.removeSocket(client.id);
  }

  /** Common checks for kick/unban/mute: caller joined + admin, target username valid, not self/admin, known. */
  private adminTarget(
    client: Socket,
    body: unknown,
    options: { allowSelf?: boolean } = {},
  ): { error: AckError } | { error?: undefined; admin: string; room: string; username: string } {
    const me = this.state.get(client.id);
    if (!me || !me.room) return { error: fail('NOT_JOINED', 'Join a room first') };
    if (!me.isAdmin) return { error: fail('FORBIDDEN', 'Admin only') };

    const username = asObject(body).username;
    if (!isUsername(username)) return { error: fail('INVALID', 'username is invalid') };
    if (!options.allowSelf && (username === me.username || this.state.isAdminUser(username))) {
      return { error: fail('FORBIDDEN', 'You cannot moderate yourself or another admin') };
    }
    if (!this.state.isKnown(username)) return { error: fail('NOT_FOUND', `Unknown user ${username}`) };
    return { admin: me.username, room: me.room, username };
  }

  /** A failed database call must still answer the client's ack instead of leaving it hanging. */
  private async safely(run: () => Promise<Ack>): Promise<Ack> {
    try {
      return await run();
    } catch (error) {
      this.logger.error(error instanceof Error ? error.stack : String(error));
      return fail('INVALID', 'Internal server error');
    }
  }
}
