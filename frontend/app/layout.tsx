import type { Metadata } from 'next';
import Link from 'next/link';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Course Platform', template: '%s | Course Platform' },
  description: 'Browse users and courses, and enroll users in courses, through the API Gateway.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <header className="topbar">
          <Link href="/" className="brand">Course <span>Platform</span></Link>
          <nav>
            <Link href="/login">Login</Link>
            <Link href="/courses">Courses</Link>
            <Link href="/users">Users</Link>
            <Link href="/enrollments">Enrollments</Link>
            <Link href="/chat">Chat</Link>
            <Link href="/admin">Admin</Link>
          </nav>
        </header>
        <main className="container">{children}</main>
        <footer>Next.js → API Gateway → user, course and enrollment services · Chat: browser → chat-service (Socket.IO + SSE)</footer>
      </body>
    </html>
  );
}
