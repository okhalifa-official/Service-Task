'use client';

// Main chat UI: composes the useChatSocket hook with the presentational components.
// Serves 2.1 rooms, 2.2 typing, 2.3 recovery demo, 2.4 rate-limit/muted notices, 2.5 presence, 2.7 moderation.
import { useMemo, useState } from 'react';
import JoinForm from './JoinForm';
import MessageList from './MessageList';
import PresenceList from './PresenceList';
import RoomPicker from './RoomPicker';
import StatusPill from './StatusPill';
import TypingIndicator from './TypingIndicator';
import { useChatSocket, type JoinParams } from './useChatSocket';
import { useRooms } from './useRooms';
import { MAX_MESSAGE_LENGTH, ROOM_PATTERN } from '@/lib/chat-types';

export default function ChatClient() {
  const chat = useChatSocket();
  const { rooms, error: roomsError, reload } = useRooms();
  const { session, status } = chat;
  const [draft, setDraft] = useState('');
  const [switchRoom, setSwitchRoom] = useState('general');
  const [switchError, setSwitchError] = useState<string | null>(null);

  const connected = status === 'connected';

  // GET /rooms is only fetched on demand, so take the live "online" numbers from the presence broadcast.
  const liveRooms = useMemo(() => {
    if (!chat.presence) return rooms;
    const online = new Map<string, number>();
    for (const user of chat.presence.users) {
      if (user.status === 'online' && user.room) online.set(user.room, (online.get(user.room) ?? 0) + 1);
    }
    const known = new Set(rooms.map(room => room.name));
    const extra = [...online.keys()].filter(name => !known.has(name)).map(name => ({ name, online: 0, messageCount: 0 }));
    return [...rooms, ...extra].map(room => ({ ...room, online: online.get(room.name) ?? 0 }));
  }, [rooms, chat.presence]);

  async function handleJoin(params: JoinParams): Promise<string | null> {
    const error = await chat.join(params);
    if (!error) {
      setSwitchRoom(params.room);
      void reload();
    }
    return error;
  }

  async function handleSwitch(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!session) return;
    setSwitchError(null);
    if (!ROOM_PATTERN.test(switchRoom)) {
      setSwitchError('Room: 2-30 characters, lowercase letters, digits or -');
      return;
    }
    const error = await chat.switchRoom(switchRoom);
    if (error) setSwitchError(error);
    else void reload();
  }

  async function handleSend(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    if (await chat.sendMessage(text)) setDraft('');
  }

  function handleDraftChange(value: string): void {
    setDraft(value);
    if (value.trim()) chat.notifyTyping();
    else chat.stopTyping();
  }

  return <>
    <div className="chat-toolbar">
      <StatusPill status={status} />
      {session && (
        <button type="button" className="secondary" onClick={chat.simulateDisconnect} disabled={!connected || chat.simulating}>
          Simulate disconnect (5 s)
        </button>
      )}
    </div>

    {chat.notice && (
      <p className={`banner banner-${chat.notice.kind}`} role={chat.notice.kind === 'error' ? 'alert' : 'status'}>
        <span>{chat.notice.text}</span>
        <button type="button" className="secondary" onClick={chat.dismissNotice} aria-label="Dismiss notice">Dismiss</button>
      </p>
    )}

    {!session ? (
      <JoinForm rooms={liveRooms} roomsError={roomsError} connected={connected} joining={chat.joining} onJoin={handleJoin} />
    ) : (
      <div className="chat-layout">
        <section className="panel chat-panel" aria-label={`Room ${session.room}`}>
          <div className="chat-head">
            <h2>#{session.room}</h2>
            <span className="muted">
              Signed in as <strong>{session.username}</strong>
              {session.isAdmin && <span className="badge badge-admin">Admin</span>}
              {session.muted && <span className="badge badge-muted">Muted</span>}
            </span>
          </div>
          <form className="room-switch" onSubmit={handleSwitch}>
            <RoomPicker rooms={liveRooms} value={switchRoom} onChange={setSwitchRoom} idPrefix="switch" />
            <button type="submit" className="secondary" disabled={!connected || chat.joining || switchRoom === session.room}>Switch room</button>
          </form>
          {switchError && <p className="error" role="alert">{switchError}</p>}

          <MessageList messages={chat.messages} username={session.username} />
          <TypingIndicator users={chat.typingUsers} />

          <form className="composer" onSubmit={handleSend}>
            <label htmlFor="chat-input" className="sr-only">Message</label>
            <input
              id="chat-input"
              value={draft}
              onChange={event => handleDraftChange(event.target.value)}
              placeholder={session.muted ? 'You are muted in this room' : 'Type a message...'}
              maxLength={MAX_MESSAGE_LENGTH}
              autoComplete="off"
              disabled={session.muted || !connected}
            />
            <button type="submit" disabled={session.muted || !connected || !draft.trim()}>Send</button>
          </form>
        </section>
        <PresenceList presence={chat.presence} me={session} onKick={chat.kick} onMute={chat.mute} onUnban={chat.unban} />
      </div>
    )}
  </>;
}
