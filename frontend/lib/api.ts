import { cache } from 'react';
import { z } from 'zod';
import {
  apiErrorBodySchema,
  courseSchema,
  enrollmentSchema,
  userSchema,
  type Course,
  type Enrollment,
  type User,
} from './types';

// Every call goes through the API Gateway only, never to the individual services.
export const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong';
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

// Success body: { statusCode, message, data }. Returns `data`, validated with the given schema.
export async function api<T>(path: string, schema: z.ZodType<T>, options?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', ...options?.headers },
    });
  } catch {
    throw new ApiError(`Cannot connect to the API Gateway at ${API_URL}. Is it running?`, 0);
  }

  const body = parseJson(await response.text());

  if (!response.ok) {
    const parsedError = apiErrorBodySchema.safeParse(body);
    const message = parsedError.success
      ? Array.isArray(parsedError.data.message)
        ? parsedError.data.message.join(', ')
        : parsedError.data.message
      : `Request failed (HTTP ${response.status})`;
    throw new ApiError(message, response.status);
  }

  const parsed = z.object({ data: schema }).safeParse(body);
  if (!parsed.success) {
    throw new ApiError('The API returned an unexpected response', response.status);
  }
  return parsed.data.data;
}

// Result helper so Server Components can render an error message instead of crashing.
export type Loaded<T> = { data: T; error: null } | { data: null; error: string };

export async function load<T>(promise: Promise<T>): Promise<Loaded<T>> {
  try {
    return { data: await promise, error: null };
  } catch (error: unknown) {
    return { data: null, error: getErrorMessage(error) };
  }
}

// ---------- typed reads (used by Server Components) ----------
// cache() de-duplicates the call between generateMetadata and the page within one request.

export const getUsers = cache((): Promise<User[]> => api('/users', z.array(userSchema)));
export const getUser = cache((id: number): Promise<User> => api(`/users/${id}`, userSchema));
export const getCourses = cache((): Promise<Course[]> => api('/courses', z.array(courseSchema)));
export const getCourse = cache((id: number): Promise<Course> => api(`/courses/${id}`, courseSchema));
export const getEnrollments = cache((): Promise<Enrollment[]> =>
  api('/enrollments', z.array(enrollmentSchema)),
);

// Parses a route param to a positive integer id, or null when it is not one.
export function parseId(value: string): number | null {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}
