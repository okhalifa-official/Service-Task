'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { api, getErrorMessage } from '@/lib/api';
import { loginFormSchema, userSchema, type LoginFormData, type User } from '@/lib/types';

export default function LoginForm() {
  const [user, setUser] = useState<User | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginFormSchema),
    defaultValues: { email: '', password: '' },
  });

  async function onSubmit(data: LoginFormData): Promise<void> {
    setServerError(null);
    try {
      setUser(await api('/users/login', userSchema, { method: 'POST', body: JSON.stringify(data) }));
      reset({ email: data.email, password: '' });
    } catch (error: unknown) {
      setUser(null);
      setServerError(getErrorMessage(error));
    }
  }

  return (
    <div className="two-column">
      <section className="panel">
        <form onSubmit={handleSubmit(onSubmit)} noValidate>
          <label>Email
            <input type="email" {...register('email')} placeholder="sara@example.com" />
            {errors.email && <small className="field-error">{errors.email.message}</small>}
          </label>
          <label>Password
            <input type="password" {...register('password')} />
            {errors.password && <small className="field-error">{errors.password.message}</small>}
          </label>
          <button type="submit" disabled={isSubmitting}>{isSubmitting ? 'Please wait...' : 'Login'}</button>
        </form>
      </section>
      <section className="panel">
        <h2>Account</h2>
        {user ? (
          <ul className="items">
            <li><div><strong>{user.name}</strong><small>#{user.id} · {user.email}</small></div></li>
          </ul>
        ) : <p className="muted">Not logged in.</p>}
        {serverError && <p className="error" role="alert">{serverError}</p>}
      </section>
    </div>
  );
}
