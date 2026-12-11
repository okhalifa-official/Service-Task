import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import DeleteButton from '@/components/DeleteButton';
import { ApiError, getUser, load, parseId } from '@/lib/api';
import { UserEditForm } from '../UserForm';

export const dynamic = 'force-dynamic';

interface UserPageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: UserPageProps): Promise<Metadata> {
  const { id } = await params;
  const userId = parseId(id);
  if (userId === null) return { title: 'User Not Found' };
  const { data: user, error } = await load(getUser(userId));
  if (user) return { title: user.name, description: `Profile of ${user.name} (${user.email}).` };
  return { title: error ? 'User' : 'User Not Found' };
}

export default async function UserDetailPage({ params }: UserPageProps) {
  const { id } = await params;
  const userId = parseId(id);
  if (userId === null) notFound();

  let user;
  try {
    user = await getUser(userId);
  } catch (error: unknown) {
    if (error instanceof ApiError && error.status === 404) notFound();
    return <>
      <Link href="/users" className="back">← All users</Link>
      <p className="error" role="alert">{error instanceof Error ? error.message : 'Something went wrong'}</p>
    </>;
  }

  return <>
    <Link href="/users" className="back">← All users</Link>
    <div className="eyebrow">USER #{user.id}</div>
    <h1>{user.name}</h1>
    <div className="two-column">
      <section className="panel">
        <h2>Details</h2>
        <dl className="detail-list">
          <dt>Id</dt><dd>{user.id}</dd>
          <dt>Name</dt><dd>{user.name}</dd>
          <dt>Email</dt><dd>{user.email}</dd>
        </dl>
        <DeleteButton path={`/users/${user.id}`} label={`user "${user.name}"`} redirectTo="/users" />
      </section>
      <section className="panel">
        <h2>Edit user</h2>
        <UserEditForm user={user} />
      </section>
    </div>
  </>;
}
