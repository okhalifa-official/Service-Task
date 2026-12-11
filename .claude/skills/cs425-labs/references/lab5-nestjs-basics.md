# Lab 5 - NestJS basics (CS425 Service-Oriented Computing)

Sources: `#5-Lab.pptx` (52 slides, "Introduction to NestJS", Eng. Mohamed Soltan), `Create your first NestJS project.txt` (CLI-generator route, "1st Way"), and `NestJS_Introduction.rar` (extracted project `NestJS_Task_Management_Simple`, a single-process in-memory Task API). Slide speaker notes are empty in the file, so the "answers" to the knowledge check are not available.

## 1. Concepts taught
- NestJS = TypeScript-friendly Node.js framework giving a fixed structure: Modules, Controllers, Providers/Services, Dependency Injection (DI), decorators. Uses Express under the hood (`@nestjs/platform-express`).
- Next.js (UI, port 3000) vs NestJS (backend API, port 4000): different jobs, talk over HTTP + JSON.
- Module = labeled feature folder (`@Module({controllers, providers, imports})`). Controller = thin HTTP front desk (routes, reads `@Param`/`@Body`, delegates). Service = logic/data (`@Injectable()`). DI: NestJS constructs the service and injects it through the controller constructor; never write `new TasksService()`.
- Request path: Client -> Middleware (logs) -> Guard (checks `x-api-key`) -> Controller -> Service -> in-memory array -> JSON response.
- DTO = Data Transfer Object, a class describing the shape of a request body. **The lab explicitly teaches that a plain DTO does NOT validate at runtime** ("MYTH: DTOs validate JSON by themselves"). Validation is done by hand inside the service. `class-validator`/`ValidationPipe` are explicitly NOT used (README: "No Swagger, separate DTO classes, class-validator, database, JWT, Jest").
- Route params arrive as strings; convert with `Number(id)`.
- In-memory storage resets on restart (3 seed tasks restored).
- HTTP status codes taught: 200 OK, 201 Created (POST), 400 Bad Request (invalid body), 401 Unauthorized (bad/missing key), 404 Not Found.
- Tooling: Postman (Body > raw > JSON, header `x-api-key: secret`).
- The x-api-key guard with hardcoded `'secret'` is flagged as "classroom demo, not production security" and "not for browser-side production code".

## 2. CLI commands (exact)
From `Create your first NestJS project.txt` (generator route, titled "Create your first NESTJS (Microservices) Project"):
```
npm i -g @nestjs/cli
nest -v
nest new product          # choose "npm"
cd product
npm run start             # creates dist/
npm install --save @nestjs/mongoose mongoose dotenv
npm run start:dev         # watch mode, "for better compiling"
```
Other steps from that text: create `.env` (Mongo URL, PORT); rename `@Controller()` -> `@Controller('product')`; rename `AppController` -> `ProductController` (and in `app.module.ts`); tip: put `/* eslint-disable prettier/prettier */` at top of files to silence lint errors; change service return text to `'My Product Microservices'`. Generated files explained: `app.controller.spec.ts` (tests, deletable), `app.controller.ts`, `app.module.ts`, `app.service.ts`, `main.ts` (uses `NestFactory`).
Note: this txt suggests `@nestjs/mongoose` + `mongoose` + `dotenv`, but Lab 6 actually uses the official `mongodb` driver + `@nestjs/config` (see lab 6 file).

From the PPT/rar (supplied-code route): `node -v`, `npm install`, `npm run start:dev` (`nest start --watch`). Also `npm run build` (`nest build`) and `npm start` (`node dist/main.js`). Node >= 22.22.3.

## 3. Project structure (rar project)
```
NestJS_Task_Management_Simple/
  package.json  nest-cli.json  tsconfig.json  Steps.txt  README.md  .gitignore
  src/
    main.ts
    app.module.ts
    common/ auth.guard.ts  logger.middleware.ts
    tasks/  tasks.module.ts  tasks.controller.ts  tasks.service.ts
            dto/ create-task.dto.ts  update-task.dto.ts
```
Note: README and Steps.txt in the rar are an older revision (say "5 files, no DTO files, no guard, empty list at start"); the `src/` code and the PPT are newer (DTOs + guard + logger + 3 seed tasks). Treat `src/` + PPT as authoritative.

Dependencies: `@nestjs/common`, `@nestjs/core`, `@nestjs/platform-express` (^12), `reflect-metadata`, `rxjs`; dev: `@nestjs/cli`, `@types/express`, `@types/node`, `typescript`. Scripts: `start:dev`, `build`, `start`. tsconfig: `module: commonjs`, `target: ES2022`, `experimentalDecorators`, `emitDecoratorMetadata`, `strict`, `outDir ./dist`. nest-cli.json: `collection @nestjs/schematics`, `sourceRoot src`.

## 4. Canonical code (verbatim from the lab)

`src/main.ts`
```ts
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableCors({ origin: 'http://localhost:3000' });
  await app.listen(4000);
  console.log('API: http://localhost:4000/tasks');
}
bootstrap();
```

`src/app.module.ts` (feature module import + logger middleware on all routes)
```ts
@Module({ imports: [TasksModule] })
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(LoggerMiddleware).forRoutes('*');
  }
}
```

`src/tasks/tasks.module.ts`
```ts
@Module({
  controllers: [TasksController],
  providers: [TasksService],
})
export class TasksModule {}
```

