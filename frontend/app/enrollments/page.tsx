import type { Metadata } from 'next';
import Link from 'next/link';
import DeleteButton from '@/components/DeleteButton';
import { getCourses, getEnrollments, getUsers, load } from '@/lib/api';
import EnrollmentForm from './EnrollmentForm';

export const metadata: Metadata = {
  title: 'Enrollments',
  description: 'Enroll users in courses and manage existing enrollments.',
};

// Fetched per request so the build does not need the backend.
export const dynamic = 'force-dynamic';

export default async function EnrollmentsPage() {
  // Independent reads run in parallel.
  const [enrollments, users, courses] = await Promise.all([
    load(getEnrollments()),
    load(getUsers()),
    load(getCourses()),
  ]);
  const userNames = new Map((users.data ?? []).map(user => [user.id, user.name]));

  return <>
    <div className="eyebrow">ENROLLMENT SERVICE</div>
    <h1>Enrollments</h1>
    <div className="two-column">
      <section className="panel">
        <h2>Enroll a user</h2>
        {users.error && <p className="error" role="alert">{users.error}</p>}
        {courses.error && <p className="error" role="alert">{courses.error}</p>}
        {users.data && courses.data && <EnrollmentForm users={users.data} courses={courses.data} />}
      </section>
      <section className="panel">
        <h2>All enrollments</h2>
        {enrollments.error && <p className="error" role="alert">{enrollments.error}</p>}
        {enrollments.data && (enrollments.data.length ? (
          <table className="table">
            <thead>
              <tr><th>User</th><th>Course</th><th>Price</th><th>Enrolled</th><th></th></tr>
            </thead>
            <tbody>
              {enrollments.data.map(enrollment => (
                <tr key={enrollment.id}>
                  <td><Link href={`/users/${enrollment.userId}`}>{userNames.get(enrollment.userId) ?? `User #${enrollment.userId}`}</Link></td>
                  <td><Link href={`/courses/${enrollment.courseId}`}>{enrollment.courseName}</Link></td>
                  <td>{enrollment.price}</td>
                  <td>{enrollment.enrolledAt.slice(0, 10)}</td>
                  <td><DeleteButton path={`/enrollments/${enrollment.id}`} label={`enrollment #${enrollment.id}`} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p className="muted">No enrollments yet.</p>)}
      </section>
    </div>
  </>;
}
