'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { api, getErrorMessage } from '@/lib/api';
import {
  userCreateSchema,
  userEditSchema,
  userSchema,
  type User,
  type UserCreateFormData,
  type UserEditFormData,
} from '@/lib/types';

// Create form (POST /users): all fields required.
export function UserCreateForm() {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<UserCreateFormData>({
    resolver: zodResolver(userCreateSchema),
    defaultValues: { name: '', email: '', password: '' },
  });

  async function onSubmit(data: UserCreateFormData): Promise<void> {
    setServerError(null);
    try {
      await api('/users', userSchema, { method: 'POST', body: JSON.stringify(data) });
      reset();
      router.refresh();
    } catch (error: unknown) {
      setServerError(getErrorMessage(error));
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      <label>Name
        <input {...register('name')} placeholder="Sara Ahmed" />
        {errors.name && <small className="field-error">{errors.name.message}</small>}
      </label>
      <label>Email
        <input type="email" {...register('email')} placeholder="sara@example.com" />
        {errors.email && <small className="field-error">{errors.email.message}</small>}
      </label>
      <label>Password
        <input type="password" {...register('password')} />
        {errors.password && <small className="field-error">{errors.password.message}</small>}
      </label>
      <button type="submit" disabled={isSubmitting}>{isSubmitting ? 'Creating...' : 'Create user'}</button>
      {serverError && <p className="error" role="alert">{serverError}</p>}
    </form>
  );
}

// Edit form (PATCH /users/:id): password is optional.
export function UserEditForm({ user }: { user: User }) {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<UserEditFormData>({
    resolver: zodResolver(userEditSchema),
    defaultValues: { name: user.name, email: user.email, password: '' },
  });

  async function onSubmit(data: UserEditFormData): Promise<void> {
    setServerError(null);
    setSaved(false);
    try {
      const changes = data.password ? data : { name: data.name, email: data.email };
      const updated = await api(`/users/${user.id}`, userSchema, {
        method: 'PATCH',
        body: JSON.stringify(changes),
      });
      reset({ name: updated.name, email: updated.email, password: '' });
      setSaved(true);
      router.refresh();
    } catch (error: unknown) {
      setServerError(getErrorMessage(error));
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      <label>Name
        <input {...register('name')} />
        {errors.name && <small className="field-error">{errors.name.message}</small>}
      </label>
      <label>Email
        <input type="email" {...register('email')} />
        {errors.email && <small className="field-error">{errors.email.message}</small>}
      </label>
      <label>New password
        <input type="password" {...register('password')} placeholder="Leave empty to keep current" />
        {errors.password && <small className="field-error">{errors.password.message}</small>}
      </label>
      <button type="submit" disabled={isSubmitting}>{isSubmitting ? 'Saving...' : 'Save changes'}</button>
      {saved && <p className="success" role="status">User updated.</p>}
      {serverError && <p className="error" role="alert">{serverError}</p>}
    </form>
  );
}
