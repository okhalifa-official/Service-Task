import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { UserService } from './user.service.js';
import { UserDTO } from './dto/user.dto.js';
import { LoginDTO } from './dto/login.dto.js';
import { UpdateUserDTO } from './dto/update-user.dto.js';

@Controller('users')
export class UserController {
  constructor(private readonly userService: UserService) {}

  // GET /users
  @Get()
  getAllUsers() {
    return this.userService.getAllUsers();
  }

  // POST /users/login (declared before the ':id' routes)
  @Post('login')
  @HttpCode(200)
  login(@Body() loginDto: LoginDTO) {
    return this.userService.login(loginDto.email, loginDto.password);
  }

  // GET /users/:id
  @Get(':id')
  getUserById(@Param('id', ParseIntPipe) id: number) {
    return this.userService.getById(id);
  }

  // POST /users
  @Post()
  createUser(@Body() userDto: UserDTO) {
    return this.userService.createUser(userDto);
  }

  // PATCH /users/:id
  @Patch(':id')
  updateUser(@Param('id', ParseIntPipe) id: number, @Body() userDto: UpdateUserDTO) {
    return this.userService.updateUser(id, userDto);
  }

  // DELETE /users/:id
  @Delete(':id')
  deleteUser(@Param('id', ParseIntPipe) id: number) {
    return this.userService.deleteUser(id);
  }
}
