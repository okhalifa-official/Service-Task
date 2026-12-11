# Lab 6 - NestJS microservices + API Gateway (CS425)

Sources: `#6-Lab.pptx` (43 slides, "Week 06 NestJS Microservices", Eng. Mohamed Soltan) and `Week_6_NestJS_Microservices/` (the `.zip` has the same 72-file listing as the folder (file list compared, contents not diffed); the folder was used). Read: README.md, backend/Steps.txt, backend/Atlas_Setup.md, backend/smoke-test.mjs, all `src/` of api-gateway, users-service, products-service, orders-service, and frontend `lib/` + `app/` pages. `.env` files were deliberately not read; only `.env.example` key names. Secrets shown below are placeholders.

## 1. Concepts taught
- Week 5 (one NestJS process, one port, modules in one app) -> Week 6 (one NestJS app per feature). A service is independent if it has its own lifecycle, responsibility and explicit interface (own `package.json`, `.env`, port, DB, deployment). A different port alone is not enough. Services talk by requests, never by reading another service's DB.
- Architecture: Next.js :3000 -> **API Gateway :4000** (routes only, NO database, owns CORS) -> Users :4001 (`users_db`), Products :4002 (`products_db`), Orders :4003 (`orders_db`). Orders also calls Users and Products directly by HTTP. Frontend must call ONLY :4000, never :4001-4003.
- Transport = plain HTTP/REST with global `fetch()` (Node 22 built-in). NO `@nestjs/microservices`, NO `ClientProxy`, NO `HttpModule`/axios, NO message broker. Slides 34-37 present `ClientProxy.send()` / `@MessagePattern()` / TCP / RabbitMQ and `send()` vs `emit()` as OPTIONAL, conceptual, "NOT implemented in the supplied ZIP". Quiz Q5: "Does the uploaded code implement @MessagePattern()?" -> No.
- CORS enabled only in the gateway (browser-enforced; server-to-server fetch has no CORS).
- Fault isolation: stop Products -> `GET /products` and `POST /orders` give 503, `GET /users` still works.
- Database per service on one Atlas cluster: separate logical DBs, same cluster; DB-name separation is not an authorization boundary (use per-service least-privilege DB users in production).
- Public numeric `id` (via a `counters` collection) coexists with Mongo `_id` (hidden with projection `{ _id: 0 }`).
- Honest limitations the lab states: no auth, no stock decrement/reservation on order, gateway drops query strings, timeouts reported as 503 not 504, no retries/tracing, CORS is not a firewall, DTOs are plain classes with explicit hand validation ("no validation library yet").

## 2. Ports, env vars, URLs
| App | Port | DB | `.env` keys |
|---|---|---|---|
| api-gateway | 4000 | none | `PORT`, `FRONTEND_ORIGIN=http://localhost:3000`, `USERS_SERVICE_URL=http://localhost:4001`, `PRODUCTS_SERVICE_URL=http://localhost:4002`, `ORDERS_SERVICE_URL=http://localhost:4003` |
| users-service | 4001 | `users_db` | `PORT`, `MONGODB_URI=<your-atlas-uri>`, `MONGODB_DB_NAME=users_db` |
| products-service | 4002 | `products_db` | `PORT`, `MONGODB_URI=<your-atlas-uri>`, `MONGODB_DB_NAME=products_db` |
| orders-service | 4003 | `orders_db` | `PORT`, `MONGODB_URI`, `MONGODB_DB_NAME=orders_db`, `USERS_SERVICE_URL=http://localhost:4001`, `PRODUCTS_SERVICE_URL=http://localhost:4002` |
| frontend (Next.js) | 3000 | - | `.env.local`: `NEXT_PUBLIC_API_URL=http://localhost:4000` |

