import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BadRequestException,
  ConflictException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { EnrollmentService } from './enrollment.service.js';

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

describe('EnrollmentService.create', () => {
  const dto = { userId: 1, courseId: 2 };
  const user = { statusCode: 200, message: 'Success', data: { id: 1, name: 'Sara', email: 's@x.com' } };
  const course = { statusCode: 200, message: 'Success', data: { id: 2, name: 'Course 2', price: 200 } };

  let collection: { findOne: ReturnType<typeof vi.fn>; insertOne: ReturnType<typeof vi.fn> };
  let db: { collection: ReturnType<typeof vi.fn>; nextId: ReturnType<typeof vi.fn> };
  let fetchMock: ReturnType<typeof vi.fn>;
  let service: EnrollmentService;

  beforeEach(() => {
    collection = {
      findOne: vi.fn().mockResolvedValue(null),
      insertOne: vi.fn().mockResolvedValue({}),
    };
    db = {
      collection: vi.fn().mockReturnValue(collection),
      nextId: vi.fn().mockResolvedValue(7),
    };
    const config = {
      get: (key: string) =>
        ({
          USER_SERVICE_URL: 'http://user.test',
          COURSE_SERVICE_URL: 'http://course.test',
        })[key],
    };
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    service = new EnrollmentService(config as any, db as any, { log: vi.fn() } as any);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('creates an enrollment from the user and course data', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, user))
      .mockResolvedValueOnce(jsonResponse(200, course));

    const result = await service.create(dto);

    expect(fetchMock.mock.calls[0][0]).toBe('http://user.test/users/1');
    expect(fetchMock.mock.calls[1][0]).toBe('http://course.test/courses/2');
    expect(result).toMatchObject({
      id: 7,
      userId: 1,
      courseId: 2,
      courseName: 'Course 2',
      price: 200,
    });
    expect(new Date(result.enrolledAt).toISOString()).toBe(result.enrolledAt);
    expect(collection.insertOne).toHaveBeenCalledOnce();
    expect(result).not.toHaveProperty('_id');
  });

  it('returns 400 when the user does not exist', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(404, { message: 'User not found' }));

    const error = await service.create(dto).catch((e) => e);
    expect(error).toBeInstanceOf(BadRequestException);
    expect(error.message).toBe('User does not exist');
    expect(collection.insertOne).not.toHaveBeenCalled();
  });

  it('returns 400 when the course does not exist', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, user))
      .mockResolvedValueOnce(jsonResponse(404, { message: 'Course not found' }));

    const error = await service.create(dto).catch((e) => e);
    expect(error).toBeInstanceOf(BadRequestException);
    expect(error.message).toBe('Course does not exist');
  });

  it('returns 503 when a downstream service cannot be reached', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));

    const error = await service.create(dto).catch((e) => e);
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect(error.message).toBe('User service is unavailable');
  });

  it('returns 503 when the course service fails', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, user))
      .mockRejectedValueOnce(new DOMException('timeout', 'TimeoutError'));

    const error = await service.create(dto).catch((e) => e);
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect(error.message).toBe('Course service is unavailable');
  });

  it('returns 409 when the user is already enrolled', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, user))
      .mockResolvedValueOnce(jsonResponse(200, course));
    collection.findOne.mockResolvedValueOnce({ id: 3, userId: 1, courseId: 2 });

    const error = await service.create(dto).catch((e) => e);
    expect(error).toBeInstanceOf(ConflictException);
    expect(error.message).toBe('User is already enrolled in this course');
    expect(collection.insertOne).not.toHaveBeenCalled();
  });

  it('returns 409 when the insert hits the unique index (code 11000)', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, user))
      .mockResolvedValueOnce(jsonResponse(200, course));
    collection.insertOne.mockRejectedValueOnce(Object.assign(new Error('dup'), { code: 11000 }));

    await expect(service.create(dto)).rejects.toBeInstanceOf(ConflictException);
  });
});
