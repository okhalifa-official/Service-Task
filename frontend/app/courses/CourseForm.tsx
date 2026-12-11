'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { api, getErrorMessage } from '@/lib/api';
import { courseFormSchema, courseSchema, type Course, type CourseFormData } from '@/lib/types';

interface CourseFormProps {
  course?: Course; // when given the form edits (PATCH), otherwise it creates (POST)
}

export default function CourseForm({ course }: CourseFormProps) {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CourseFormData>({
    resolver: zodResolver(courseFormSchema),
    defaultValues: course ? { name: course.name, price: course.price } : { name: '' },
  });

  async function onSubmit(data: CourseFormData): Promise<void> {
    setServerError(null);
    setSaved(false);
    try {
      if (course) {
        const updated = await api(`/courses/${course.id}`, courseSchema, {
          method: 'PATCH',
          body: JSON.stringify(data),
        });
        reset({ name: updated.name, price: updated.price });
        setSaved(true);
      } else {
        await api('/courses', courseSchema, { method: 'POST', body: JSON.stringify(data) });
        reset({ name: '' });
      }
      router.refresh();
    } catch (error: unknown) {
      setServerError(getErrorMessage(error));
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      <label>Name
        <input {...register('name')} placeholder="Service-Oriented Computing" />
        {errors.name && <small className="field-error">{errors.name.message}</small>}
      </label>
      <label>Price
        <input type="number" step="any" {...register('price', { valueAsNumber: true })} placeholder="100" />
        {errors.price && <small className="field-error">{errors.price.message}</small>}
      </label>
      <button type="submit" disabled={isSubmitting}>
        {isSubmitting ? 'Saving...' : course ? 'Save changes' : 'Create course'}
      </button>
      {saved && <p className="success" role="status">Course updated.</p>}
      {serverError && <p className="error" role="alert">{serverError}</p>}
    </form>
  );
}
