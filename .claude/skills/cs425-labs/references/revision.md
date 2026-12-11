# CS425 Lab Revision Notes (Fall 2026, MSA University) - key points

Source: `CS425_Lab_Revision.pdf` (10 pages). It condenses Labs 1-7: SOA, Next.js App Router, NestJS fundamentals, Campus Shop microservices. It is the authoritative statement of what is "expected". Items marked (NOT USED) are explicitly stated as not used in the lab code.

## 1. SOA
- Service = owns one job, exposes a contract, hides its storage. Programs communicate only via requests/responses over the network, never shared memory.
- Style evolution: spaghetti -> OOP -> components -> services.
- Architectures: client-server monolith (one process, one DB, one deploy; crash stops everything) / layered N-tier (DB often shared) / SOA (reusable services with contracts; design approach not deploy rule) / microservices (independently deployed, usually one DB per service, often behind API gateway; more moving parts: network calls, config, failures).
- SOA = design approach; microservices = stricter deploy/ownership style. SOA model: provider publishes, registry lists, consumer finds and calls. NestJS is a framework not an architecture; one Nest app is not a microservice; copying folders/splitting collections does not create services.
- Principles: loose coupling (depend on contract, never on another service's models/files); high cohesion (no user emails in products); reusability (capability implemented once); contract (method+path, JSON fields, status codes, breaking-change rules; framework not part of it).
- Contracts name resources: `POST /users` not `POST /AddUser`. Labs use GET (read), POST (create), PATCH (partial update), DELETE (remove).

### Status codes used in the labs
| Code | Meaning | Lab case |
|---|---|---|
| 200 | OK | successful read/update |
| 201 | Created | POST created resource |
| 400 | Bad Request | invalid body/param (ValidationPipe, ParseIntPipe, failed order checks) |
| 401 | Unauthorized | AuthGuard rejected missing/wrong `x-api-key` |
| 404 | Not Found | resource missing |
| 502 | Bad Gateway | gateway got invalid (non-JSON) reply from a service |
| 503 | Service Unavailable | gateway could not reach service (offline/timeout) |

### REST vs SOAP
SOAP: protocol, operations, XML only in envelope, WSDL, often HTTP, heavier, WS-* / WS-Security, enterprise/banking, errors as SOAP Fault. REST: architectural style, resources (URIs) + HTTP methods, usually JSON (XML/text/HTML possible), optional OpenAPI contract, HTTP, lighter, HTTPS+auth+validation, web/mobile/microservices, errors via HTTP status codes; REST is stateless and GET responses are cacheable. Envelope vs postcard. Style does not determine security; "REST has no contract" is wrong; labs use REST for simplicity.

## 2. Next.js App Router (Next 16.4, Node >= 20.9; University course catalog)
- Route = folder with `page.tsx`; `[id]` dynamic segment; nesting = nested URLs; mapping works both ways (`/about` -> `app/about/page.tsx`).
- `params` is a Promise: `export default async function CoursePage({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; }`
- `import Link from "next/link"` for internal navigation.
- `layout.tsx` wraps pages in folder and below; root layout has `<html>`, header nav, footer, `{children}`; layout persists; declares site-wide metadata.
- Server Components default (run on server, read data directly, no component JS to browser). `"use client"` at top for state, handlers, effects, browser APIs (e.g. `CourseSearch.tsx`). Server Component != SSR (where code runs vs when page renders). Keep client boundary small; `"use client"` does not make whole page CSR.
- Rendering: CSR (browser, interactive/personal, dashboard) / SSR (per request, flight search) / SSG (build time, program page) / ISR (static + regenerate, course catalog). CSR is weakest default for public indexable pages.
- `generateStaticParams()` returns `courses.map((course) => ({ id: course.id }))`. ISR: `export const revalidate = 600` (seconds) or on demand `revalidatePath("/courses")`.
- Metadata: static `metadata` object from layout/page; `title: { default: "University Course Catalog", template: "%s | University Course Catalog" }`; `generateMetadata({ params })` for dynamic routes; canonical via `alternates.canonical`; Google ignores meta keywords.

## 3. NestJS fundamentals (Task API on :4000, Next.js frontend on :3000)
`main.ts`: `NestFactory.create(AppModule)`; `app.enableCors({ origin: 'http://localhost:3000' })`; `app.useGlobalPipes(new ValidationPipe())`.

| Block | Decorator/interface | Responsibility |
|---|---|---|
| Module | `@Module` | groups controllers + providers |
| Controller | `@Controller('tasks')` | maps routes to handlers; NO business logic |
| Service | `@Injectable()` | business logic + data access; injected into controllers |
| DTO | class + class-validator | request data shape |
| Middleware | `NestMiddleware` | runs first on matching requests (logging); must call `next()` |
| Guard | `CanActivate` | decides whether request proceeds (auth) |
| Pipe | `PipeTransform` | validate/transform input before handler |
| Interceptor | `NestInterceptor` | wraps handler (before/after, timing) |

- DI: Nest creates the service once and supplies via constructor (`constructor(private tasks: TasksService) {}`); never `new TasksService()`. Module: `@Module({ controllers: [TasksController], providers: [TasksService] })`. Lab service uses in-memory array (3 starter tasks, next id 4; data lost on restart).
- Routes: `GET /tasks` `@Get()`; `GET /tasks/:id` `@Get(':id')` + `@Param('id')`; `POST /tasks` `@Post()` + `@Body()` (201); `PATCH /tasks/:id` `@Patch(':id')` + `@Body()`; `DELETE /tasks/:id` `@Delete(':id')`.
- DTO validation: DTO alone is only a compile-time type. Need class-validator decorators + global ValidationPipe (400 with messages like "title should not be empty", "completed must be a boolean value"). `npm i class-validator class-transformer`.
```ts
export class CreateTaskDto { @IsString() @IsNotEmpty() title: string; @IsBoolean() completed: boolean; }
@Get(':id') findOne(@Param('id', ParseIntPipe) id: number) { return this.tasks.findOne(id); }
```
  Route params arrive as strings; `ParseIntPipe` converts or returns 400 "Validation failed (numeric string is expected)". Others: `@IsInt()`, `@Min(1)` (quantity).
- Middleware: `use(req, res, next) { console.log(`${req.method} ${req.url}`); next(); }`; applied `consumer.apply(LoggerMiddleware).forRoutes('*')`.
- Guard: `canActivate(context: ExecutionContext) { const req = context.switchToHttp().getRequest(); if (req.headers['x-api-key'] !== 'secret') throw new UnauthorizedException(); return true; }`; `@UseGuards(AuthGuard)` (401). (Lab literal key `secret` is a teaching placeholder; real projects should read a key from env.)
- Interceptor: `intercept(context: ExecutionContext, next: CallHandler): Observable<any> { const start = Date.now(); return next.handle().pipe(tap(() => console.log(`${Date.now() - start}ms`))); }`; `@UseInterceptors(TimingInterceptor)` or `app.useGlobalInterceptors(new TimingInterceptor())`.
- Request lifecycle order: Client -> Middleware -> Guard -> Interceptor (before) -> Pipe -> Handler -> Interceptor (after) -> response. Guard failure (401) or pipe failure (400) stops before handler.

## 4. Microservices - Campus Shop
Three independent NestJS services behind an API gateway; each own process, own port, own DB, HTTP only.
```
Next.js frontend :3000 --HTTP/JSON (CORS for :3000)--> API Gateway :4000 (routes, no domain DB)
   Gateway forward() --> Users :4001 (users_db) | Products :4002 (products_db) | Orders :4003 (orders_db)
   Orders --HTTP GET--> Users, Products.   One MongoDB Atlas cluster (one URI, separate logical DBs)
```
| Component | Port | Responsibility |
|---|---|---|
| Next.js frontend | 3000 | UI; calls only gateway via `NEXT_PUBLIC_API_URL` (default http://localhost:4000) |
| API Gateway | 4000 | single entry point, forwards; no domain DB |
| Users | 4001 | users in users_db |
| Products | 4002 | products + stock in products_db |
| Orders | 4003 | orders in orders_db; validates users/products over HTTP |

- Gateway (facade): fixed mapping of path prefixes `/users`, `/products`, `/orders` to service URLs read from its `.env`; `forward()` helper repeats the request with `fetch` and `AbortSignal.timeout(5000)`. CORS enabled ONLY on gateway (`FRONTEND_ORIGIN`) since browser never calls services directly. Each service exposes `GET /health`. In lab code, query strings are NOT forwarded (known limitation).
- Database per service: each owns data; no other service reads it directly. Lab: one Atlas cluster, separate DBs via `MONGODB_URI` and `MONGODB_DB_NAME` in each service's own `.env`; each DB has a `counters` collection for numeric ids. Orders learns of users/products only by calling their APIs (owner applies its own validation, internals hidden, independent change/deploy/scale).
- POST /orders steps: (1) validate userId, productId, quantity positive integers else 400; (2) `GET /users/:userId` on Users; (3) `GET /products/:productId` on Products (downstream 404 -> 400); (4) check `stock >= quantity`, `totalPrice = price * quantity`, insert in orders_db. Lab does NOT decrement stock.
- Failure translation at gateway: offline/timeout -> 503; invalid JSON reply -> 502; service 400/404 forwarded unchanged. Failure isolation: if Products is down, user routes still work, only product-dependent routes fail.
- (NOT USED) NestJS microservice transports (`ClientProxy.send/emit`, `@MessagePattern`): presented as option; lab uses plain HTTP.

## 5. Quick reference
Commands/settings: `npm run dev` (Next dev :3000); `npm run start:dev` (Nest watch mode); `npm i class-validator class-transformer`; `app.enableCors({ origin })`; `MONGODB_URI`, `MONGODB_DB_NAME` per-service `.env`.
Terms: Service; SOA (approach); Microservices (deploy style); Contract; `"use client"`; `generateStaticParams`; `generateMetadata`; DI; DTO (validated only with ValidationPipe); ParseIntPipe; API gateway; Database per service.

## Checklist: what a project following this revision should exhibit
- [ ] Each service is its own process/port with its own DB (separate DB name/URI vars via per-service `.env`: `MONGODB_URI`, `MONGODB_DB_NAME`); no service reads another's DB.
- [ ] A gateway is the single entry point: prefix -> service URL map from `.env`, `forward()` with `fetch` + `AbortSignal.timeout(5000)`, CORS only on the gateway (`FRONTEND_ORIGIN`), frontend uses only `NEXT_PUBLIC_API_URL`.
- [ ] Every service has `GET /health`.
- [ ] Gateway error translation: 503 unreachable/timeout, 502 non-JSON reply, 400/404 passed through unchanged.
- [ ] Cross-service calls over HTTP (e.g. Orders -> Users/Products) with validation of inputs (positive integers), downstream 404 -> 400, stock check, `totalPrice = price * quantity`.
- [ ] NestJS structure: Module / thin Controller / `@Injectable()` Service with DI via constructor; DTO classes with class-validator decorators AND global `ValidationPipe`; `ParseIntPipe` on numeric params; REST verbs GET/POST(201)/PATCH/DELETE.
- [ ] Guards (401), middleware (calls `next()`), interceptors used as designed; request lifecycle order understood (Middleware -> Guard -> Interceptor -> Pipe -> Handler).
- [ ] Next.js frontend: App Router, Server Components default, small `"use client"` islands, awaited `params`, root layout + metadata template, `generateStaticParams`/`generateMetadata`, ISR via `revalidate`/`revalidatePath` where appropriate.
- [ ] Contracts use resource names and consistent status codes (200/201/400/401/404/502/503); documented as the service contract.
- [ ] Known lab limitations a project may improve upon: in-memory data, hard-coded `secret` key, query strings not forwarded by gateway, stock not decremented on order.
