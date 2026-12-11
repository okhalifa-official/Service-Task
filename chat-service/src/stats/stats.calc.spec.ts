// Unit tests for the statistics math (Part 2): messages/min window, largest room tie-break, most active user.
import { ActivityRecord, StatsInput, computeStats } from './stats.calc.js';

const NOW = Date.parse('2026-01-01T12:00:00.000Z');
const ago = (seconds: number) => NOW - seconds * 1000;
const msg = (secondsAgo: number, room: string, username: string): ActivityRecord => ({
  at: ago(secondsAgo),
  room,
  username,
});

function input(overrides: Partial<StatsInput> = {}): StatsInput {
  return {
    now: NOW,
    activity: [],
    onlineByRoom: new Map(),
    connectedUsers: 0,
    connectedSockets: 0,
    totalMessages: 0,
    defaultRooms: ['general', 'random', 'help'],
    ...overrides,
  };
}

describe('computeStats', () => {
  it('empty state: zeros, nulls and the default rooms', () => {
    const stats = computeStats(input());
    expect(stats).toMatchObject({ messagesPerMinute: 0, largestRoom: null, mostActiveUser: null, connectedUsers: 0 });
    expect(stats.rooms.map((r) => r.name).sort()).toEqual(['general', 'help', 'random']);
    expect(stats.at).toBe('2026-01-01T12:00:00.000Z');
  });

  it('messagesPerMinute only counts messages from the last 60 seconds', () => {
    const stats = computeStats(
      input({ activity: [msg(5, 'general', 'a'), msg(59, 'general', 'a'), msg(60, 'general', 'a'), msg(120, 'general', 'b')] }),
    );
    expect(stats.messagesPerMinute).toBe(2); // 60 s ago is already outside the window
    expect(stats.rooms.find((r) => r.name === 'general')?.messagesLastMinute).toBe(2);
  });

  it('largest room = most online users', () => {
    const stats = computeStats(input({ onlineByRoom: new Map([['general', 1], ['help', 3], ['random', 2]]) }));
    expect(stats.largestRoom).toEqual({ name: 'help', online: 3 });
  });

  it('largest room tie -> more messages in the last minute, then name', () => {
    const online = new Map([['general', 2], ['random', 2], ['alpha', 2]]);
    let stats = computeStats(input({ onlineByRoom: online, activity: [msg(10, 'random', 'a')] }));
    expect(stats.largestRoom?.name).toBe('random'); // more messages wins
    stats = computeStats(input({ onlineByRoom: online }));
    expect(stats.largestRoom?.name).toBe('alpha'); // still tied -> alphabetical
  });

  it('largest room is null when nobody is online, even if rooms have messages', () => {
    const stats = computeStats(input({ activity: [msg(5, 'general', 'a')] }));
    expect(stats.largestRoom).toBeNull();
  });

  it('most active user uses a 10 minute window', () => {
    const stats = computeStats(
      input({
        activity: [
          msg(900, 'general', 'old'), msg(901, 'general', 'old'), msg(902, 'general', 'old'), // > 10 min ago, ignored
          msg(500, 'general', 'sara'),
          msg(100, 'random', 'omar'),
          msg(50, 'random', 'omar'),
        ],
      }),
    );
    expect(stats.mostActiveUser).toEqual({ username: 'omar', messages: 2 });
  });

  it('most active user tie -> alphabetical', () => {
    const stats = computeStats(input({ activity: [msg(5, 'general', 'zoe'), msg(6, 'general', 'amy')] }));
    expect(stats.mostActiveUser).toEqual({ username: 'amy', messages: 1 });
  });

  it('passes connected counts and totals through, and lists extra rooms', () => {
    const stats = computeStats(
      input({ connectedUsers: 2, connectedSockets: 3, totalMessages: 99, onlineByRoom: new Map([['project-x', 2]]) }),
    );
    expect(stats).toMatchObject({ connectedUsers: 2, connectedSockets: 3, totalMessages: 99 });
    expect(stats.rooms[0]).toEqual({ name: 'project-x', online: 2, messagesLastMinute: 0 });
    expect(stats.rooms).toHaveLength(4);
  });
});