Rules: each app has own `.env` + `.env.example` (placeholders only, password written as `<db_password>`, URL-encode special chars); `.env`/`.env.local` are git-ignored (root `.gitignore`: `**/node_modules/`, `**/dist/`, `**/.next/`, `**/.env`, `**/.env.local`, `*.log`, `.DS_Store`); changing `.env` requires restart; the gateway has no Mongo credentials; service URLs live in the gateway `.env` (and orders `.env`), not hardcoded.

## 3. CLI commands (exact)
Five terminals, `npm install` separately in each app:
```
cd backend/users-service    && npm install && npm run start:dev   # check http://localhost:4001/users
cd backend/products-service && npm install && npm run start:dev   # :4002/products
cd backend/orders-service   && npm install && npm run start:dev   # :4003/orders
cd backend/api-gateway      && npm install && npm run start:dev   # :4000/users, /products, /orders
cd frontend                 && npm install && npm run dev         # http://localhost:3000
cd backend && npm run test:smoke                                   # node smoke-test.mjs (writes demo data to Atlas)
```
Production-style: `npm run build` then `npm start` (`node dist/main.js`) inside EACH app. Backend app scripts: `start:dev` = `nest start --watch`, `build` = `nest build`, `start` = `node dist/main.js`. Frontend: `dev`/`build`/`start` = `next dev|build|start`. `backend/package.json` is a non-installable workspace stub holding only `test:smoke`.
Dependencies: gateway `@nestjs/common|core|platform-express|config`, `reflect-metadata`, `rxjs`; each domain service adds `mongodb` (^6, official driver, NOT mongoose). Frontend: `next` 16, `react` 19. Node >= 22.22.3 (24 LTS recommended). TS 6, Nest 12.

## 4. Structure
```
Week_6_NestJS_Microservices/
  README.md  .gitignore
  backend/ Steps.txt  Atlas_Setup.md  smoke-test.mjs  package.json
    api-gateway/src/      main.ts app.module.ts gateway.service.ts logger.middleware.ts
                          health.controller.ts users.controller.ts products.controller.ts orders.controller.ts
    users-service/src/    main.ts app.module.ts database.ts health.controller.ts
                          users/ users.module.ts users.controller.ts users.service.ts dto/create-user.dto.ts
    products-service/src/ (same shape) products/ ... dto/create-product.dto.ts update-product.dto.ts
    orders-service/src/   (same shape) orders/ ... dto/create-order.dto.ts
    each app: .env .env.example package.json tsconfig.json nest-cli.json
  frontend/ app/{layout,page}.tsx app/{users,products,orders}/page.tsx lib/api.ts lib/types.ts .env.local(.example)
```
Note the placement difference: gateway files are flat in `src/`; domain services have `database.ts` and `health.controller.ts` at `src/` root plus a feature folder. `database.ts` is a `DatabaseService` class and is duplicated per service (no shared library). tsconfig/nest-cli identical across apps (`module commonjs`, `target ES2022`, `strict`, decorators on; nest-cli `deleteOutDir: true`).

