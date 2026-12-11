'use client';

// Live statistics dashboard: opens an EventSource to /stats/stream, keeps a 5-minute ring buffer of
// snapshots, and renders stat tiles, a rooms table and an SVG chart. Serves Part 2 (SSE dashboard).
import { useEffect, useState } from 'react';
import { CHAT_URL } from '@/lib/chat-config';
import { readSession, removeSession, writeSession } from '@/lib/chat-storage';
import { statsSnapshotSchema, type StatsSnapshot } from '@/lib/chat-types';
import LineChart, { type ChartPoint } from './LineChart';

const KEY_STORAGE = 'chat:adminKey';
const WINDOW_MS = 5 * 60 * 1000;
const MAX_POINTS = 1500; // hard cap (snapshots arrive up to ~4 per second)

type StreamStatus = 'idle' | 'connecting' | 'live' | 'reconnecting' | 'error';

const STATUS_LABEL: Record<StreamStatus, string> = {
  idle: 'Not connected',
  connecting: 'Connecting...',
  live: 'Live',
  reconnecting: 'Reconnecting...',
  error: 'Connection closed',
};

const PILL_CLASS: Record<StreamStatus, string> = {
  idle: 'disconnected',
  connecting: 'connecting',
  live: 'connected',
  reconnecting: 'reconnecting',
  error: 'disconnected',
};

// Ring buffer: append the new point and drop everything older than 5 minutes (and anything past the cap).
function appendPoint(buffer: ChartPoint[], point: ChartPoint): ChartPoint[] {
  const cutoff = point.t - WINDOW_MS;
  const next = [...buffer.filter(p => p.t >= cutoff), point];
  return next.length > MAX_POINTS ? next.slice(next.length - MAX_POINTS) : next;
}

export default function Dashboard() {
  const [keyInput, setKeyInput] = useState('');
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [status, setStatus] = useState<StreamStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [latest, setLatest] = useState<StatsSnapshot | null>(null);
  const [points, setPoints] = useState<ChartPoint[]>([]);
  const [attempt, setAttempt] = useState(0); // bump to force a fresh EventSource with the same key

  // Restore the key typed earlier in this tab (read after mount to avoid a hydration mismatch).
  useEffect(() => {
    const stored = readSession(KEY_STORAGE);
    if (stored) {
      setKeyInput(stored);
      setActiveKey(stored);
    }
  }, []);

  // EventSource lifecycle: open when a key is set, close on key change / unmount.
  useEffect(() => {
    if (!activeKey) return;
    setStatus('connecting');
    setError(null);
    setLatest(null);
    setPoints([]);

    const source = new EventSource(`${CHAT_URL}/stats/stream?key=${encodeURIComponent(activeKey)}`);

    source.onopen = () => {
      setStatus('live');
      setError(null);
    };

    source.onmessage = (event: MessageEvent<unknown>) => {
      let json: unknown;
      try {
        json = typeof event.data === 'string' ? JSON.parse(event.data) : undefined;
      } catch (parseError: unknown) {
        console.warn('Ignored non-JSON stats event', parseError);
        return;
      }
      const parsed = statsSnapshotSchema.safeParse(json);
      if (!parsed.success) {
        console.warn('Ignored invalid stats snapshot', parsed.error.message);
        return;
      }
      const snapshot = parsed.data;
      const parsedTime = Date.parse(snapshot.at);
      const t = Number.isNaN(parsedTime) ? Date.now() : parsedTime;
      setStatus('live');
      setLatest(snapshot);
      setPoints(buffer => appendPoint(buffer, { t, messages: snapshot.messagesPerMinute, users: snapshot.connectedUsers }));
    };

    source.onerror = () => {
      if (source.readyState === EventSource.CLOSED) {
        // The browser gave up: typically HTTP 401 (wrong key) or the server is unreachable.
        setStatus('error');
        setError(`The stream was closed. Check the admin key (a wrong key returns 401) and that the chat service is running at ${CHAT_URL}.`);
      } else {
        setStatus('reconnecting'); // EventSource retries by itself
      }
    };

    return () => source.close();
  }, [activeKey, attempt]);

  function handleConnect(event: React.FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const key = keyInput.trim();
    if (!key) {
      setError('Enter the admin key.');
      return;
    }
    writeSession(KEY_STORAGE, key);
    setError(null);
    setActiveKey(key);
    setAttempt(n => n + 1);
  }

  function handleDisconnect(): void {
    removeSession(KEY_STORAGE);
    setActiveKey(null);
    setStatus('idle');
    setLatest(null);
    setPoints([]);
  }

  return <div className="stack">
    <section className="panel">
      <form className="key-form" onSubmit={handleConnect}>
        <label htmlFor="admin-key">Admin key
          <input id="admin-key" type="password" value={keyInput} onChange={event => setKeyInput(event.target.value)} autoComplete="off" />
        </label>
        <button type="submit">{activeKey ? 'Reconnect' : 'Connect'}</button>
        {activeKey && <button type="button" className="secondary" onClick={handleDisconnect}>Disconnect</button>}
        <span className={`pill pill-${PILL_CLASS[status]}`} role="status">
          {STATUS_LABEL[status]}
        </span>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
    </section>

    {latest && <>
      <div className="stat-grid">
        <div className="stat">
          <span>Messages / minute</span>
          <strong>{latest.messagesPerMinute}</strong>
          <small>user messages in the last 60 s</small>
        </div>
        <div className="stat">
          <span>Largest room</span>
          <strong>{latest.largestRoom ? `#${latest.largestRoom.name}` : '-'}</strong>
          <small>{latest.largestRoom ? `${latest.largestRoom.online} online` : 'no one online'}</small>
        </div>
        <div className="stat">
          <span>Most active user</span>
          <strong>{latest.mostActiveUser ? latest.mostActiveUser.username : '-'}</strong>
          <small>{latest.mostActiveUser ? `${latest.mostActiveUser.messages} messages in 10 min` : 'no recent messages'}</small>
        </div>
        <div className="stat">
          <span>Connected users</span>
          <strong>{latest.connectedUsers}</strong>
          <small>{latest.connectedSockets} sockets, {latest.totalMessages} messages stored</small>
        </div>
      </div>

      <section className="panel">
        <h2>Last 5 minutes</h2>
        <LineChart points={points} windowMs={WINDOW_MS} />
      </section>

      <section className="panel">
        <h2>Rooms</h2>
        {latest.rooms.length ? (
          <table className="table">
            <thead><tr><th>Room</th><th>Online</th><th>Messages (last minute)</th></tr></thead>
            <tbody>
              {latest.rooms.map(room => (
                <tr key={room.name}><td>#{room.name}</td><td>{room.online}</td><td>{room.messagesLastMinute}</td></tr>
              ))}
            </tbody>
          </table>
        ) : <p className="muted">No rooms yet.</p>}
        <p className="muted">Updated {new Date(latest.at).toLocaleTimeString()}</p>
      </section>
    </>}
  </div>;
}
