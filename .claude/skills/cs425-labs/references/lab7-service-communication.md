# Lab 7: API Gateway and Service Communication (CS425, Week 07)

Sources: `Week_7_Service_Communication.pptx` (50 slides, no speaker notes) and `Week_7_Service_Communication.zip` (full working project: `backend/{api-gateway,users-service,products-service,orders-service}`, `frontend/`, `README.md`, `backend/Steps.txt`, `smoke-test.mjs`, `fake-payment.mjs`, `proto/products.proto`). Instructor: Eng. Mohamed Soltan. Next week (Lab 8) is JWT login at the gateway, so Lab 7 has NO auth.

## 1. What Lab 7 adds ON TOP of Lab 6

Same Campus Shop, same ports, same Atlas databases (users_db / products_db / orders_db), same REST routes, same frontend for Products. What changes is HOW the parts talk:

| Area | Lab 6 | Lab 7 |
|---|---|---|
| Gateway -> Products | HTTP `fetch` | TCP: `ClientsModule` + `ClientProxy.send({ cmd }, data)` |
| Products service | `@Controller('products')`, `@Get/@Post`, `app.listen(4002)` | `@Controller()` + `@MessagePattern({ cmd })`, `connectMicroservice(TCP)`, `app.init()` (NO HTTP port) |
| Orders -> Products | HTTP | TCP (same `PRODUCTS_SERVICE` client registered in orders `OrdersModule`) |
| Orders -> Users | HTTP | still HTTP (mixed transports in one service is intentional) |
| Errors from Products | `HttpException` | `RpcException({ statusCode, message })`, gateway maps back to HTTP |
| Env (gateway, orders) | `PRODUCTS_SERVICE_URL` | `PRODUCTS_SERVICE_HOST` + `PRODUCTS_SERVICE_PORT` (URL var removed) |
| Real-time | none | Socket.IO `ChatGateway` inside the api-gateway app + Next.js `/chat` page |
| Health | `/health` per service | adds `GET /health/products` (gateway asks Products over TCP: `products.health`) |
| Optional Part 5 | none | SSE, webhook, gRPC, Redis broker demos |

The frontend did not change for Products. "Change the inside, keep the front door the same. That is the gateway's job."

Gateway responsibilities the lab states (slide 3): route each path to the right service; hide service ports; translate errors (503, 404); one place for CORS and logging. The lab does NOT cover rate limiting, aggregation endpoints, retries, circuit breakers, auth (next week), ValidationPipe/class-validator, or Docker. Only timeouts (5000 ms via rxjs `timeout`, `AbortSignal.timeout(5000)`) and 503 mapping are taught for resilience.

## 2. Concepts taught: seven communication methods (slides 5-21, 48)

Rule of thumb (slide 48): "start with HTTP, switch only when you have a reason."

| Method | Who starts | Stays open | Direction | Waits | Use when | NestJS side | Next.js side | Lab example |
|---|---|---|---|---|---|---|---|---|
| HTTP | Client | no (keep-alive) | ask then answer | yes | answer now, CRUD, public API | `@Get() @Post()` | `fetch()` | browser->gateway, gateway->Users/Orders |
| TCP (Nest) | Service | yes | ask then answer | yes (send) | internal, you own both ends, speed | `@MessagePattern()` + `ClientProxy` | not used | gateway/Orders -> Products :4002 |
| WebSocket (Socket.IO) | Client | yes | both ways | no | chat, live dashboards, <1 s push | `@WebSocketGateway()` | `socket.io-client` | `/chat` on :4000 |
| SSE | Client | yes | server->browser | no | server pushes, client only listens | `@Sse()` route returning Observable | `EventSource` | `GET /orders/stream`, `/orders/live` |
| Webhook | Other server | no | server->server | no | third party reports an event (payments) | `@Post()` + signature check | not used | `POST /webhooks/payment` |
| gRPC | Service | yes | both (streams) | yes | typed, fast calls with a contract | `@GrpcMethod()` + `ClientGrpc` | not used | `GET /products/grpc/:id`, Products :5002 |
| Broker (Redis) | Publisher | yes | via queue | no | react later, loose coupling | `emit()` + `@EventPattern()` | not used | `order_created` lowers stock |