## 5. Gateway (verbatim)
`main.ts` - env-driven CORS and port:
```ts
const app = await NestFactory.create(AppModule);
const config = app.get(ConfigService);
app.enableCors({ origin: config.get<string>('FRONTEND_ORIGIN') || 'http://localhost:3000' });
const port = Number(config.get<string>('PORT') || 4000);
await app.listen(port);
console.log('api-gateway running at http://localhost:' + port);
```
`app.module.ts`:
```ts
@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true })],
  controllers: [HealthController, UsersController, ProductsController, OrdersController],
  providers: [GatewayService],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) { consumer.apply(LoggerMiddleware).forRoutes('*'); }
}
```
`gateway.service.ts` - the single forwarding function (fetch, fixed service allow-list, 5 s timeout):
```ts
async forward(service: 'users'|'products'|'orders', method: string, path = '', body?: unknown) {
  // Only predefined destinations can be reached through this gateway.
  const keys = { users: 'USERS_SERVICE_URL', products: 'PRODUCTS_SERVICE_URL', orders: 'ORDERS_SERVICE_URL' };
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
  } catch { throw new ServiceUnavailableException(`${service} service is unavailable`); }
  let result: unknown;
  try { result = await response.json(); }
  catch { throw new BadGatewayException('Service returned an invalid response'); }
  if (!response.ok) throw new HttpException(result as object, response.status);   // pass downstream error through
  return result;
}
```
Gateway controllers (one per feature, only routing; `body: unknown`, ids URL-encoded):
```ts
@Controller('products')
export class ProductsController {
  constructor(private readonly gateway: GatewayService) {}
  @Get()          getAll() { return this.gateway.forward('products', 'GET'); }
  @Get(':id')     getOne(@Param('id') id: string) { return this.gateway.forward('products', 'GET', `/${encodeURIComponent(id)}`); }
  @Post()         create(@Body() body: unknown) { return this.gateway.forward('products', 'POST', '', body); }
  @Patch(':id')   update(@Param('id') id: string, @Body() body: unknown) { return this.gateway.forward('products', 'PATCH', `/${encodeURIComponent(id)}`, body); }
  @Delete(':id')  remove(@Param('id') id: string) { return this.gateway.forward('products', 'DELETE', `/${encodeURIComponent(id)}`); }
}
```
Route surface at the gateway: users GET, GET/:id, POST, DELETE/:id; products GET, GET/:id, POST, PATCH/:id, DELETE/:id; orders GET, GET/:id, POST (no update/delete). Query strings are NOT forwarded (slide 16 shows an optional `@Query()` + `URLSearchParams` improvement).
`logger.middleware.ts`:
```ts
@Injectable()
export class LoggerMiddleware implements NestMiddleware {
  use(req: Request, _res: Response, next: NextFunction) {
    console.log(`[Gateway] ${req.method} ${req.originalUrl}`);
    next();
  }
}
```
Logger exists only in the gateway (domain services have no middleware). `health.controller.ts` (identical in every app, `service` string differs):
```ts
@Controller('health')
export class HealthController {
  @Get() check() { return { service: 'api-gateway', status: 'ok' }; }
}
```
Gateway health is liveness only (does not probe downstream); smoke test asserts `status === 'ok'`.

## 6. Domain service pattern (users-service shown; products/orders identical shape)
`main.ts`: no CORS ("called by the API Gateway, not the browser"):
```ts
const app = await NestFactory.create(AppModule);
const config = app.get(ConfigService);
const port = Number(config.get<string>('PORT') || 4001);
await app.listen(port);
console.log('users-service running at http://localhost:' + port);
```
`app.module.ts`: `imports: [ConfigModule.forRoot({ isGlobal: true }), UsersModule], controllers: [HealthController]`.
`users.module.ts`: `controllers: [UsersController], providers: [DatabaseService, UsersService]` (DatabaseService is provided by the feature module).
Controller (thin; `Number(id)`; DTO via `@Body()`), Controller path equals what the gateway appends (`/users`):
```ts
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}
  @Get()        getAll() { return this.users.getAll(); }
  @Get(':id')   getOne(@Param('id') id: string) { return this.users.getOne(Number(id)); }
  @Post()       create(@Body() dto: CreateUserDto) { return this.users.create(dto); }
  @Delete(':id') remove(@Param('id') id: string) { return this.users.remove(Number(id)); }
}
```
DTOs (plain classes, comment: "checked explicitly by the service (no validation library yet)"):
```ts
export class CreateUserDto { name!: string; email!: string; }
export class CreateProductDto { name!: string; price!: number; stock!: number; }
export class UpdateProductDto { name?: string; price?: number; stock?: number; }
export class CreateOrderDto { userId!: number; productId!: number; quantity!: number; }
```
Service (async, uses `DatabaseService`, manual validation, Nest exceptions):
```ts
@Injectable()
export class UsersService {
  constructor(private readonly db: DatabaseService) {}
  async getAll() { return this.db.collection<User>('users').find({}, { projection: { _id: 0 } }).sort({ id: 1 }).toArray(); }
  async getOne(id: number) {
    if (!Number.isInteger(id) || id < 1) throw new BadRequestException('Invalid user ID');
    const user = await this.db.collection<User>('users').findOne({ id }, { projection: { _id: 0 } });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }
  async create(dto: CreateUserDto) {
    if (!dto || typeof dto.name !== 'string' || !dto.name.trim()) throw new BadRequestException('name is required');
    if (typeof dto.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dto.email.trim())) throw new BadRequestException('Valid email is required');
    // ...lowercases email, findOne duplicate -> ConflictException('Email already exists')
    const user: User = { id: await this.db.nextId('users'), name, email };
    try { await users.insertOne(user); }
    catch (error) { if ((error as { code?: number }).code === 11000) throw new ConflictException('Email already exists'); throw error; }
    return this.getOne(user.id);
  }
  async remove(id: number) { await this.getOne(id); await this.db.collection<User>('users').deleteOne({ id }); return { message: 'User deleted' }; }
}
```
Products: `validate()` requires `name` non-empty string, `price` finite number >= 0, `stock` integer >= 0; `update` requires at least one field, merges with `??`, re-validates, `$set`. Orders `getAll` sorts newest first (`id: -1`). Status codes used: 400 (bad input/not enough stock/referenced user or product not found), 404, 409 (duplicate email), 503/502 (downstream).

