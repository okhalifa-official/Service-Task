'use client';

// Scrollable list of chat messages; own messages and system notices are styled differently. Serves 2.1/2.3/2.7.
import { useEffect, useRef } from 'react';
import type { ChatMessage } from '@/lib/chat-types';

interface MessageListProps {
  messages: ChatMessage[];
  username: string;
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString();
}

export default function MessageList({ messages, username }: MessageListProps) {
  const listRef = useRef<HTMLOListElement>(null);

  // Keep the newest message in view.
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages.length]);

  return (
    <ol className="message-list" ref={listRef} role="log" aria-live="polite" aria-label="Chat messages">
      {messages.length === 0 && <li className="msg-empty">No messages yet. Say hello!</li>}
      {messages.map(message => message.type === 'system' ? (
        <li key={message.id} className="msg system">
          <span>{message.text}</span> <time dateTime={message.createdAt}>{formatTime(message.createdAt)}</time>
        </li>
      ) : (
        <li key={message.id} className={message.username === username ? 'msg own' : 'msg'}>
          <div className="msg-meta">
            <strong>{message.username === username ? `${message.username} (you)` : message.username}</strong>
            <time dateTime={message.createdAt}>{formatTime(message.createdAt)}</time>
          </div>
          <p>{message.text}</p>
        </li>
      ))}
    </ol>
  );
}
