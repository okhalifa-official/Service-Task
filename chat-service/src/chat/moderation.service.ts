// Bans (kick) and mutes stored in MongoDB with an in-memory cache loaded at boot; implements 2.7 admin kick + mute.
import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { DatabaseService } from '../database.js';

interface ModerationDoc {
  room: string;
  username: string;
  by: string;
  createdAt: Date;
}

@Injectable()
export class ModerationService implements OnApplicationBootstrap {
  private readonly bans = new Map<string, Set<string>>(); // room -> banned usernames
  private readonly mutes = new Map<string, Set<string>>(); // room -> muted usernames

  constructor(private readonly db: DatabaseService) {}

  /** Runs after every onModuleInit, so the database connection is guaranteed to be ready. */
  async onApplicationBootstrap() {
    for (const doc of await this.db.collection<ModerationDoc>('bans').find({}).toArray()) this.cache(this.bans, doc);
    for (const doc of await this.db.collection<ModerationDoc>('mutes').find({}).toArray()) this.cache(this.mutes, doc);
  }

  isBanned(room: string, username: string): boolean {
    return this.bans.get(room)?.has(username) ?? false;
  }

  isMuted(room: string, username: string): boolean {
    return this.mutes.get(room)?.has(username) ?? false;
  }

  /** Rooms where this user is muted (shown in the presence list). */
  mutedRooms(username: string): string[] {
    return [...this.mutes].filter(([, names]) => names.has(username)).map(([room]) => room).sort();
  }

  /** Rooms where this user is banned (lets admins show an Unban button even while the user is offline). */
  bannedRooms(username: string): string[] {
    return [...this.bans].filter(([, names]) => names.has(username)).map(([room]) => room).sort();
  }

  /** Every username that has a ban or a mute (so admins can still unban/unmute them after a restart). */
  moderatedUsernames(): string[] {
    const names = new Set<string>();
    for (const set of [...this.bans.values(), ...this.mutes.values()]) for (const name of set) names.add(name);
    return [...names];
  }

  async ban(room: string, username: string, by: string): Promise<void> {
    await this.db
      .collection<ModerationDoc>('bans')
      .updateOne({ room, username }, { $setOnInsert: { room, username, by, createdAt: new Date() } }, { upsert: true });
    this.cache(this.bans, { room, username });
  }

  /** Returns false when the user was not banned. */
  async unban(room: string, username: string): Promise<boolean> {
    const result = await this.db.collection<ModerationDoc>('bans').deleteOne({ room, username });
    this.bans.get(room)?.delete(username);
    return result.deletedCount > 0;
  }

  async setMuted(room: string, username: string, muted: boolean, by: string): Promise<void> {
    const mutes = this.db.collection<ModerationDoc>('mutes');
    if (muted) {
      await mutes.updateOne({ room, username }, { $setOnInsert: { room, username, by, createdAt: new Date() } }, { upsert: true });
      this.cache(this.mutes, { room, username });
    } else {
      await mutes.deleteOne({ room, username });
      this.mutes.get(room)?.delete(username);
    }
  }

  private cache(map: Map<string, Set<string>>, doc: { room: string; username: string }) {
    let set = map.get(doc.room);
    if (!set) map.set(doc.room, (set = new Set()));
    set.add(doc.username);
  }
}
