import {
  BadGatewayException, HttpException, Injectable,
  InternalServerErrorException, ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

type ServiceName = 'users' | 'courses' | 'enrollments';

@Injectable()
export class GatewayService {
  constructor(private readonly config: ConfigService) {}

  async forward(service: ServiceName, method: string, path = '', body?: unknown) {
    // Only predefined destinations can be reached through this gateway.
    const keys = {
      users: 'USER_SERVICE_URL',
      courses: 'COURSE_SERVICE_URL',
      enrollments: 'ENROLLMENT_SERVICE_URL',
    };
    const baseUrl = this.config.get<string>(keys[service]);
    if (!baseUrl) throw new InternalServerErrorException('Missing service URL configuration');

    let response: Response;
    try {
      response = await fetch(`${baseUrl}/${service}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(5000),
      });
    } catch {
      throw new ServiceUnavailableException(`${service} service is unavailable`);
    }

    // Each service owns its error messages; return them through the gateway.
    let result: unknown;
    try {
      const text = await response.text();
      // A successful response with no body is treated as null, not as an error.
      result = text.trim() === '' && response.ok ? null : JSON.parse(text);
    } catch {
      throw new BadGatewayException('Service returned an invalid response');
    }
    if (!response.ok) throw new HttpException(result as object, response.status);
    return result;
  }
}