Per-method notes from slides:
- HTTP: stateless, client-initiated, text protocol over TCP; cons: no server push, header overhead, polling wasteful.
- TCP: 3-way handshake, reliable ordered bytes, no URLs/verbs; Nest sends small JSON `{ pattern: { cmd }, data }` and keeps one connection open. Browsers/Postman/curl cannot call it (opening `:4002` in a browser fails, expected).
- WebSocket: HTTP upgrade (101 Switching Protocols), full duplex, stateful (server remembers connections), harder to scale over several servers.
- Socket.IO adds named events, auto-reconnect, rooms, HTTP long-poll fallback then upgrade. A Socket.IO client only talks to a Socket.IO server; `new WebSocket(url)` cannot connect to it.
- SSE: one long HTTP response of `data: {...}` lines; one-way, text only, browser `EventSource` auto-reconnects.
- Webhook: "do not call us, we will call you"; must verify HMAC signature, reply 200 fast (else provider retries), handle repeats; URL must be public (tunnel locally).
- gRPC: protobuf over HTTP/2, `.proto` contract, not human readable.
- Broker: pros loose coupling, survives a service being down; cons extra system to run, eventual consistency.

Terminology (slide 22): "API Gateway" (architecture; whole app `backend/api-gateway`) is NOT the same as a "WebSocket gateway" (a class with `@WebSocketGateway()`). In Lab 7 the `ChatGateway` class lives INSIDE the API Gateway app on port 4000.

Architecture (ports): Next.js :3000 -> API Gateway :4000 (+Socket.IO chat) -> Users :4001 (HTTP), Products :4002 (TCP; gRPC :5002), Orders :4003 (HTTP; Orders -> Users HTTP, Orders -> Products TCP). Redis :6379 optional. Browser calls ONLY :4000.

## 3. Packages, versions, commands

Node >= 22.22.3 (24 LTS recommended; `engines.node` is set; `process.loadEnvFile()` needs Node 22+). Run `npm install` separately in all five apps (no root workspace; `backend/package.json` only holds `test:smoke` and `pay` scripts).

api-gateway deps: `@nestjs/common ^12.2.0`, `@nestjs/core ^12.2.0`, `@nestjs/config ^12.0.1`, `@nestjs/microservices ^12.6.0`, `@nestjs/platform-express ^12.2.0`, `@nestjs/platform-socket.io ^12.6.0`, `@nestjs/websockets ^12.6.0`, `@grpc/grpc-js ^1.14.0`, `@grpc/proto-loader ^0.8.0`, `reflect-metadata ^0.2.2`, `rxjs ^7.8.2`; dev: `@nestjs/cli ^12.0.5`, `@types/express ^5`, `@types/node ^24`, `typescript ^6.0.0`.
products-service adds: `@nestjs/microservices`, `@grpc/grpc-js`, `@grpc/proto-loader`, `ioredis ^5.8.0`, `mongodb ^6.20.0`. orders-service: `@nestjs/microservices`, `ioredis`, `mongodb`. frontend: `next 16.4.6`, `react ^19.2.0`, `socket.io-client ^4.8.1`.

Scripts (every Nest app): `"start:dev": "nest start --watch"`, `"build": "nest build"`, `"start": "node dist/main.js"`. Frontend: `next dev|build|start`.
Key install lines taught: `npm i @nestjs/microservices` (TCP); `npm i @nestjs/websockets @nestjs/platform-socket.io` (chat).
tsconfig: `module/moduleResolution: nodenext`, `emitDecoratorMetadata`, `experimentalDecorators`, `target ES2022`, `strict`, `outDir ./dist`, `rootDir ./src`.

Startup order / terminals: Users (`cd backend/users-service && npm run start:dev`), Products, Orders, API Gateway, then `cd frontend && npm run dev`. Optional: `docker run -p 6379:6379 redis`; then restart Products and Orders. `cd backend && npm run test:smoke` (node `smoke-test.mjs`, uses built-in fetch, hits gateway :4000, asserts `/health/products` has `transport === 'tcp'`). `npm run pay -- <orderId> [amount] [--wrong-secret]` runs the fake payment provider.
Build/independent deploy: `npm run build` then `npm start` inside each app. Products needs `PORT`+`HOST`; gateway and Orders need `PRODUCTS_SERVICE_HOST`/`PORT`.

