import type { Metadata } from 'next';
import Link from 'next/link';
import DeleteButton from '@/components/DeleteButton';
import { getCourses, load } from '@/lib/api';
import CourseForm from './CourseForm';

export const metadata: Metadata = {
  title: 'Courses',
  description: 'Browse, create and delete courses.',
};

// Fetched per request so the build does not need the backend.
export const dynamic = 'force-dynamic';

export default async function CoursesPage() {
  const { data: courses, error } = await load(getCourses());

  return <>
    <div className="eyebrow">COURSE SERVICE</div>
    <h1>Courses</h1>
    <div className="two-column">
      <section className="panel">
        <h2>Create course</h2>
        <CourseForm />
      </section>
      <section className="panel">
        <h2>All courses</h2>
        {error && <p className="error" role="alert">{error}</p>}
        {courses && (courses.length ? (
          <ul className="items">
            {courses.map(course => (
              <li key={course.id}>
                <Link href={`/courses/${course.id}`}>
                  <strong>{course.name}</strong>
                  <small>#{course.id} · {course.price}</small>
                </Link>
                <div className="actions">
                  <Link href={`/courses/${course.id}`}><button type="button" className="secondary">Edit</button></Link>
                  <DeleteButton path={`/courses/${course.id}`} label={`course "${course.name}"`} />
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="muted">No courses found.</p>)}
      </section>
    </div>
  </>;
}
