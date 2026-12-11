'use client';

// Room selector: a dropdown of rooms from GET /rooms plus a "custom room" text input. Serves 2.1 (rooms).
import { useState } from 'react';
import type { RoomSummary } from '@/lib/chat-types';

const CUSTOM = '__custom__';

interface RoomPickerProps {
  rooms: RoomSummary[];
  value: string;
  onChange: (room: string) => void;
  idPrefix: string;
}

export default function RoomPicker({ rooms, value, onChange, idPrefix }: RoomPickerProps) {
  const [custom, setCustom] = useState(false);

  return <>
    <label htmlFor={`${idPrefix}-room`}>Room
      <select
        id={`${idPrefix}-room`}
        value={custom ? CUSTOM : value}
        onChange={event => {
          if (event.target.value === CUSTOM) {
            setCustom(true);
            onChange('');
          } else {
            setCustom(false);
            onChange(event.target.value);
          }
        }}
      >
        {rooms.map(room => <option key={room.name} value={room.name}>#{room.name} ({room.online} online)</option>)}
        <option value={CUSTOM}>Custom room...</option>
      </select>
    </label>
    {custom && (
      <label htmlFor={`${idPrefix}-custom-room`}>Custom room name
        <input
          id={`${idPrefix}-custom-room`}
          value={value}
          onChange={event => onChange(event.target.value.toLowerCase())}
          placeholder="e.g. project-x"
          maxLength={30}
          autoComplete="off"
        />
      </label>
    )}
  </>;
}