Folder structure (backend):
```
backend/
  proto/products.proto            (shared contract, referenced as ../../proto from dist)
  smoke-test.mjs  fake-payment.mjs  Steps.txt  Atlas_Setup.md
  api-gateway/src/  main.ts app.module.ts gateway.service.ts logger.middleware.ts health.controller.ts
                    users.controller.ts products.controller.ts orders.controller.ts
                    chat.gateway.ts live.controller.ts order-events.service.ts
                    products-grpc.controller.ts webhooks.controller.ts
  products-service/src/ main.ts app.module.ts database.ts products/{products.controller,service,module}.ts dto/
  orders-service/src/   main.ts app.module.ts database.ts health.controller.ts orders/{controller,service,module}.ts dto/
  users-service/src/    (HTTP, unchanged from Lab 6)
frontend/app/{page,products,users,orders,orders/live,chat}/page.tsx  lib/{api,types}.ts
```
Each service has its own `.env` + `.env.example`; `.gitignore` ignores `**/.env`, `**/.env.local`, `node_modules`, `dist`, `.next`.

## 4. Environment variables (values are placeholders; never commit real .env)

| App | Variable | Value / default |
|---|---|---|
| api-gateway | `PORT` | 4000 |
| api-gateway | `FRONTEND_ORIGIN` | `http://localhost:3000` (used by `enableCors`) |
| api-gateway | `USERS_SERVICE_URL` / `ORDERS_SERVICE_URL` | `http://localhost:4001` / `http://localhost:4003` |
| api-gateway | `PRODUCTS_SERVICE_HOST` / `PRODUCTS_SERVICE_PORT` | `localhost` / `4002` (TCP, not a URL) |
| api-gateway | `PRODUCTS_GRPC_URL` | `localhost:5002` |
| api-gateway | `WEBHOOK_SECRET` | `<shared-secret>` (lab sample uses a classroom value; change it) |
| products-service | `PORT`, `HOST` | `4002` (TCP port now), `localhost` |
| products-service | `GRPC_PORT` | `5002` |
| products-service, orders-service | `REDIS_HOST`, `REDIS_PORT` | `localhost`, `6379` |
| products/orders/users | `MONGODB_URI` | `mongodb+srv://<db_user>:<db_password>@<cluster-host>/` (URL-encode special chars; code throws if it still contains `<db_password>`) |
| products/orders/users | `MONGODB_DB_NAME` | `products_db` / `orders_db` / `users_db` |
| orders-service | `USERS_SERVICE_URL` | `http://localhost:4001` |
| orders-service | `PRODUCTS_SERVICE_HOST` / `PORT` | `localhost` / `4002` |
| orders-service | `PORT` | 4003 |
| users-service | `PORT` | 4001 |
| frontend (`.env.local`) | `NEXT_PUBLIC_API_URL` | `http://localhost:4000` |

Products calls `process.loadEnvFile()` at the top of `bootstrap()` because TCP options are needed before Nest's ConfigModule is up. Other services read config via `ConfigModule.forRoot({ isGlobal: true })` + `ConfigService`.

## 5. Canonical code (verbatim, trimmed)

### 5.1 Products as TCP microservice: `products-service/src/main.ts`
```ts
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
async function bootstrap() {
  process.loadEnvFile();
  const host = process.env.HOST || 'localhost';
  const port = Number(process.env.PORT || 4002);
  const app = await NestFactory.create(AppModule);
  // 1) TCP: used by the API Gateway and Orders (message patterns).
  const tcp = app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.TCP,
    options: { host, port },
  });
  // 2) gRPC / 3) Redis connected the same way (see 5.8, 5.9)
  await app.init(); // connects to MongoDB (no app.listen, so no HTTP port)
  await tcp.listen();
}
```
Hybrid app: the real file also calls `connectMicroservice` for gRPC and Redis, then `await tcp.listen(); await grpc.listen();` and starts the broker WITHOUT awaiting: `broker.listen().then(log).catch(() => console.warn('Redis is not available: ...'))` so Redis being down never blocks TCP/gRPC.

