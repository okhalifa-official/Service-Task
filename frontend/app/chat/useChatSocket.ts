// Hook that owns the whole Socket.IO client lifecycle for /chat: connect, join, send, typing, presence,
// moderation and state recovery. Serves 2.1 rooms, 2.2 typing, 2.3 recovery, 2.4 rate-limit notices,
// 2.5 presence and 2.7 kick/mute/unban. Components only render what this hook returns.
import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { z } from 'zod';
import { CHAT_URL } from '@/lib/chat-config';
import { readSession, writeSession } from '@/lib/chat-storage';
import {
  joinAckSchema,
  kickedEventSchema,
  mutedEventSchema,
  presenceSnapshotSchema,
  sendAckSchema,
  simpleAckSchema,
  typingEventSchema,
  chatMessageSchema,
  type AckError,
  type ChatMessage,
  type JoinAck,
  type PresenceSnapshot,
} from '@/lib/chat-types';

export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

export interface ChatSession {
  room: string;
  username: string;
  isAdmin: boolean;
  muted: boolean;
}

export interface Notice {
  id: number;
  kind: 'info' | 'warning' | 'error';
  text: string;
}

export interface JoinParams {
  room: string;
  username: string;
  adminKey: string;
}

const ACK_TIMEOUT_MS = 5000; // give up waiting for a server acknowledgement
const TYPING_IDLE_MS = 2000; // send typing:false after this long without keystrokes
const TYPING_REFRESH_MS = 2000; // re-send typing:true at most this often while typing (throttle)
const TYPING_SAFETY_MS = 5000; // hide a remote "is typing" if no update arrives
const SIMULATED_OFFLINE_MS = 5000; // "Simulate disconnect" demo length
const NOTICE_MS = 6000;
const MAX_MESSAGES = 1000;

const lastKey = (room: string): string => `chat:last:${room}`;

// Merge two message lists: de-duplicate by id, then sort ascending by id.
function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const byId = new Map<number, ChatMessage>();
  for (const message of current) byId.set(message.id, message);
  for (const message of incoming) byId.set(message.id, message);
  const merged = [...byId.values()].sort((a, b) => a.id - b.id);
  return merged.length > MAX_MESSAGES ? merged.slice(merged.length - MAX_MESSAGES) : merged;
}

// Emit with an acknowledgement callback and a timeout, then validate the reply with Zod.
async function request<T>(
  socket: Socket,
  event: string,
  payload: unknown,
  schema: z.ZodType<T>,
): Promise<T | AckError> {
  try {
    const raw: unknown = await socket.timeout(ACK_TIMEOUT_MS).emitWithAck(event, payload);
    const parsed = schema.safeParse(raw);
    if (parsed.success) return parsed.data;
    console.warn(`Invalid acknowledgement for "${event}"`, parsed.error.message);
    return { ok: false, error: 'BAD_RESPONSE', message: 'The server sent an unexpected reply.' };
  } catch (error: unknown) {
    console.warn(`No acknowledgement for "${event}"`, error);
    return { ok: false, error: 'TIMEOUT', message: 'The server did not respond in time.' };
  }
}

