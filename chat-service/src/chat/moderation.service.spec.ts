import { describe, expect, it } from 'vitest';
import { DatabaseService } from '../database.js';
import { ModerationService } from './moderation.service.js';

/** Minimal in-memory stand-in for the two collections ModerationService touches. */
function fakeDb(): DatabaseService {
  const collection = () => ({
    updateOne: async () => ({}),
    deleteOne: async () => ({ deletedCount: 1 }),
    find: () => ({ toArray: async () => [] }),
  });
  return { collection } as unknown as DatabaseService;
}

describe('ModerationService bans and mutes', () => {
  it('bannedRooms lists every room a user is banned in (sorted) and drops it after unban', async () => {
    const moderation = new ModerationService(fakeDb());
    await moderation.ban('random', 'bob', 'teacher');
    await moderation.ban('general', 'bob', 'teacher');
    await moderation.ban('general', 'amy', 'teacher');

    expect(moderation.bannedRooms('bob')).toEqual(['general', 'random']);
    expect(moderation.bannedRooms('amy')).toEqual(['general']);
    expect(moderation.bannedRooms('nobody')).toEqual([]);

    await moderation.unban('general', 'bob');
    expect(moderation.bannedRooms('bob')).toEqual(['random']);
    expect(moderation.isBanned('general', 'bob')).toBe(false);
  });

  it('mutedRooms is independent from bannedRooms', async () => {
    const moderation = new ModerationService(fakeDb());
    await moderation.setMuted('help', 'bob', true, 'teacher');
    expect(moderation.mutedRooms('bob')).toEqual(['help']);
    expect(moderation.bannedRooms('bob')).toEqual([]);
  });
});