### 5.2 Message patterns: `products.controller.ts`
```ts
@Controller()   // no path: there are no URLs
export class ProductsController {
  constructor(private readonly products: ProductsService) {}
  @MessagePattern({ cmd: 'products.health' })
  health() { return { service: 'products-service', transport: 'tcp', status: 'ok' }; }
  @MessagePattern({ cmd: 'products.findAll' })
  getAll() { return this.products.getAll(); }
  @MessagePattern({ cmd: 'products.findOne' })
  getOne(@Payload() id: number) { return this.products.getOne(Number(id)); }
  @MessagePattern({ cmd: 'products.update' })
  update(@Payload() data: { id: number; changes: UpdateProductDto }) {
    return this.products.update(Number(data.id), data.changes);
  }
  // also: products.create, products.remove
}
```
Patterns: `products.health|findAll|findOne|create|update|remove`. Pattern object must match the caller EXACTLY (typo -> one 503). Use one object payload when you need several values.

### 5.3 Errors over TCP: `products.service.ts`
```ts
import { RpcException } from '@nestjs/microservices';
const badRequest = (message: string) => new RpcException({ statusCode: 400, message });
const notFound  = (message: string) => new RpcException({ statusCode: 404, message });
if (!product) throw notFound('Product not found');
```
`HttpException` means nothing over TCP (caller sees "Internal server error"). Hand-written validation (`validate()` throwing `badRequest`) is used; no ValidationPipe in the lab.

### 5.4 TCP client registration in the gateway: `app.module.ts`
```ts
ClientsModule.registerAsync([{
  name: 'PRODUCTS_SERVICE',
  inject: [ConfigService],
  useFactory: (config: ConfigService) => ({
    transport: Transport.TCP,
    options: {
      host: config.get<string>('PRODUCTS_SERVICE_HOST') || 'localhost',
      port: Number(config.get<string>('PRODUCTS_SERVICE_PORT') || 4002),
    },
  }),
}, /* PRODUCTS_GRPC, see 5.8 */ ]),
```
Same registration lives in orders `OrdersModule` (plus `EVENTS_BROKER`). Gateway module also applies `LoggerMiddleware` via `consumer.apply(LoggerMiddleware).forRoutes('*')` (logs `[Gateway] METHOD originalUrl`). Controller order matters: `LiveController` before `OrdersController` (so `/orders/stream` is not `/orders/:id`), `ProductsGrpcController` before `ProductsController`.

### 5.5 Gateway calling Products and mapping errors: `gateway.service.ts`
```ts
constructor(
  private readonly config: ConfigService,
  @Inject('PRODUCTS_SERVICE') private readonly products: ClientProxy,
) {}
async sendToProducts(cmd: string, data: unknown = {}) {
  try {
    return await firstValueFrom(
      this.products.send({ cmd }, data).pipe(timeout(5000)));
  } catch (error) {
    const e = error as { statusCode?: number; message?: string };
    if (typeof e?.statusCode === 'number') throw new HttpException(e, e.statusCode);
    throw new ServiceUnavailableException('products service is unavailable');
  }
}
```
`send()` is lazy: without `firstValueFrom` (subscribe) nothing is sent. `timeout(5000)` makes a dead Products return 503 fast.
HTTP forwarding (Users/Orders) in the same service: `fetch(`${baseUrl}/${service}${path}`, { method, headers: {'Content-Type':'application/json'}, body: JSON.stringify(body), signal: AbortSignal.timeout(5000) })`; fetch failure -> `ServiceUnavailableException(`${service} service is unavailable`)`; non-JSON -> `BadGatewayException`; `!response.ok` -> `HttpException(result, response.status)`. Only whitelisted destinations via `{ users: 'USERS_SERVICE_URL', orders: 'ORDERS_SERVICE_URL' }`; missing config -> `InternalServerErrorException`.

### 5.6 Same REST routes over TCP: `api-gateway/src/products.controller.ts`
```ts
@Controller('products')
export class ProductsController {
  constructor(private readonly gateway: GatewayService) {}
  @Get() getAll() { return this.gateway.sendToProducts('products.findAll'); }
  @Get(':id') getOne(@Param('id') id: string) {
    return this.gateway.sendToProducts('products.findOne', Number(id)); }
  @Patch(':id') update(@Param('id') id: string, @Body() body: unknown) {
    return this.gateway.sendToProducts('products.update', { id: Number(id), changes: body }); }
}
```
Health: `@Get('health/products') products() { return this.gateway.sendToProducts('products.health'); }` (in `HealthController`, `@Controller('health')`, `@Get('products')`).

