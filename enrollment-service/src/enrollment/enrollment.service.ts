import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CreateEnrollmentDto } from './dto/create-enrollment.dto.js';
import { EnrollmentLogger } from './enrollment.logger.js';
import { DatabaseService } from '../database.js';

export interface Enrollment {
  id: number;
  userId: number;
  courseId: number;
  courseName: string;
  price: number;
  enrolledAt: string;
}

interface CourseData {
  id: number;
  name: string;
  price: number;
}

@Injectable()
export class EnrollmentService {
  constructor(
    private readonly config: ConfigService,
    private readonly db: DatabaseService,
    private readonly logger: EnrollmentLogger,
  ) {}

  private get enrollments() {
    return this.db.collection<Enrollment>('enrollments');
  }

  async getAll() {
    this.logger.log('Retrieving all enrollments');
    return this.enrollments
      .find({}, { projection: { _id: 0 } })
      .sort({ id: 1 })
      .toArray();
  }

  async getById(id: number) {
    const enrollment = await this.enrollments.findOne(
      { id },
      { projection: { _id: 0 } },
    );
    if (!enrollment) {
      this.logger.log(`Enrollment not found: ${id}`);
      throw new NotFoundException('Enrollment not found');
    }
    return enrollment;
  }

  async create(dto: CreateEnrollmentDto) {
    // Validate against the other services over HTTP (never their databases).
    await this.fetchFromService('USER_SERVICE_URL', `/users/${dto.userId}`, 'User');
    const course = (await this.fetchFromService(
      'COURSE_SERVICE_URL',
      `/courses/${dto.courseId}`,
      'Course',
    )) as CourseData;

    const existing = await this.enrollments.findOne({
      userId: dto.userId,
      courseId: dto.courseId,
    });
    if (existing) throw this.alreadyEnrolled();

    const enrollment: Enrollment = {
      id: await this.db.nextId('enrollments'),
      userId: dto.userId,
      courseId: dto.courseId,
      courseName: course.name,
      price: course.price,
      enrolledAt: new Date().toISOString(),
    };

    try {
      // insertOne adds _id to the object it is given, so insert a copy.
      await this.enrollments.insertOne({ ...enrollment });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) throw this.alreadyEnrolled();
      throw error;
    }
    this.logger.log(
      `User ${enrollment.userId} enrolled in course ${enrollment.courseId}`,
    );
    return enrollment;
  }

  async remove(id: number) {
    const result = await this.enrollments.deleteOne({ id });
    if (result.deletedCount === 0) {
      this.logger.log(`Enrollment not found: ${id}`);
      throw new NotFoundException('Enrollment not found');
    }
    this.logger.log(`Enrollment deleted: ${id}`);
    return { id };
  }

  private alreadyEnrolled() {
    return new ConflictException('User is already enrolled in this course');
  }

  /** GET a resource from another service and unwrap the `{ data }` envelope. */
  private async fetchFromService(
    urlKey: string,
    path: string,
    label: 'User' | 'Course',
  ): Promise<unknown> {
    const unavailable = () =>
      new ServiceUnavailableException(`${label} service is unavailable`);
    const baseUrl = this.config.get<string>(urlKey);
    if (!baseUrl) throw unavailable();

    let response: Response;
    try {
      response = await fetch(`${baseUrl}${path}`, {
        signal: AbortSignal.timeout(5000),
      });
    } catch {
      throw unavailable();
    }

    if (response.status === 404) {
      throw new BadRequestException(`${label} does not exist`);
    }
    if (!response.ok) throw unavailable();

    try {
      const body = (await response.json()) as { data?: unknown };
      if (body?.data === undefined || body.data === null) throw new Error('no data');
      return body.data;
    } catch {
      throw unavailable();
    }
  }
}
