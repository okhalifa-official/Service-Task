import { Injectable } from '@nestjs/common';

@Injectable()
export class EnrollmentLogger {
  log(message: string) {
    console.log(`[EnrollmentService - Log] ${message}`);
  }
}
