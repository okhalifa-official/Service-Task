import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { GatewayService } from './gateway.service';

@Controller('courses')
export class CoursesController {
  constructor(private readonly gateway: GatewayService) {}

  @Get()
  getAll() { return this.gateway.forward('courses', 'GET'); }

  @Get(':id')
  getOne(@Param('id') id: string) { return this.gateway.forward('courses', 'GET', `/${encodeURIComponent(id)}`); }

  @Post()
  create(@Body() body: unknown) { return this.gateway.forward('courses', 'POST', '', body); }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: unknown) { return this.gateway.forward('courses', 'PATCH', `/${encodeURIComponent(id)}`, body); }

  @Delete(':id')
  remove(@Param('id') id: string) { return this.gateway.forward('courses', 'DELETE', `/${encodeURIComponent(id)}`); }
}
