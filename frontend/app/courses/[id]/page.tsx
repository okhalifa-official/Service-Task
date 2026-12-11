import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import DeleteButton from '@/components/DeleteButton';
import { ApiError, getCourse, load, parseId } from '@/lib/api';
import CourseForm from '../CourseForm';

export const dynamic = 'force-dynamic';

interface CoursePageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: CoursePageProps): Promise<Metadata> {
  const { id } = await params;
  const courseId = parseId(id);
  if (courseId === null) return { title: 'Course Not Found' };
  const { data: course, error } = await load(getCourse(courseId));
  if (course) return { title: course.name, description: `${course.name} - price ${course.price}.` };
  return { title: error ? 'Course' : 'Course Not Found' };
}

export default async function CourseDetailPage({ params }: CoursePageProps) {
  const { id } = await params;
  const courseId = parseId(id);
  if (courseId === null) notFound();

  let course;
  try {
    course = await getCourse(courseId);
  } catch (error: unknown) {
    if (error instanceof ApiError && error.status === 404) notFound();
    return <>
      <Link href="/courses" className="back">← All courses</Link>
      <p className="error" role="alert">{error instanceof Error ? error.message : 'Something went wrong'}</p>
    </>;
  }

  return <>
    <Link href="/courses" className="back">← All courses</Link>
    <div className="eyebrow">COURSE #{course.id}</div>
    <h1>{course.name}</h1>
    <div className="two-column">
      <section className="panel">
        <h2>Details</h2>
        <dl className="detail-list">
          <dt>Id</dt><dd>{course.id}</dd>
          <dt>Name</dt><dd>{course.name}</dd>
          <dt>Price</dt><dd>{course.price}</dd>
        </dl>
        <DeleteButton path={`/courses/${course.id}`} label={`course "${course.name}"`} redirectTo="/courses" />
      </section>
      <section className="panel">
        <h2>Edit course</h2>
        <CourseForm course={course} />
      </section>
    </div>
  </>;
}
