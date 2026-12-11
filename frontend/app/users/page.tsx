import type { Metadata } from 'next';
import Link from 'next/link';
import DeleteButton from '@/components/DeleteButton';
import { getUsers, load } from '@/lib/api';
import { UserCreateForm } from './UserForm';

export const metadata: Metadata = {
  title: 'Users',
  description: 'Browse, create and delete users.',
};

// Fetched per request so the build does not need the backend.
export const dynamic = 'force-dynamic';

export default async function UsersPage() {
  const { data: users, error } = await load(getUsers());

  return <>
    <div className="eyebrow">USER SERVICE</div>
    <h1>Users</h1>
    <div className="two-column">
      <section className="panel">
        <h2>Create user</h2>
        <UserCreateForm />
      </section>
      <section className="panel">
        <h2>All users</h2>
        {error && <p className="error" role="alert">{error}</p>}
        {users && (users.length ? (
          <ul className="items">
            {users.map(user => (
              <li key={user.id}>
                <Link href={`/users/${user.id}`}>
                  <strong>{user.name}</strong>
                  <small>#{user.id} · {user.email}</small>
                </Link>
                <div className="actions">
                  <Link href={`/users/${user.id}`}><button type="button" className="secondary">Edit</button></Link>
                  <DeleteButton path={`/users/${user.id}`} label={`user "${user.name}"`} />
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="muted">No users found.</p>)}
      </section>
    </div>
  </>;
}
