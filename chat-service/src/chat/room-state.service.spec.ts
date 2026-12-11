// Unit tests for the in-memory room/presence state (assignment 2.1 rooms, 2.2 typing, 2.5 presence).
import { RoomStateService } from './room-state.service.js';

const none = () => [];

describe('RoomStateService', () => {
  let state: RoomStateService;

  beforeEach(() => {
    state = new RoomStateService();
    state.clock = () => new Date('2026-01-01T10:00:00.000Z');
  });

  it('join puts the socket into a room', () => {
    state.join('s1', 'omar', 'general', false);
    expect(state.get('s1')).toEqual({ username: 'omar', room: 'general', isAdmin: false });
    expect(state.socketIdsInRoom('general')).toEqual(['s1']);
    expect(state.onlineByRoom().get('general')).toBe(1);
  });

  it('switching rooms moves the socket (leaveRoom first, then join)', () => {
    state.join('s1', 'omar', 'general', false);
    expect(state.leaveRoom('s1')).toEqual({ room: 'general', username: 'omar', wasTyping: false });
    state.join('s1', 'omar', 'random', false);
    expect(state.socketIdsInRoom('general')).toEqual([]);
    expect(state.socketIdsInRoom('random')).toEqual(['s1']);
    expect(state.onlineByRoom().has('general')).toBe(false);
  });

  it('leaveRoom keeps the user online but with room null, and reports typing', () => {
    state.join('s1', 'omar', 'general', false);
    state.setTyping('s1', true);
    expect(state.leaveRoom('s1')?.wasTyping).toBe(true);
    expect(state.isOnline('omar')).toBe(true);
    expect(state.presence(none).users[0].room).toBeNull();
    expect(state.leaveRoom('s1')).toBeNull(); // already out
  });

  it('removeSocket forgets the socket and clears typing', () => {
    state.join('s1', 'omar', 'general', false);
    state.setTyping('s1', true);
    expect(state.removeSocket('s1')).toMatchObject({ username: 'omar', room: 'general', wasTyping: true });
    expect(state.get('s1')).toBeUndefined();
    expect(state.isOnline('omar')).toBe(false);
    expect(state.removeSocket('s1')).toBeUndefined();
  });

  it('presence: online first, then name; offline users keep lastSeen', () => {
    state.seedKnownUsers([{ username: 'zed', lastSeen: new Date('2025-12-31T00:00:00.000Z') }]);
    state.join('s1', 'sara', 'general', false);
    state.join('s2', 'omar', 'help', true);
    state.join('s3', 'amy', 'random', false);
    state.clock = () => new Date('2026-01-01T10:05:00.000Z');
    state.removeSocket('s3'); // amy goes offline at 10:05

    const snapshot = state.presence(
      (u) => (u === 'sara' ? ['general'] : []),
      (u) => (u === 'amy' ? ['help', 'random'] : []),
    );
    expect(snapshot.users.map((u) => `${u.username}:${u.status}`)).toEqual([
      'omar:online',
      'sara:online',
      'amy:offline',
      'zed:offline',
    ]);
    expect(snapshot.online).toBe(2);
    expect(snapshot.users[0]).toMatchObject({ room: 'help', isAdmin: true, mutedIn: [], bannedIn: [] });
    expect(snapshot.users[1].mutedIn).toEqual(['general']);
    expect(snapshot.users[2].bannedIn).toEqual(['help', 'random']); // offline users keep their bans visible
    expect(snapshot.users[2].lastSeen).toBe('2026-01-01T10:05:00.000Z');
    expect(snapshot.users[3]).toMatchObject({ lastSeen: '2025-12-31T00:00:00.000Z', room: null });
  });

  it('multi-tab: the same username stays online until its last socket leaves', () => {
    state.join('tab1', 'omar', 'general', false);
    state.join('tab2', 'omar', 'help', false);
    expect(state.connectedUsers()).toBe(1);
    expect(state.connectedSockets()).toBe(2);
    expect(state.presence(none).users).toHaveLength(1);
    expect(state.presence(none).users[0].room).toBe('help'); // most recently joined tab

    state.removeSocket('tab2');
    expect(state.isOnline('omar')).toBe(true);
    expect(state.presence(none).users[0]).toMatchObject({ status: 'online', room: 'general' });

    state.removeSocket('tab1');
    expect(state.isOnline('omar')).toBe(false);
    expect(state.presence(none).users[0].status).toBe('offline');
    expect(state.presence(none).online).toBe(0);
  });

  it('counts distinct usernames per room (two tabs of one user = 1)', () => {
    state.join('a1', 'omar', 'general', false);
    state.join('a2', 'omar', 'general', false);
    state.join('b1', 'sara', 'general', false);
    expect(state.onlineByRoom().get('general')).toBe(2);
    expect(state.socketIdsOfUserInRoom('omar', 'general').sort()).toEqual(['a1', 'a2']);
  });

  it('typing flag: clearTyping reports whether it was set', () => {
    state.join('s1', 'omar', 'general', false);
    expect(state.clearTyping('s1')).toBe(false);
    state.setTyping('s1', true);
    expect(state.clearTyping('s1')).toBe(true);
    expect(state.clearTyping('s1')).toBe(false);
  });

  it('isAdminUser is true if any tab joined with the admin key', () => {
    state.join('t1', 'boss', 'general', false);
    state.join('t2', 'boss', 'general', true);
    expect(state.isAdminUser('boss')).toBe(true);
    expect(state.isAdminUser('nobody')).toBe(false);
  });
});
