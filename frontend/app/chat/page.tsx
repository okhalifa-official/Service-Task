// Server page for /chat: sets metadata and renders the client-side Socket.IO chat. Serves Part 1 (2.1-2.7).
import type { Metadata } from 'next';
import ChatClient from './ChatClient';

export const metadata: Metadata = {
  title: 'Chat',
  description: 'Live multi-room chat over Socket.IO with typing indicators, presence and moderation.',
};

export default function ChatPage() {
  return <>
    <div className="eyebrow">CHAT SERVICE</div>
    <h1>Live chat</h1>
    <p className="intro">Real-time rooms over Socket.IO: typing indicators, presence, rate limiting, message history and admin moderation.</p>
    <ChatClient />
  </>;
}
