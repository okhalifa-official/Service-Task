// MongoDB persistence of chat messages; implements 2.6 (survives restarts) and the history side of 2.3 (recovery).
import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database.js';
import { buildHistoryQuery } from './history-query.js';
import { ChatMessage, MessageType } from './types.js';

interface MessageDoc {
  id: number;
  room: string;
  username: string;
  text: string;
  type: MessageType;
  createdAt: Date;
}

const NO_ID = { projection: { _id: 0 } } as const;

function toMessage(doc: MessageDoc): ChatMessage {
  return {
    id: doc.id,
    room: doc.room,
    username: doc.username,
    text: doc.text,
    type: doc.type,
    createdAt: doc.createdAt.toISOString(),
  };
}

@Injectable()
export class MessagesService {
  constructor(private readonly db: DatabaseService) {}

  private get messages() {
    return this.db.collection<MessageDoc>('messages');
  }

  async save(room: string, username: string, text: string, type: MessageType): Promise<ChatMessage> {
    const doc: MessageDoc = { id: await this.db.nextId('messages'), room, username, text, type, createdAt: new Date() };
    await this.messages.insertOne({ ...doc });
    return toMessage(doc);
  }

  /** Ascending messages of a room: newer than `afterId`, or the last `limit` (default 50). */
  async history(room: string, afterId?: number, limit?: number): Promise<ChatMessage[]> {
    const query = buildHistoryQuery(room, afterId, limit);
    let cursor = this.messages.find(query.filter, NO_ID).sort({ id: query.sort });
    if (query.limit !== undefined) cursor = cursor.limit(query.limit);
    const docs = await cursor.toArray();
    if (query.reverse) docs.reverse();
    return docs.map(toMessage);
  }

  /** Number of stored messages (user + system) per room. */
  async roomCounts(): Promise<Map<string, number>> {
    const rows = await this.messages
      .aggregate<{ _id: string; count: number }>([{ $group: { _id: '$room', count: { $sum: 1 } } }])
      .toArray();
    return new Map(rows.map((row) => [row._id, row.count]));
  }

  async countAll(): Promise<number> {
    return this.messages.countDocuments({});
  }

  /** Every username that ever wrote a user message, with the time of the last one (known-but-offline users). */
  async lastSeenByUser(): Promise<Array<{ username: string; lastSeen: Date }>> {
    const rows = await this.messages
      .aggregate<{ _id: string; lastSeen: Date }>([
        { $match: { type: 'user' } },
        { $group: { _id: '$username', lastSeen: { $max: '$createdAt' } } },
      ])
      .toArray();
    return rows.map((row) => ({ username: row._id, lastSeen: row.lastSeen }));
  }

  /** User messages since a date, oldest first; used to seed the stats windows at boot. */
  async userMessagesSince(since: Date): Promise<Array<{ room: string; username: string; createdAt: Date }>> {
    return this.messages
      .find({ type: 'user', createdAt: { $gte: since } }, { projection: { _id: 0, room: 1, username: 1, createdAt: 1 } })
      .sort({ createdAt: 1 })
      .toArray();
  }
}