## 7. Database layer (`src/database.ts`, MongoDB Atlas via official `mongodb` driver)
Not Mongoose, no schemas. `DatabaseService implements OnModuleInit, OnModuleDestroy`:
```ts
const uri = this.config.get<string>('MONGODB_URI');
const dbName = this.config.get<string>('MONGODB_DB_NAME');
if (!uri || !dbName || uri.includes('<db_password>')) {
  throw new Error('Set MONGODB_URI (with real credentials) and MONGODB_DB_NAME in this service .env');
}
this.client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
try {
  await this.client.connect();
  this.database = this.client.db(dbName);          // explicit DB selection per service
  await this.database.command({ ping: 1 });
  const items = this.collection('users');
  await items.createIndex({ id: 1 }, { unique: true });
  await items.createIndex({ email: 1 }, { unique: true });   // users only
  // seed if empty: users Sara/Omar, products Keyboard(450,10)/Mouse(220,20); orders no seed
  // counters: updateOne({ _id: 'users' }, { $max: { value: lastId } }, { upsert: true })
  console.log(`Connected to MongoDB Atlas database: ${dbName}`);
} catch (error) { await this.client.close(); throw error; }   // missing creds/failed connect aborts startup
collection<T extends Document = Document>(name: string): Collection<T> { /* throws if not ready */ }
async nextId(name: string) { /* findOneAndUpdate({_id:name},{$inc:{value:1}},{upsert:true,returnDocument:'after'}) -> counter.value */ }
async onModuleDestroy() { await this.client?.close(); }
```
Each service has its own copy and its own `counters` collection. Atlas setup: create a DB user (not the Atlas login), allow your IP in Network Access, copy hostname from Connect -> Drivers, URL-encode password; DB/collections are created on first write; log line "Connected to MongoDB Atlas database: ..." confirms.

