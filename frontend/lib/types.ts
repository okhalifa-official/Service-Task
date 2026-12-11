import { z } from 'zod';

// ---------- API response shapes (validated at runtime, types derived with z.infer) ----------

export const userSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  email: z.string(),
});
export type User = z.infer<typeof userSchema>;

export const courseSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  price: z.number(),
});
export type Course = z.infer<typeof courseSchema>;

export const enrollmentSchema = z.object({
  id: z.number().int(),
  userId: z.number().int(),
  courseId: z.number().int(),
  courseName: z.string(),
  price: z.number(),
  enrolledAt: z.string(),
});
export type Enrollment = z.infer<typeof enrollmentSchema>;

export const deletedSchema = z.object({ id: z.number().int() });
export type Deleted = z.infer<typeof deletedSchema>;

// Error body produced by Nest: { statusCode, message: string | string[], error }
export const apiErrorBodySchema = z.object({
  statusCode: z.number().optional(),
  message: z.union([z.string(), z.array(z.string())]),
  error: z.string().optional(),
});

// ---------- Form schemas (React Hook Form + zodResolver) ----------

export const userCreateSchema = z.object({
  name: z.string().min(3, 'Name must be at least 3 characters'),
  email: z.email('Enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});
export type UserCreateFormData = z.infer<typeof userCreateSchema>;

export const userEditSchema = z.object({
  name: z.string().min(3, 'Name must be at least 3 characters'),
  email: z.email('Enter a valid email address'),
  // Empty means "keep the current password".
  password: z.union([z.literal(''), z.string().min(6, 'Password must be at least 6 characters')]),
});
export type UserEditFormData = z.infer<typeof userEditSchema>;

export const courseFormSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  price: z.number({ error: 'Price is required' }).min(0, 'Price must be 0 or more'),
});
export type CourseFormData = z.infer<typeof courseFormSchema>;

export const enrollmentFormSchema = z.object({
  userId: z.number({ error: 'Select a user' }).int().positive('Select a user'),
  courseId: z.number({ error: 'Select a course' }).int().positive('Select a course'),
});
export type EnrollmentFormData = z.infer<typeof enrollmentFormSchema>;

export const loginFormSchema = z.object({
  email: z.email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});
export type LoginFormData = z.infer<typeof loginFormSchema>;
