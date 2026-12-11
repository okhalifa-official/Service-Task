// Pure statistics math (messages/min, largest room, most active user); implements Part 2. Unit tested without a DB.
import { StatsSnapshot } from '../chat/types.js';

export const MINUTE_MS = 60_000;
export const ACTIVE_USER_WINDOW_MS = 10 * MINUTE_MS;

export interface ActivityRecord {
  at: number; // epoch ms of a USER message
  room: string;
  username: string;
}

export interface StatsInput {
  now: number;
  activity: ActivityRecord[];
  onlineByRoom: Map<string, number>; // distinct online users per room
  connectedUsers: number;
  connectedSockets: number;
  totalMessages: number;
  defaultRooms: string[];
}

export function computeStats(input: StatsInput): StatsSnapshot {
  const { now, activity, onlineByRoom } = input;

  const lastMinute = activity.filter((a) => a.at > now - MINUTE_MS);
  const lastTenMinutes = activity.filter((a) => a.at > now - ACTIVE_USER_WINDOW_MS);

  const perRoomMinute = countBy(lastMinute, (a) => a.room);
  const roomNames = new Set([...input.defaultRooms, ...onlineByRoom.keys(), ...perRoomMinute.keys()]);
  const rooms = [...roomNames]
    .map((name) => ({
      name,
      online: onlineByRoom.get(name) ?? 0,
      messagesLastMinute: perRoomMinute.get(name) ?? 0,
    }))
    .sort((a, b) => b.online - a.online || b.messagesLastMinute - a.messagesLastMinute || a.name.localeCompare(b.name));

  // Rooms are already sorted by the tie-break rules, so the largest room is the first one with people in it.
  const largest = rooms.find((room) => room.online > 0);

  // Most active user: most messages in 10 min; tie -> alphabetical for a stable answer.
  const perUser = [...countBy(lastTenMinutes, (a) => a.username)].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  );

  return {
    at: new Date(now).toISOString(),
    messagesPerMinute: lastMinute.length,
    largestRoom: largest ? { name: largest.name, online: largest.online } : null,
    mostActiveUser: perUser.length ? { username: perUser[0][0], messages: perUser[0][1] } : null,
    connectedUsers: input.connectedUsers,
    connectedSockets: input.connectedSockets,
    totalMessages: input.totalMessages,
    rooms,
  };
}

function countBy<T>(items: T[], key: (item: T) => string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return counts;
}
