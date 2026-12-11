// Loads the list of rooms from GET /rooms (validated with Zod) for the room picker. Serves 2.1 rooms.
import { useCallback, useEffect, useState } from 'react';
import { CHAT_URL } from '@/lib/chat-config';
import { DEFAULT_ROOMS, roomsListSchema, type RoomSummary } from '@/lib/chat-types';

const FALLBACK_ROOMS: RoomSummary[] = DEFAULT_ROOMS.map(name => ({ name, online: 0, messageCount: 0 }));

export function useRooms() {
  const [rooms, setRooms] = useState<RoomSummary[]>(FALLBACK_ROOMS);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async (): Promise<void> => {
    try {
      const response = await fetch(`${CHAT_URL}/rooms`, { cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body: unknown = await response.json();
      const parsed = roomsListSchema.safeParse(body);
      if (!parsed.success) throw new Error('unexpected response');
      setRooms(parsed.data.length ? parsed.data : FALLBACK_ROOMS);
      setError(null);
    } catch (error: unknown) {
      console.warn('Could not load rooms', error);
      setError(`Could not load the room list from ${CHAT_URL}. You can still type a room name.`);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { rooms, error, reload };
}