export function useChatSocket() {
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [session, setSession] = useState<ChatSession | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [presence, setPresence] = useState<PresenceSnapshot | null>(null);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [joining, setJoining] = useState(false);
  const [simulating, setSimulating] = useState(false);

  const socketRef = useRef<Socket | null>(null);
  // Refs mirror state that the long-lived socket handlers need (they are registered only once).
  const sessionRef = useRef<ChatSession | null>(null);
  const joinParamsRef = useRef<JoinParams | null>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  // State recovery (2.3): highest message id seen in the current room.
  const lastMessageIdRef = useRef<number | null>(null);
  // Remote typing: one safety timer per user who is typing.
  const typingTimersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  // Own typing: are we currently "typing", when did we last tell the server, and the idle timer.
  const ownTypingRef = useRef(false);
  const lastTypingEmitRef = useRef(0);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const simulateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noticeIdRef = useRef(0);

  const pushNotice = useCallback((kind: Notice['kind'], text: string): void => {
    noticeIdRef.current += 1;
    setNotice({ id: noticeIdRef.current, kind, text });
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => setNotice(null), NOTICE_MS);
  }, []);

  const dismissNotice = useCallback((): void => {
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    setNotice(null);
  }, []);

  const updateSession = useCallback((next: ChatSession | null): void => {
    sessionRef.current = next;
    setSession(next);
  }, []);

  // ---------- typing (2.2) ----------

  const clearRemoteTyping = useCallback((): void => {
    for (const timer of typingTimersRef.current.values()) clearTimeout(timer);
    typingTimersRef.current.clear();
    setTypingUsers([]);
  }, []);

  const resetOwnTyping = useCallback((): void => {
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    idleTimerRef.current = null;
    ownTypingRef.current = false;
  }, []);

  // Tell the server we stopped typing (idle for 2 s, message sent, input emptied).
  const stopTyping = useCallback((): void => {
    const wasTyping = ownTypingRef.current;
    resetOwnTyping();
    const socket = socketRef.current;
    if (wasTyping && socket?.connected && sessionRef.current) {
      socket.emit('typing', { isTyping: false });
    }
  }, [resetOwnTyping]);

  // Called on every keystroke: send typing:true (throttled), and arm the 2 s idle timer for typing:false.
  const notifyTyping = useCallback((): void => {
    const socket = socketRef.current;
    if (!socket?.connected || !sessionRef.current) return;
    const now = Date.now();
    if (!ownTypingRef.current || now - lastTypingEmitRef.current >= TYPING_REFRESH_MS) {
      socket.emit('typing', { isTyping: true });
      lastTypingEmitRef.current = now;
      ownTypingRef.current = true;
    }
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    idleTimerRef.current = setTimeout(stopTyping, TYPING_IDLE_MS);
  }, [stopTyping]);

  const handleRemoteTyping = useCallback((username: string, isTyping: boolean): void => {
    const timers = typingTimersRef.current;
    const existing = timers.get(username);
    if (existing) clearTimeout(existing);
    if (!isTyping) {
      timers.delete(username);
    } else {
      // Safety net: if the "stopped typing" event is lost, hide the indicator after 5 s.
      timers.set(
        username,
        setTimeout(() => {
          timers.delete(username);
          setTypingUsers([...timers.keys()].sort());
        }, TYPING_SAFETY_MS),
      );
    }
    setTypingUsers([...timers.keys()].sort());
  }, []);

  // ---------- messages + state recovery (2.3) ----------

  // Merge messages into the list and remember the highest id (in a ref AND in sessionStorage).
  const absorbMessages = useCallback((incoming: ChatMessage[], room: string): void => {
    const merged = mergeMessages(messagesRef.current, incoming);
    messagesRef.current = merged;
    setMessages(merged);
    const highest = merged.reduce((max, message) => Math.max(max, message.id), 0);
    if (highest > 0 && highest !== lastMessageIdRef.current) {
      lastMessageIdRef.current = highest;
      writeSession(lastKey(room), String(highest));
    }
  }, []);

  const applyJoinAck = useCallback(
    (ack: Extract<JoinAck, { ok: true }>, params: JoinParams, isRejoin: boolean): void => {
      const sameRoom = sessionRef.current?.room === ack.room;
      if (!isRejoin || !sameRoom) {
        // Fresh join or room switch: start from an empty list.
        messagesRef.current = [];
        lastMessageIdRef.current = null;
        setMessages([]);
        clearRemoteTyping();
        resetOwnTyping();
      }
      const before = messagesRef.current.length;
      absorbMessages(ack.history, ack.room);
      joinParamsRef.current = { room: ack.room, username: ack.username, adminKey: params.adminKey };
      updateSession({ room: ack.room, username: ack.username, isAdmin: ack.isAdmin, muted: ack.muted });
      if (isRejoin && ack.recovered) {
        const added = messagesRef.current.length - before;
        pushNotice('info', `Reconnected. Recovered ${added} missed message${added === 1 ? '' : 's'}.`);
      }
    },
    [absorbMessages, clearRemoteTyping, pushNotice, resetOwnTyping, updateSession],
  );

  // After a reconnect the server has forgotten us: join again, asking only for messages after lastMessageId.
  const rejoin = useCallback(
    async (socket: Socket): Promise<void> => {
      const params = joinParamsRef.current;
      if (!params) return;
      const storedLast = Number(readSession(lastKey(params.room)));
      const lastMessageId =
        lastMessageIdRef.current ?? (Number.isInteger(storedLast) && storedLast > 0 ? storedLast : null);
      const ack = await request(
        socket,
        'join',
        {
          room: params.room,
          username: params.username,
          ...(params.adminKey ? { adminKey: params.adminKey } : {}),
          ...(lastMessageId !== null ? { lastMessageId } : {}),
        },
        joinAckSchema,
      );
      if (ack.ok) {
        applyJoinAck(ack, params, true);
        return;
      }
      if (ack.error === 'TIMEOUT' || ack.error === 'BAD_RESPONSE') {
        pushNotice('error', `Could not re-join #${params.room}: ${ack.message}`);
        return;
      }
      joinParamsRef.current = null;
      updateSession(null);
      pushNotice('error', ack.error === 'BANNED' ? `You are banned from #${params.room}.` : ack.message);
    },
    [applyJoinAck, pushNotice, updateSession],
  );

  // ---------- socket lifecycle ----------

  useEffect(() => {
    const socket = io(CHAT_URL);
    socketRef.current = socket;
    const typingTimers = typingTimersRef.current;

    socket.on('connect', () => {
      setStatus('connected');
      void rejoin(socket);
    });

    socket.on('disconnect', (reason: string) => {
      clearRemoteTyping();
      resetOwnTyping();
      if (reason === 'io server disconnect') {
        // The server closed the connection on purpose; socket.io does not retry by itself in this case.
        setStatus('reconnecting');
        socket.connect();
      } else {
        setStatus(reason === 'io client disconnect' ? 'disconnected' : 'reconnecting');
      }
    });

    socket.on('connect_error', () => setStatus(socket.active ? 'reconnecting' : 'disconnected'));
    socket.io.on('reconnect_attempt', () => setStatus('reconnecting'));

    socket.on('message', (raw: unknown) => {
      const parsed = chatMessageSchema.safeParse(raw);
      if (!parsed.success) {
        console.warn('Ignored invalid message event', parsed.error.message);
        return;
      }
      const current = sessionRef.current;
      if (current && parsed.data.room === current.room) absorbMessages([parsed.data], current.room);
    });

    socket.on('typing', (raw: unknown) => {
      const parsed = typingEventSchema.safeParse(raw);
      if (!parsed.success) {
        console.warn('Ignored invalid typing event', parsed.error.message);
        return;
      }
      const current = sessionRef.current;
      if (!current || parsed.data.room !== current.room || parsed.data.username === current.username) return;
      handleRemoteTyping(parsed.data.username, parsed.data.isTyping);
    });

    socket.on('presence', (raw: unknown) => {
      const parsed = presenceSnapshotSchema.safeParse(raw);
      if (!parsed.success) {
        console.warn('Ignored invalid presence event', parsed.error.message);
        return;
      }
      setPresence(parsed.data);
      // Keep our own "muted" flag in sync with the server's view.
      const current = sessionRef.current;
      const me = current && parsed.data.users.find(user => user.username === current.username);
      if (current && me) {
        const muted = me.mutedIn.includes(current.room);
        if (muted !== current.muted) updateSession({ ...current, muted });
      }
    });

    socket.on('kicked', (raw: unknown) => {
      const parsed = kickedEventSchema.safeParse(raw);
      if (!parsed.success) {
        console.warn('Ignored invalid kicked event', parsed.error.message);
        return;
      }
      const current = sessionRef.current;
      if (!current || parsed.data.room !== current.room) return;
      joinParamsRef.current = null;
      updateSession(null);
      clearRemoteTyping();
      resetOwnTyping();
      pushNotice('error', `You were kicked from #${parsed.data.room} by ${parsed.data.by}.`);
    });

    socket.on('muted', (raw: unknown) => {
      const parsed = mutedEventSchema.safeParse(raw);
      if (!parsed.success) {
        console.warn('Ignored invalid muted event', parsed.error.message);
        return;
      }
      const current = sessionRef.current;
      if (!current || parsed.data.username !== current.username) return;
      if (parsed.data.room && parsed.data.room !== current.room) return;
      updateSession({ ...current, muted: parsed.data.muted });
      pushNotice(
        parsed.data.muted ? 'warning' : 'info',
        parsed.data.muted ? `You were muted by ${parsed.data.by}.` : `You were unmuted by ${parsed.data.by}.`,
      );
    });

    return () => {
      for (const timer of typingTimers.values()) clearTimeout(timer);
      typingTimers.clear();
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
      if (simulateTimerRef.current) clearTimeout(simulateTimerRef.current);
      socket.removeAllListeners();
      socket.io.off('reconnect_attempt');
      socket.disconnect();
      socketRef.current = null;
    };
  }, [absorbMessages, clearRemoteTyping, handleRemoteTyping, pushNotice, rejoin, resetOwnTyping, updateSession]);

  // ---------- actions ----------

  // Join (or switch to) a room. Resolves to an error message, or null on success.
  const join = useCallback(
    async (params: JoinParams): Promise<string | null> => {
      const socket = socketRef.current;
      if (!socket?.connected) return 'Not connected to the chat server yet.';
      setJoining(true);
      try {
        stopTyping();
        const ack = await request(
          socket,
          'join',
          {
            room: params.room,
            username: params.username,
            ...(params.adminKey ? { adminKey: params.adminKey } : {}),
          },
          joinAckSchema,
        );
        if (!ack.ok) return ack.error === 'BANNED' ? `You are banned from #${params.room}.` : ack.message;
        applyJoinAck(ack, params, false);
        return null;
      } finally {
        setJoining(false);
      }
    },
    [applyJoinAck, stopTyping],
  );

  // Switch rooms as the same user (keeps the admin key so admins stay admins).
  const switchRoom = useCallback(
    async (room: string): Promise<string | null> => {
      const current = sessionRef.current;
      if (!current) return 'You are not in a room.';
      return join({ room, username: current.username, adminKey: joinParamsRef.current?.adminKey ?? '' });
    },
    [join],
  );

  // Send a message. Resolves true when accepted (so the input can be cleared).
  const sendMessage = useCallback(
    async (text: string): Promise<boolean> => {
      const socket = socketRef.current;
      if (!socket?.connected) {
        pushNotice('error', 'You are not connected. Message not sent.');
        return false;
      }
      stopTyping();
      const ack = await request(socket, 'sendMessage', { text }, sendAckSchema);
      if (ack.ok) return true;
      switch (ack.error) {
        case 'RATE_LIMITED': {
          const wait = ack.retryAfterMs !== undefined ? ` Try again in ${ack.retryAfterMs} ms.` : '';
          pushNotice('warning', `Slow down: you can send at most 2 messages per second.${wait}`);
          break;
        }
        case 'MUTED': {
          const current = sessionRef.current;
          if (current) updateSession({ ...current, muted: true });
          pushNotice('warning', 'You are muted in this room and cannot send messages.');
          break;
        }
        default:
          pushNotice('error', ack.message);
      }
      return false;
    },
    [pushNotice, stopTyping, updateSession],
  );

  // Shared helper for admin actions (kick / unban / mute).
  const moderate = useCallback(
    async (event: 'kick' | 'unban' | 'mute', payload: object, successText: string): Promise<void> => {
      const socket = socketRef.current;
      if (!socket?.connected) {
        pushNotice('error', 'You are not connected.');
        return;
      }
      const ack = await request(socket, event, payload, simpleAckSchema);
      pushNotice(ack.ok ? 'info' : 'error', ack.ok ? successText : ack.message);
    },
    [pushNotice],
  );

  const kick = useCallback(
    (username: string) => moderate('kick', { username }, `Kicked ${username}.`),
    [moderate],
  );
  const unban = useCallback(
    (username: string) => moderate('unban', { username }, `Unbanned ${username}.`),
    [moderate],
  );
  const mute = useCallback(
    (username: string, muted: boolean) =>
      moderate('mute', { username, muted }, `${muted ? 'Muted' : 'Unmuted'} ${username}.`),
    [moderate],
  );

  // Demo of state recovery: drop the connection for 5 s, then reconnect (the 'connect' handler re-joins).
  const simulateDisconnect = useCallback((): void => {
    const socket = socketRef.current;
    if (!socket?.connected || simulating) return;
    setSimulating(true);
    socket.disconnect();
    setStatus('disconnected');
    pushNotice('info', 'Simulating a dropped connection for 5 seconds...');
    simulateTimerRef.current = setTimeout(() => {
      setSimulating(false);
      setStatus('reconnecting');
      socket.connect();
    }, SIMULATED_OFFLINE_MS);
  }, [pushNotice, simulating]);

  return {
    status,
    session,
    messages,
    presence,
    typingUsers,
    notice,
    joining,
    simulating,
    join,
    switchRoom,
    sendMessage,
    notifyTyping,
    stopTyping,
    kick,
    unban,
    mute,
    simulateDisconnect,
    dismissNotice,
  };
}
