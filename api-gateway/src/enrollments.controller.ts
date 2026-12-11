import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { GatewayService } from './gateway.service';

@Controller('enrollments')
export class EnrollmentsController {
  constructor(private readonly gateway: GatewayService) {}

  @Get()
  getAll() { return this.gateway.forward('enrollments', 'GET'); }

  @Get(':id')
  getOne(@Param('id') id: string) { return this.gateway.forward('enrollments', 'GET', `/${encodeURIComponent(id)}`); }

  @Post()
  create(@Body() body: unknown) { return this.gateway.forward('enrollments', 'POST', '', body); }

  @Delete(':id')
  remove(@Param('id') id: string) { return this.gateway.forward('enrollments', 'DELETE', `/${encodeURIComponent(id)}`); }
}
