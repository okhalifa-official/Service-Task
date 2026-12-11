'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { api, getErrorMessage } from '@/lib/api';
import {
  enrollmentFormSchema,
  enrollmentSchema,
  type Course,
  type EnrollmentFormData,
  type User,
} from '@/lib/types';

interface EnrollmentFormProps {
  users: User[];
  courses: Course[];
}

export default function EnrollmentForm({ users, courses }: EnrollmentFormProps) {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<EnrollmentFormData>({ resolver: zodResolver(enrollmentFormSchema) });

  async function onSubmit(data: EnrollmentFormData): Promise<void> {
    setServerError(null);
    try {
      await api('/enrollments', enrollmentSchema, { method: 'POST', body: JSON.stringify(data) });
      reset();
      router.refresh();
    } catch (error: unknown) {
      setServerError(getErrorMessage(error));
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      <label>User
        <select defaultValue="" {...register('userId', { valueAsNumber: true })}>
          <option value="" disabled>Select a user</option>
          {users.map(user => <option key={user.id} value={user.id}>{user.name} ({user.email})</option>)}
        </select>
        {errors.userId && <small className="field-error">{errors.userId.message}</small>}
      </label>
      <label>Course
        <select defaultValue="" {...register('courseId', { valueAsNumber: true })}>
          <option value="" disabled>Select a course</option>
          {courses.map(course => <option key={course.id} value={course.id}>{course.name} ({course.price})</option>)}
        </select>
        {errors.courseId && <small className="field-error">{errors.courseId.message}</small>}
      </label>
      <button type="submit" disabled={isSubmitting}>{isSubmitting ? 'Enrolling...' : 'Enroll'}</button>
      {serverError && <p className="error" role="alert">{serverError}</p>}
    </form>
  );
}
