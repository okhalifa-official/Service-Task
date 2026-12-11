// MongoDB connection (chat_db), indexes and numeric ids; backs 2.6 (message persistence) and 2.7 (bans/mutes).
import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Collection, Db, Document, MongoClient } from 'mongodb';

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private client?: MongoClient;
  private database?: Db;

  constructor(private readonly config: ConfigService) {}

  async onModuleInit() {
    const uri = this.config.get<string>('MONGODB_URI');
    const dbName = this.config.get<string>('MONGODB_DB_NAME');

    // Only the password placeholder is rejected, so local URIs like mongodb://127.0.0.1:27017 work too.
    if (!uri || !dbName || uri.includes('<db_password>')) {
      throw new Error('Set MONGODB_URI (with real credentials) and MONGODB_DB_NAME in this service .env');
    }

    this.client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
    try {
      await this.client.connect();
      this.database = this.client.db(dbName);
      await this.database.command({ ping: 1 });

      const messages = this.collection('messages');
      await messages.createIndex({ id: 1 }, { unique: true });
      await messages.createIndex({ room: 1, id: 1 });
      await messages.createIndex({ createdAt: 1 });
      await this.collection('bans').createIndex({ room: 1, username: 1 }, { unique: true });
      await this.collection('mutes').createIndex({ room: 1, username: 1 }, { unique: true });

      // Keep the id counter in step with any existing messages.
      const last = await messages.findOne({}, { sort: { id: -1 } });
      await this.collection<{ _id: string; value: number }>('counters').updateOne(
        { _id: 'messages' },
        { $max: { value: typeof last?.id === 'number' ? last.id : 0 } },
        { upsert: true },
      );
      console.log(`Connected to MongoDB database: ${dbName}`);
    } catch (error) {
      await this.client.close();
      throw error;
    }
  }

  collection<T extends Document = Document>(name: string): Collection<T> {
    if (!this.database) throw new Error('MongoDB connection is not ready');
    return this.database.collection<T>(name);
  }

  /** Atomic global counter: every message gets a unique, increasing integer id. */
  async nextId(name: string): Promise<number> {
    const counter = await this.collection<{ _id: string; value: number }>('counters').findOneAndUpdate(
      { _id: name },
      { $inc: { value: 1 } },
      { upsert: true, returnDocument: 'after' },
    );
    if (!counter) throw new Error('Could not generate ID');
    return counter.value;
  }

  async onModuleDestroy() {
    await this.client?.close();
  }
}