### 5.7 Orders: Users over HTTP, Products over TCP: `orders.service.ts`
```ts
await this.getFromService('USERS_SERVICE_URL', `/users/${dto.userId}`, 'User');
const product = await this.getProduct(dto.productId);
private async getProduct(id: number): Promise<Product> {
  try {
    return await firstValueFrom(
      this.products.send<Product>({ cmd: 'products.findOne' }, id).pipe(timeout(5000)));
  } catch (error) {
    if ((error as { statusCode?: number })?.statusCode === 404)
      throw new BadRequestException('Product does not exist');
    throw new ServiceUnavailableException('Product service is unavailable');
  }
}
```
Orders never opens other services' databases; each service has its own Atlas DB and its own `MongoClient` (`DatabaseService` with `onModuleInit`, unique index on `id`, `counters` collection + `findOneAndUpdate $inc` for numeric ids). `getFromService`: 404 -> 400 "<label> does not exist", other non-ok -> 503, timeout `AbortSignal.timeout(5000)`.

### 5.8 Socket.IO chat: `api-gateway/src/chat.gateway.ts`
```ts
@WebSocketGateway({ cors: { origin: 'http://localhost:3000' } })
export class ChatGateway implements OnGatewayDisconnect {
  @WebSocketServer() server!: Server;
  private send(type: 'chat'|'system', name: string, text: string) {
    const message = { type, name, text, time: new Date().toISOString() };
    this.server.emit('message', message); // emit to EVERY connected client
  }
  @SubscribeMessage('join')
  join(@ConnectedSocket() client: Socket, @MessageBody() name: string) {
    client.data.name = String(name || 'Guest').trim().slice(0, 20) || 'Guest';
    this.send('system', 'Chat', `${client.data.name} joined the chat`);
  }
  @SubscribeMessage('sendMessage')
  sendMessage(@ConnectedSocket() client: Socket, @MessageBody() text: string) {
    const clean = String(text || '').trim().slice(0, 500);
    if (!client.data.name || !clean) return;
    this.send('chat', client.data.name, clean);
  }
  handleDisconnect(client: Socket) {
    if (client.data.name) this.send('system', 'Chat', `${client.data.name} left the chat`);
  }
}
```
Register `ChatGateway` in gateway `providers`. Events: client->server `join` (name), `sendMessage` (text); server->all `message` `{ type, name, text, time }`. Server emit options: `client.emit` (one), `server.emit` (all), `client.broadcast.emit` (all but sender), `client.join('room')` + `server.to('room').emit` (rooms). CORS origin is hard-coded (`http://localhost:3000`); lab says change it for deployment. Student task (slides 46-47): `@SubscribeMessage('typing')` -> `client.broadcast.emit('typing', client.data.name)`; client resets a 2 s `setTimeout`; bonus online counter via `this.server.engine.clientsCount`. Input is trimmed/truncated: "never trust the client".

Client `frontend/app/chat/page.tsx`: `'use client'` first line; `const socket = io(API_URL)` in `useEffect` stored in `useRef`; `socket.on('connect'|'disconnect'|'message', ...)`; cleanup `return () => { socket.disconnect(); }`; `socketRef.current?.emit('join', name.trim())`, `emit('sendMessage', text.trim())`. Own message is NOT added locally; it comes back via the server broadcast.

### 5.9 SSE (Part 5)
```ts
// order-events.service.ts
readonly updates = new Subject<OrderUpdate>();
publish(orderId: number, status: 'placed' | 'paid') {
  this.updates.next({ orderId, status, time: new Date().toISOString() });
}
// live.controller.ts  (@Controller(), no prefix)
@Sse('orders/stream')
stream(): Observable<MessageEvent> { return this.events.updates.pipe(map(update => ({ data: update }))); }
```
Client: `const source = new EventSource(`${API_URL}/orders/stream`); source.onmessage = (e) => setUpdates(l => [JSON.parse(e.data), ...l]); return () => source.close();`. `POST /orders` in the gateway calls `this.events.publish(order.id, 'placed')`. Test: `curl -N http://localhost:4000/orders/stream`. In-memory only.

