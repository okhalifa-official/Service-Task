// Sidebar with every known user: online/offline dot, current room, admin/muted badges, and
// Kick / Mute / Unban buttons for admins. Serves 2.5 (presence) and 2.7 (admin kick + mute).
import type { PresenceSnapshot } from '@/lib/chat-types';
import type { ChatSession } from './useChatSocket';

interface PresenceListProps {
  presence: PresenceSnapshot | null;
  me: ChatSession;
  onKick: (username: string) => void;
  onMute: (username: string, muted: boolean) => void;
  onUnban: (username: string) => void;
}

export default function PresenceList({ presence, me, onKick, onMute, onUnban }: PresenceListProps) {
  const users = presence?.users ?? [];
  return (
    <section className="panel presence" aria-label="Users">
      <h2>Users <small className="muted">{presence ? `${presence.online} online` : ''}</small></h2>
      {users.length === 0 && <p className="muted">No presence data yet.</p>}
      <ul className="items presence-list">
        {users.map(user => {
          const online = user.status === 'online';
          const sameRoom = online && user.room === me.room;
          const muted = user.mutedIn.includes(me.room);
          const banned = user.bannedIn.includes(me.room);
          const canModerate = me.isAdmin && user.username !== me.username && !user.isAdmin;
          return (
            <li key={user.username}>
              <div className="presence-main">
                <span className={`dot ${online ? 'dot-online' : 'dot-offline'}`} aria-hidden="true" />
                <div>
                  <strong>
                    {user.username}{user.username === me.username ? ' (you)' : ''}
                    {user.isAdmin && <span className="badge badge-admin">Admin</span>}
                    {muted && <span className="badge badge-muted">Muted</span>}
                    {banned && <span className="badge badge-banned">Banned</span>}
                  </strong>
                  <small>{online ? `online${user.room ? ` in #${user.room}` : ''}` : 'offline'}</small>
                </div>
              </div>
              {canModerate && (banned || sameRoom) && (
                <div className="actions">
                  {banned ? (
                    <button type="button" className="secondary" onClick={() => onUnban(user.username)} aria-label={`Unban ${user.username}`}>Unban</button>
                  ) : <>
                    <button type="button" className="danger" onClick={() => onKick(user.username)} aria-label={`Kick ${user.username}`}>Kick</button>
                    <button type="button" className="secondary" onClick={() => onMute(user.username, !muted)} aria-label={`${muted ? 'Unmute' : 'Mute'} ${user.username}`}>{muted ? 'Unmute' : 'Mute'}</button>
                  </>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
