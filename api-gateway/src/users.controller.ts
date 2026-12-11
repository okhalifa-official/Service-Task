import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { GatewayService } from './gateway.service';

@Controller('users')
export class UsersController {
  constructor(private readonly gateway: GatewayService) {}

  @Get()
  getAll() { return this.gateway.forward('users', 'GET'); }

  @Get(':id')
  getOne(@Param('id') id: string) { return this.gateway.forward('users', 'GET', `/${encodeURIComponent(id)}`); }

  @Post()
  create(@Body() body: unknown) { return this.gateway.forward('users', 'POST', '', body); }

  // Must stay above the :id routes, otherwise "login" is matched as an id.
  @Post('login')
  @HttpCode(200)
  login(@Body() body: unknown) { return this.gateway.forward('users', 'POST', '/login', body); }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: unknown) { return this.gateway.forward('users', 'PATCH', `/${encodeURIComponent(id)}`, body); }

  @Delete(':id')
  remove(@Param('id') id: string) { return this.gateway.forward('users', 'DELETE', `/${encodeURIComponent(id)}`); }
}