### 5.10 Webhook with HMAC (Part 5): `webhooks.controller.ts`
```ts
// main.ts: NestFactory.create(AppModule, { rawBody: true })
@Post('payment')
@HttpCode(200) // answer fast with 200, otherwise the provider retries
payment(@Req() req: RawBodyRequest<Request>, @Headers('x-signature') signature: string | undefined, @Body() body: PaymentEvent) {
  const secret = this.config.get<string>('WEBHOOK_SECRET') || '';
  const expected = createHmac('sha256', secret).update(req.rawBody ?? '').digest('hex');
  const ok = !!signature && signature.length === expected.length &&
    timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
  if (!secret || !ok) throw new UnauthorizedException('Invalid webhook signature');
  if (body.status === 'paid') this.events.publish(Number(body.orderId), 'paid');
  return { received: true };
}
```
Body `{ orderId, status: 'paid', amount }`; header `x-signature` = hex HMAC-SHA256 of raw body. `fake-payment.mjs` signs and POSTs; good -> 200, `--wrong-secret` -> 401.

### 5.11 gRPC (Part 5)
`backend/proto/products.proto`:
```proto
syntax = "proto3";
package products;
service ProductService { rpc FindOne (ProductId) returns (Product); }
message ProductId { int32 id = 1; }
message Product { int32 id = 1; string name = 2; double price = 3; int32 stock = 4; }
```
Server (Products main.ts): `connectMicroservice({ transport: Transport.GRPC, options: { package: 'products', protoPath: join(__dirname, '../../proto/products.proto'), url: `${host}:${grpcPort}` } })`. Handler: `@GrpcMethod('ProductService', 'FindOne')` (method name must match `rpc FindOne`), errors `throw new RpcException({ code: status.NOT_FOUND, message: 'Product not found' })` (`status` from `@grpc/grpc-js`).
Gateway: client registered as `PRODUCTS_GRPC` (`Transport.GRPC`, same options, `url: PRODUCTS_GRPC_URL`); controller `@Controller('products/grpc')` implements `OnModuleInit`: `this.productService = this.client.getService<ProductService>('ProductService')`, then `firstValueFrom(this.productService.findOne({ id: Number(id) }).pipe(timeout(5000)))`; code `5` (NOT_FOUND) -> `NotFoundException`, else 503.

### 5.12 Message broker, Redis (Part 5)
```ts
// orders.service.ts  (client EVENTS_BROKER: Transport.REDIS, host/port from REDIS_HOST/REDIS_PORT)
private publishOrderCreated(order: Order) {
  this.broker.emit('order_created', order).pipe(timeout(3000)).subscribe({
    error: () => console.warn(`Redis is down: order_created #${order.id} was not published`),
  });
}
// products.controller.ts
@EventPattern('order_created')
orderCreated(@Payload() order: OrderCreatedEvent) {
  return this.products.decreaseStock(order.productId, order.quantity, order.id);
}
```
Products side: `Transport.REDIS` with `retryAttempts: 3, retryDelay: 2000`. `decreaseStock` = `updateOne({ id, stock: { $gte: quantity } }, { $inc: { stock: -quantity } })`. Order is saved before publishing; Redis down -> order still 201, only a warning (loose coupling / graceful degradation). Without Redis stock never decreases.

### 5.13 Other gateway bits
`main.ts` (gateway): `NestFactory.create(AppModule, { rawBody: true })`, `app.enableCors({ origin: config.get('FRONTEND_ORIGIN') || 'http://localhost:3000' })`, `app.listen(Number(config.get('PORT') || 4000))`.
Frontend `lib/api.ts`: `const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000'`; wrapper `api<T>(path, options)` with `cache: 'no-store'`, friendly error "Cannot connect to API Gateway. Is port 4000 running?", and `Array.isArray(message) ? message.join(', ') : message`.

