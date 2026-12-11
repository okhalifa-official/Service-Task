// Server page for /admin: sets metadata and renders the live statistics dashboard. Serves Part 2 (SSE dashboard).
import type { Metadata } from 'next';
import Dashboard from './Dashboard';

export const metadata: Metadata = {
  title: 'Admin dashboard',
  description: 'Live chat statistics streamed from the chat service with Server-Sent Events.',
};

export default function AdminPage() {
  return <>
    <div className="eyebrow">CHAT SERVICE</div>
    <h1>Admin dashboard</h1>
    <p className="intro">Live statistics pushed by the server over Server-Sent Events (EventSource). Enter the admin key to start the stream.</p>
    <Dashboard />
  </>;
}