## 8. Inter-service call (Orders -> Users/Products), `orders.service.ts`
`create(dto)`: (1) validate `userId`, `productId`, `quantity` are positive integers; (2) GET Users `/users/:id`; (3) GET Products `/products/:id`; (4) `product.stock >= quantity` else `BadRequestException('Not enough stock')`; (5) `totalPrice = Math.round(price * quantity * 100) / 100`; (6) `nextId('orders')` + insert into `orders_db`. Stock is NOT decremented (README/UI say so; note the smoke test label "stock updates" refers only to PATCH /products).
```ts
private async getFromService(urlKey: string, path: string, label: string): Promise<unknown> {
  const baseUrl = this.config.get<string>(urlKey);
  if (!baseUrl) throw new ServiceUnavailableException(`${label} service is not configured`);
  let response: Response;
  try { response = await fetch(`${baseUrl}${path}`, { signal: AbortSignal.timeout(5000) }); }
  catch { throw new ServiceUnavailableException(`${label} service is unavailable`); }
  if (response.status === 404) throw new BadRequestException(`${label} does not exist`);
  if (!response.ok) throw new ServiceUnavailableException(`${label} service returned an error`);
  try { return await response.json(); }
  catch { throw new ServiceUnavailableException(`${label} service returned invalid JSON`); }
}
```
Orders injects `ConfigService` + `DatabaseService`; calls services directly (not via the gateway) using `USERS_SERVICE_URL`/`PRODUCTS_SERVICE_URL` from its own `.env`.

## 9. Error handling table (gateway behavior)
Service offline or 5 s timeout -> `ServiceUnavailableException` 503; non-JSON downstream -> `BadGatewayException` 502; downstream 4xx/5xx -> same status and body re-thrown with `HttpException(result, status)`; missing URL env -> 500. Suggested (not implemented) improvement: 504 for true timeouts.

## 10. Frontend (`frontend/lib/api.ts`, verbatim core)
```ts
const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, { ...options, cache: 'no-store',
      headers: { 'Content-Type': 'application/json', ...options?.headers } });
  } catch { throw new Error('Cannot connect to API Gateway. Is port 4000 running?'); }
  const data = await response.json();
  if (!response.ok) {
    const message = data?.message;
    throw new Error(Array.isArray(message) ? message.join(', ') : message || 'Request failed');
  }
  return data as T;
}
```
`lib/types.ts` holds `User`, `Product`, `Order` types. Pages (`'use client'`) use `useState`, `useEffect(() => { void load(); }, [])`, `api<T>('/users')`, `api('/users', { method: 'POST', body: JSON.stringify({...}) })` with `Number()` conversion of numeric form fields, `busy`/`error` state, `<p className="error" role="alert">`, `Promise.all` on the orders page, and DELETE/PATCH via `api('/products/${id}', { method: 'PATCH', ... })`. Only the gateway URL is used.

## 11. Smoke test (`backend/smoke-test.mjs`)
Node built-in `fetch`, base `process.env.GATEWAY_URL || 'http://localhost:4000'`, helper `request(path, method, body)` throwing on non-ok, `check(cond, label)` printing `PASS:`. Sequence: `/health` status ok; GET /users, /products, /orders return arrays; POST user (unique `smoke${Date.now()}@example.com`); POST product `{name, price: 50, stock: 5}`; PATCH stock -> 8; POST order qty 2 -> `totalPrice === 100`; GET order -> userId matches. On failure prints the error, a hint that all four apps must run on 4000-4003, and sets `process.exitCode = 1`.

## 12. Lab exercises (Steps.txt)
Stop Products -> gateway 503, Users still works; change Users PORT to 4101 and update gateway URL; create user+product+order; inspect three DBs in Atlas Data Explorer; order more than stock -> 400; bonus: add a new GET endpoint in a service and in its gateway controller. Postman bodies: `{"name":"Nora","email":"nora@example.com"}`, `{"name":"SSD","price":1250,"stock":8}`, `{"stock":15}`, `{"userId":1,"productId":1,"quantity":2}`. Browser DevTools Network tab must show only :4000.

## 13. Gaps / things the lab itself says are out of scope (do not penalize, but upgrades are legitimate)
Authentication/authorization, `ValidationPipe`/`class-validator`, query-string forwarding, stock decrement, retries/circuit-breaking, 504 vs 503, readiness checks (downstream), centralized logs/tracing, rate limiting, HTTPS/private networking, per-service least-privilege DB users, shared code (DatabaseService is copy-pasted), Docker, automated unit/e2e tests, `@nestjs/microservices` TCP/RabbitMQ (conceptual only).

