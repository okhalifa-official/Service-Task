// Validation (class-validator) for the REST room routes; the same room rule as the socket events.
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Matches, Max, Min } from 'class-validator';

export class RoomParamDto {
  @Matches(/^[a-z0-9-]{2,30}$/, { message: 'room must be 2-30 chars of a-z, 0-9 or -' })
  room!: string;
}

export class MessagesQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  after?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}
