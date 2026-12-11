// Small coloured pill showing the Socket.IO connection state. Serves the connection-status UI for 2.3 recovery demo.
import type { ConnectionStatus } from './useChatSocket';

const LABELS: Record<ConnectionStatus, string> = {
  connecting: 'Connecting...',
  connected: 'Connected',
  reconnecting: 'Reconnecting...',
  disconnected: 'Disconnected',
};

export default function StatusPill({ status }: { status: ConnectionStatus }) {
  return <span className={`pill pill-${status}`} role="status" aria-label={`Connection status: ${LABELS[status]}`}>{LABELS[status]}</span>;
}
