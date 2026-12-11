'use client';

// Join form shown before entering a room: username, room (list or custom) and optional admin key.
// Validated with the Zod joinFormSchema. Serves 2.1 (rooms) and 2.7 (admin key to become admin).
import { useState } from 'react';
import { z } from 'zod';
import { joinFormSchema, type RoomSummary } from '@/lib/chat-types';
import RoomPicker from './RoomPicker';
import type { JoinParams } from './useChatSocket';

interface JoinFormProps {
  rooms: RoomSummary[];
  roomsError: string | null;
  connected: boolean;
  joining: boolean;
  onJoin: (params: JoinParams) => Promise<string | null>;
}

export default function JoinForm({ rooms, roomsError, connected, joining, onJoin }: JoinFormProps) {
  const [username, setUsername] = useState('');
  const [room, setRoom] = useState('general');
  const [adminKey, setAdminKey] = useState('');
  const [errors, setErrors] = useState<{ username?: string[]; room?: string[] }>({});
  const [serverError, setServerError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setServerError(null);
    const parsed = joinFormSchema.safeParse({ username: username.trim(), room, adminKey: adminKey.trim() });
    if (!parsed.success) {
      setErrors(z.flattenError(parsed.error).fieldErrors);
      return;
    }
    setErrors({});
    const error = await onJoin(parsed.data);
    if (error) setServerError(error);
  }

  return (
    <section className="panel join-panel">
      <h2>Join a room</h2>
      <form onSubmit={handleSubmit} noValidate>
        <label htmlFor="join-username">Username
          <input
            id="join-username"
            value={username}
            onChange={event => setUsername(event.target.value)}
            placeholder="e.g. omar_k"
            maxLength={20}
            autoComplete="off"
          />
          {errors.username && <small className="field-error">{errors.username[0]}</small>}
        </label>
        <RoomPicker rooms={rooms} value={room} onChange={setRoom} idPrefix="join" />
        {errors.room && <small className="field-error">{errors.room[0]}</small>}
        {roomsError && <small className="muted">{roomsError}</small>}
        <label htmlFor="join-admin-key">Admin key (optional)
          <input
            id="join-admin-key"
            type="password"
            value={adminKey}
            onChange={event => setAdminKey(event.target.value)}
            autoComplete="off"
          />
        </label>
        <button type="submit" disabled={!connected || joining}>{joining ? 'Joining...' : 'Join room'}</button>
        {!connected && <small className="muted">Waiting for a connection to the chat server...</small>}
        {serverError && <p className="error" role="alert">{serverError}</p>}
      </form>
    </section>
  );
}
