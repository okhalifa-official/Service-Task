import type { Metadata } from 'next';
import LoginForm from './LoginForm';

export const metadata: Metadata = {
  title: 'Login',
  description: 'Log in with your email and password.',
};

export default function LoginPage() {
  return <>
    <div className="eyebrow">USER SERVICE</div>
    <h1>Login</h1>
    <LoginForm />
  </>;
}
