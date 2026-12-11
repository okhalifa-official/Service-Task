// In-memory who-is-where state: sockets, rooms, per-user presence and typing. Implements 2.1, 2.2 and 2.5. Pure, no I/O.
import { Injectable } from '@nestjs/common';
import { PresenceSnapshot, PresenceUser } from './types.js';

export interface SocketInfo {
  username: string;
  room: string | null; // null = connected and joined once, but currently not in a room (e.g. kicked)
  isAdmin: boolean;
}

@Injectable()
export class RoomStateService {
  /** Replaceable clock (tests set a fixed one). */
  clock: () => Date = () => new Date();

  private readonly sockets = new Map<string, SocketInfo>(); // socketId -> info
  private readonly roomSockets = new Map<string, Set<string>>(); // room -> socketIds
  private readonly userSockets = new Map<string, Set<string>>(); // username -> socketIds (several tabs)
  private readonly lastSeen = new Map<string, Date>(); // every user ever seen -> last time
  private readonly typing = new Set<string>(); // socketIds currently typing

  /** Users found in MongoDB at boot are known but offline. */
  seedKnownUsers(entries: Array<{ username: string; lastSeen: Date }>): void {
    for (const { username, lastSeen } of entries) {
      const current = this.lastSeen.get(username);
      if (!current || current < lastSeen) this.lastSeen.set(username, lastSeen);
    }
  }

  /** Put a socket into a room. The caller must call leaveRoom() first when switching rooms. */
  join(socketId: string, username: string, room: string, isAdmin: boolean): void {
    this.sockets.set(socketId, { username, room, isAdmin });
    this.add(this.roomSockets, room, socketId);

    // Delete + add moves this socket to the end, so "last element" = most recently joined tab.
    this.userSockets.get(username)?.delete(socketId);
    this.add(this.userSockets, username, socketId);
    this.lastSeen.set(username, this.clock());
  }

  /** Take a socket out of its current room but keep it connected. Returns what it left, if anything. */
  leaveRoom(socketId: string): { room: string; username: string; wasTyping: boolean } | null {
    const info = this.sockets.get(socketId);
    if (!info || info.room === null) return null;
    const room = info.room;
    this.remove(this.roomSockets, room, socketId);
    info.room = null;
    const wasTyping = this.typing.delete(socketId);
    return { room, username: info.username, wasTyping };
  }

  /** Forget a socket completely (disconnect). */
  removeSocket(socketId: string): (SocketInfo & { wasTyping: boolean }) | undefined {
    const info = this.sockets.get(socketId);
    if (!info) return undefined;
    if (info.room !== null) this.remove(this.roomSockets, info.room, socketId);
    this.remove(this.userSockets, info.username, socketId);
    this.sockets.delete(socketId);
    this.lastSeen.set(info.username, this.clock());
    return { ...info, wasTyping: this.typing.delete(socketId) };
  }

  get(socketId: string): SocketInfo | undefined {
    return this.sockets.get(socketId);
  }

  setTyping(socketId: string, isTyping: boolean): void {
    if (isTyping) this.typing.add(socketId);
    else this.typing.delete(socketId);
  }

  /** Clears the typing flag and tells whether it was set (so the caller knows to broadcast isTyping:false). */
  clearTyping(socketId: string): boolean {
    return this.typing.delete(socketId);
  }

  socketIdsInRoom(room: string): string[] {
    return [...(this.roomSockets.get(room) ?? [])];
  }

  socketIdsOfUserInRoom(username: string, room: string): string[] {
    return [...(this.userSockets.get(username) ?? [])].filter((id) => this.sockets.get(id)?.room === room);
  }

  isOnline(username: string): boolean {
    return (this.userSockets.get(username)?.size ?? 0) > 0;
  }

  isKnown(username: string): boolean {
    return this.lastSeen.has(username);
  }

  isAdminUser(username: string): boolean {
    return [...(this.userSockets.get(username) ?? [])].some((id) => this.sockets.get(id)?.isAdmin);
  }

  /** Distinct usernames in each room that has at least one member. */
  onlineByRoom(): Map<string, number> {
    const counts = new Map<string, number>();
    for (const [room, ids] of this.roomSockets) {
      const names = new Set([...ids].map((id) => this.sockets.get(id)!.username));
      if (names.size > 0) counts.set(room, names.size);
    }
    return counts;
  }

  connectedUsers(): number {
    return [...this.userSockets.values()].filter((ids) => ids.size > 0).length;
  }

  connectedSockets(): number {
    return this.sockets.size;
  }

  /** Everything the `presence` event carries. `mutedIn` / `bannedIn` come from the moderation service. */
  presence(
    mutedIn: (username: string) => string[],
    bannedIn: (username: string) => string[] = () => [],
  ): PresenceSnapshot {
    const now = this.clock();
    const users: PresenceUser[] = [];

    for (const [username, seen] of this.lastSeen) {
      const ids = [...(this.userSockets.get(username) ?? [])];
      const online = ids.length > 0;
      // Show the room of the most recently joined tab that is actually in a room.
      const room = [...ids].reverse().map((id) => this.sockets.get(id)!.room).find((r) => r !== null) ?? null;
      users.push({
        username,
        status: online ? 'online' : 'offline',
        room,
        isAdmin: this.isAdminUser(username),
        mutedIn: mutedIn(username),
        bannedIn: bannedIn(username),
        lastSeen: (online ? now : seen).toISOString(),
      });
    }

    users.sort((a, b) => {
      if (a.status !== b.status) return a.status === 'online' ? -1 : 1;
      return a.username.localeCompare(b.username);
    });
    return { users, online: users.filter((u) => u.status === 'online').length, at: now.toISOString() };
  }

  private add(map: Map<string, Set<string>>, key: string, value: string) {
    let set = map.get(key);
    if (!set) map.set(key, (set = new Set()));
    set.add(value);
  }

  private remove(map: Map<string, Set<string>>, key: string, value: string) {
    const set = map.get(key);
    if (!set) return;
    set.delete(value);
    if (set.size === 0) map.delete(key);
  }
}