`src/tasks/tasks.controller.ts`
```ts
@Controller('tasks')
@UseGuards(AuthGuard)
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}
  @Get()            getAll() { return this.tasksService.getAll(); }
  @Get(':id')       getOne(@Param('id') id: string) { return this.tasksService.getOne(Number(id)); }
  @Post()           create(@Body() dto: CreateTaskDto) { return this.tasksService.create(dto.title); }
  @Patch(':id')     update(@Param('id') id: string, @Body() dto: UpdateTaskDto) { return this.tasksService.update(Number(id), dto.completed); }
  @Delete(':id')    remove(@Param('id') id: string) { return this.tasksService.remove(Number(id)); }
}
```
(Actual file has each method on its own lines; semantics identical.)

`src/tasks/tasks.service.ts` (manual validation + Nest HTTP exceptions)
```ts
@Injectable()
export class TasksService {
  private tasks: { id: number; title: string; completed: boolean }[] = [ /* 3 seed tasks */ ];
  private nextId = 4;
  getOne(id: number) {
    const task = this.tasks.find((task) => task.id === id);
    if (!task) throw new NotFoundException('Task not found');
    return task;
  }
  create(title: string) {
    if (typeof title !== 'string' || !title.trim()) throw new BadRequestException('Title is required');
    const task = { id: this.nextId++, title: title.trim(), completed: false };
    this.tasks.push(task);
    return task;
  }
  update(id: number, completed: boolean) {
    const task = this.getOne(id);
    if (typeof completed !== 'boolean') throw new BadRequestException('completed must be true or false');
    task.completed = completed;
    return task;
  }
  remove(id: number) {
    this.getOne(id); // ensures it exists
    this.tasks = this.tasks.filter((task) => task.id !== id);
    return { message: 'Task deleted' };
  }
}
```

DTOs (`dto/create-task.dto.ts`, `dto/update-task.dto.ts`): plain classes, definite-assignment `!`, no decorators.
```ts
export class CreateTaskDto { title!: string; }
export class UpdateTaskDto { completed!: boolean; }
```

`src/common/logger.middleware.ts`
```ts
@Injectable()
export class LoggerMiddleware implements NestMiddleware {
  use(req: Request, _res: Response, next: NextFunction) {
    console.log(`${req.method} ${req.url}`);
    next();
  }
}
```
(`Request/Response/NextFunction` imported from `'express'`.)

`src/common/auth.guard.ts`
```ts
@Injectable()
export class AuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    if (req.headers['x-api-key'] !== 'secret') {
      throw new UnauthorizedException('Missing or invalid x-api-key');
    }
    return true;
  }
}
```

## 5. Endpoints and test flow
GET /tasks, GET /tasks/:id, POST /tasks `{"title":"..."}`, PATCH /tasks/:id `{"completed":true}`, DELETE /tasks/:id -> `{"message":"Task deleted"}`. First created task gets id 4. Error probes taught: `POST {}` -> 400; `PATCH {"completed":"yes"}` -> 400; `GET /tasks/999` -> 404; missing header -> 401. Exercise: create 3 tasks (6 total), PATCH task 5, DELETE task 4, GET /tasks/4 explain 404.
Frontend hint (slide 46): server-side `fetch('http://localhost:4000/tasks', { headers: { 'x-api-key': 'secret' } })`; ports 3000 (Next) / 4000 (Nest).

## 6. What Lab 5 does NOT teach (don't expect it)
No database, no Swagger, no `ValidationPipe`/`class-validator`/`class-transformer`, no `@nestjs/config`, no JWT, no Jest tests, no health endpoint, no global exception filter. (DB + config + health arrive in Lab 6.)

## Checklist: what a project following this lab should exhibit
- [ ] Node >= 22 project with `@nestjs/common`, `@nestjs/core`, `@nestjs/platform-express`, `reflect-metadata`, `rxjs`; scripts `start:dev` (`nest start --watch`), `build`, `start` (`node dist/main.js`).
- [ ] `src/main.ts` imports `reflect-metadata`, calls `NestFactory.create(AppModule)`, `app.enableCors({ origin: <frontend origin> })`, then `app.listen(<port>)`.
- [ ] Root `AppModule` imports feature modules and implements `NestModule.configure()` applying a `LoggerMiddleware` with `forRoutes('*')`.
- [ ] Each feature is a folder with `<feature>.module.ts`, `<feature>.controller.ts`, `<feature>.service.ts`, and `dto/` classes; module lists `controllers: [...]` and `providers: [...]`.
- [ ] Controllers are thin: `@Controller('<plural>')`, use `@Get/@Post/@Patch/@Delete`, `@Param('id')` converted via `Number(id)`, `@Body() dto: XDto`, and only call a service method (constructor-injected `private readonly`).
- [ ] Services are `@Injectable()`, hold logic/data, and throw Nest exceptions (`BadRequestException` 400, `NotFoundException` 404, `UnauthorizedException` 401) instead of returning error objects.
- [ ] DTOs are classes (not interfaces) with `!`/`?` fields; input validity is checked explicitly (typeof/trim/range) in the service since DTOs alone do not validate.
- [ ] Logger middleware prints `METHOD url` and calls `next()`.
- [ ] If auth is shown: a `CanActivate` guard applied with `@UseGuards(...)` (lab demo: `x-api-key` header). Hardcoded secret is demo-only; do not treat as production auth.
- [ ] POST returns 201, success PATCH/DELETE/GET return 200, DELETE returns `{ message: '... deleted' }`.
- [ ] tsconfig has `experimentalDecorators` + `emitDecoratorMetadata`; `dist/` and `node_modules/` are git-ignored.
- [ ] (Generator route) `.env` holds PORT and DB URL; secrets are not committed.
