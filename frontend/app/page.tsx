import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: { absolute: 'Course Platform - Courses, Users and Enrollments' },
  description: 'Manage users and courses and enroll users in courses through the API Gateway.',
};

export default function Home() {
  return <>
    <div className="eyebrow">SERVICE-ORIENTED PROGRAMMING · CS425</div>
    <h1>Course <span className="accent">Platform</span></h1>
    <p className="intro">Every request goes through the API Gateway, which forwards it to the user, course or enrollment service.</p>
    <section className="tiles">
      <Link href="/login" className="tile"><span>01</span><h2>Login</h2><p>Sign in with your email and password</p><b>Open login →</b></Link>
      <Link href="/courses" className="tile"><span>02</span><h2>Courses</h2><p>Create, edit and browse courses</p><b>Open courses →</b></Link>
      <Link href="/users" className="tile"><span>03</span><h2>Users</h2><p>Create, edit and browse users</p><b>Open users →</b></Link>
      <Link href="/enrollments" className="tile"><span>04</span><h2>Enrollments</h2><p>Enroll users in courses</p><b>Open enrollments →</b></Link>
    </section>
  </>;
}
