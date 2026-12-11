import { Module } from '@nestjs/common';
import { EnrollmentController } from './enrollment.controller.js';
import { EnrollmentService } from './enrollment.service.js';
import { EnrollmentLogger } from './enrollment.logger.js';
import { DatabaseService } from '../database.js';

@Module({
  controllers: [EnrollmentController],
  providers: [EnrollmentService, EnrollmentLogger, DatabaseService],
})
export class EnrollmentModule {}