## 6. Verification flow from the lab
- `GET :4000/health` -> `{service:'api-gateway',status:'ok'}`; `GET :4000/health/products` -> `{"transport":"tcp","status":"ok"}`; `GET :4000/products` 200; `GET :4000/products/99` -> 404 `{"statusCode":404,"message":"Product not found"}`; `POST :4000/orders` `{"userId":1,"productId":1,"quantity":2}` -> 201; `:4002` in a browser fails (TCP).
- Stop Products: `/products` -> 503, `/users` and chat still work.
- DevTools > Network: browser only calls :4000; `/chat` shows ONE open WS connection.
- Postman: New > Socket.IO, URL `http://localhost:4000`, listen `message`, emit `join`, `sendMessage`.
- Exercise: add `{ cmd: 'products.count' }` + gateway `GET /products-count`.

## 7. Troubleshooting table (slide 45)
| Symptom | Cause | Fix |
|---|---|---|
| localhost:4002 blank | Products is TCP | test via :4000/products |
| 503 "products service is unavailable" | Products down or wrong host/port | start it; check `PRODUCTS_SERVICE_PORT` |
| 503 for one call only | pattern typo (`products.findall`) | copy exact `{ cmd }` |
| nothing sent | `send()` never subscribed | wrap in `firstValueFrom()` |
| chat "Not connected" | CORS origin or ChatGateway not in providers | fix origin / providers |
| useState error in /chat | missing `'use client'` | first line |
| `new WebSocket(url)` fails | Socket.IO protocol | use `io()` |

## 8. Lab's stated limitations (do not "fix" silently, but flag in upgrades)
No auth (JWT next week); chat in memory only; chat CORS hard-coded; TCP unencrypted, keep ports private (Docker networks come in a later lab); SSE feed in memory; the lab's webhook secret default is a classroom value.

---
## Checklist: what a project following this lab should exhibit
1. Products (or at least one internal service) runs as a NestJS TCP microservice: `app.connectMicroservice({ transport: Transport.TCP, options: { host, port } })`, `app.init()` + `tcp.listen()`, no `app.listen()`; `@nestjs/microservices` in package.json.
2. That service uses `@Controller()` with `@MessagePattern({ cmd: '<resource>.<action>' })` and `@Payload()`; patterns cover health, findAll, findOne, create, update, remove.
3. Errors thrown in the TCP service are `RpcException({ statusCode, message })` (never `HttpException`), and the gateway rethrows them as `HttpException(e, e.statusCode)`.
4. Gateway registers the TCP client with `ClientsModule.registerAsync` (token e.g. `PRODUCTS_SERVICE`, host/port from `PRODUCTS_SERVICE_HOST`/`PORT` via `ConfigService`) and injects it with `@Inject(...) ClientProxy`.
5. Every `send()` is wrapped `firstValueFrom(client.send(...).pipe(timeout(5000)))` with a catch that returns 503 `ServiceUnavailableException` when the service is down; HTTP forwards use `AbortSignal.timeout(5000)`.
6. Public REST routes stay unchanged (`/products`, `/products/:id`...), the frontend only calls the gateway via `NEXT_PUBLIC_API_URL`, and `GET /health/products` proves the TCP link (`transport: 'tcp'`).
7. Orders validates Users over HTTP and Products over TCP (separate registered TCP client in `OrdersModule`), maps Products 404 to 400 "Product does not exist", and never touches other services' databases; `.env.example` lists host/port vars (not a URL) for TCP services.
8. A Socket.IO `ChatGateway` (`@WebSocketGateway({ cors })`, `@SubscribeMessage('join'|'sendMessage')`, `OnGatewayDisconnect`, `server.emit('message')`) is a provider of the gateway app, and the Next.js `/chat` client component uses `socket.io-client` `io(API_URL)` with cleanup, input trimmed/length-limited server-side.
9. (Part 5, if attempted) SSE `@Sse('orders/stream')` before `orders/:id`; webhook `POST /webhooks/payment` with `rawBody: true`, HMAC-SHA256 `x-signature`, `timingSafeEqual`, `@HttpCode(200)`, 401 on bad signature; gRPC `.proto` + `@GrpcMethod`/`ClientGrpc`; Redis `emit('order_created')` + `@EventPattern` that degrades gracefully when Redis is down.
10. Secrets are only in git-ignored `.env` files with `.env.example` placeholders (`<db_password>`, `WEBHOOK_SECRET`); `npm run test:smoke` style script exists and passes.