## Checklist: what a project following this lab should exhibit
- [ ] Separate NestJS app per concern: `api-gateway` + one app per domain (users/products/orders), each with its own `package.json`, `tsconfig.json`, `nest-cli.json`, `.env`, `.env.example`, and scripts `start:dev`/`build`/`start`.
- [ ] Distinct ports from env: gateway 4000, users 4001, products 4002, orders 4003 (`Number(config.get('PORT') || default)`), frontend 3000.
- [ ] Gateway has no DB driver/credentials; it holds `USERS_SERVICE_URL`, `PRODUCTS_SERVICE_URL`, `ORDERS_SERVICE_URL`, `FRONTEND_ORIGIN`; `app.enableCors({ origin: FRONTEND_ORIGIN || 'http://localhost:3000' })` set only on the gateway.
- [ ] A single `GatewayService.forward(service, method, path, body)` using `fetch` + `AbortSignal.timeout(5000)`, fixed service-name -> env-key map, `encodeURIComponent` on ids, and per-feature gateway controllers that only call `forward()`.
- [ ] Gateway error mapping: unreachable/timeout -> 503 `ServiceUnavailableException`, invalid JSON -> 502 `BadGatewayException`, downstream error status/body passed through via `HttpException(result, status)`.
- [ ] `LoggerMiddleware` in the gateway applied via `consumer.apply(LoggerMiddleware).forRoutes('*')`, logging `[Gateway] METHOD originalUrl`.
- [ ] `GET /health` on the gateway AND every service returning `{ service: '<name>', status: 'ok' }`.
- [ ] `ConfigModule.forRoot({ isGlobal: true })` (`@nestjs/config`) in every app; config read via `ConfigService`, not hardcoded.
- [ ] Each domain service: `main.ts`, `app.module.ts`, `health.controller.ts`, `database.ts` (`DatabaseService` with `OnModuleInit`/`OnModuleDestroy`, `MongoClient`, `client.db(MONGODB_DB_NAME)`, ping, unique indexes, numeric id via `counters`/`nextId()`), and a feature folder with module/controller/service/`dto/`.
- [ ] Database per service on the same Atlas cluster (`users_db`, `products_db`, `orders_db`), selected by `MONGODB_DB_NAME`; startup fails fast with a clear message if `MONGODB_URI`/`MONGODB_DB_NAME` missing or still contains `<db_password>`; `_id` hidden via `{ projection: { _id: 0 } }`.
- [ ] Controllers thin (`Number(id)` + `@Body() dto`), services do validation with explicit checks and throw `BadRequestException`/`NotFoundException`/`ConflictException`; DTOs are plain classes (lab uses no class-validator; adding `ValidationPipe` is an upgrade, not a requirement).
- [ ] Orders validates input, then calls Users and Products over HTTP via `fetch` (timeout 5 s; 404 -> 400 "X does not exist"; other failure -> 503), checks `stock >= quantity`, computes `totalPrice`, saves only to `orders_db`; never opens the other services' databases.
- [ ] Frontend `lib/api.ts` wraps `fetch` to `NEXT_PUBLIC_API_URL` (default `http://localhost:4000`), `cache: 'no-store'`, JSON header, friendly "Cannot connect to API Gateway" error, joins array `message`; browser requests only hit :4000.
- [ ] `backend/smoke-test.mjs` (or equivalent) runs against the gateway: health, list endpoints, create user/product, PATCH stock, create order and verify total; exposed as `npm run test:smoke`.
- [ ] `.env`/`.env.local` git-ignored, only `.env.example` with placeholders committed; no real Atlas URI or password in the repo; README/Steps document start order (services, gateway, frontend) and Atlas setup (DB user, IP allow-list, URL-encoded password).
