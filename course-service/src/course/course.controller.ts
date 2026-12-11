import { Controller, Get, Param, ParseIntPipe, Post, Body, Patch, Delete } from '@nestjs/common';
import { CourseService } from './course.service.js';
import { CourseDTO } from './dto/course.dto.js';
import { UpdateCourseDTO } from './dto/update-course.dto.js';

@Controller('courses')
export class CourseController {
    constructor(private readonly courseService: CourseService) {}

    // GET /courses
    @Get()
    getAllCourses(){
        return this.courseService.getAllCourses();
    }

    // GET /courses/:id
    @Get(':id')
    getCourseById(@Param('id', ParseIntPipe) id: number) {
        return this.courseService.getById(id);
    }

    // POST /courses
    @Post()
    createCourse(@Body() courseDto: CourseDTO) {
        return this.courseService.createCourse(courseDto);
    }

    // PATCH /courses/:id
    @Patch(':id')
    updateCourse(@Param('id', ParseIntPipe) id: number, @Body() courseDto: UpdateCourseDTO) {
        return this.courseService.updateCourse(id, courseDto);
    }

    // DELETE /courses/:id
    @Delete(':id')
    deleteCourse(@Param('id', ParseIntPipe) id: number){
        return this.courseService.deleteCourse(id);
    }
}
