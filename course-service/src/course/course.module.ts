import { Module } from '@nestjs/common';
import { CourseController } from './course.controller.js';
import { CourseService } from './course.service.js';
import { CourseLogger } from './course.logger.js';
import { DatabaseService } from '../database.js';

@Module({
  controllers: [CourseController],
  providers: [CourseService, CourseLogger, DatabaseService]
})
export class CourseModule {}
