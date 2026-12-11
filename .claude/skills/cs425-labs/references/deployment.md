# Deployment lecture (Deployment_Services.pptx, 44 slides, Eng. Mohamed Soltan)

Source: `Labs/Deployment_Services.pptx` only (no code zip, no speaker notes). Many slides are screenshots (Vercel/Render/Netlify dashboards) whose pixel content was NOT extractable; only slide text was. The deck references a demo repo `Mohamed-Ibrahim183/cs425-deploy-demo` (not available locally) whose files are only known through snippets on slides. NO Dockerfile and NO docker-compose content appears on any slide: Docker is mentioned only as Render's "Language: Docker" runtime and a `render.yaml` Blueprint with `runtime: docker`. The deck says `docker compose` exists in the demo repo (local gateway port 10000) but shows no compose file.

IMPORTANT context: the demo repo is the "Week 7 Campus Shop" in a simplified form: all four backends are plain HTTP NestJS services (users, products, orders, gateway), `/api/*` routes on the gateway, in-memory arrays, URLs like `USERS_SERVICE_URL`, `PRODUCTS_SERVICE_URL`, `ORDERS_SERVICE_URL`. It does NOT use the Lab 7 TCP/Socket.IO/Redis features. Inference (not stated in the deck): a TCP microservice (Lab 7 Products), WebSocket chat and Redis cannot run as Vercel Functions; they need an always-on host (Render/other Docker host) with private networking, so a Lab-7-style project deployed to Vercel would have to keep Products reachable over HTTP or use an always-on host.

## 1. Learning goals (slide 2)
Function vs always-on hosting, `PORT`, env vars, CORS; deploy each NestJS folder as its own Vercel project via Root Directory; point Next.js at a public gateway URL (Vercel and Netlify); walk the Render Docker web-service form (card required even on Free); fix three errors (ERR_REQUIRE_ESM, Netlify 404, missed redeploy); understand why in-memory data on serverless is not enough.

## 2. Shared ideas (Part 1)
- Deploy starts with Git: push, import, configure, open URL, push again (a push can rebuild).
- Monorepo: `users-service`, `products-service`, `orders-service`, `gateway`, `frontend` each in its own folder. One folder is not one platform project: on Vercel import the same repo FIVE times and set Root Directory each time.
- Dependency order: orders needs users + products URLs; gateway needs all three.
- Function vs process: Vercel Function starts per request, may freeze/replace instance (in-memory state lost; Hobby logs 1 h, duration 300 s, 2 GB, 1 vCPU). Render Docker = container running while awake (Free sleeps after 15 min idle, ~1 min wake).
- Listen on `0.0.0.0` and `process.env.PORT` (slide 7, `gateway/src/main.ts`):
```ts
const port = Number(process.env.PORT) || 10000;
await app.listen(port, "0.0.0.0");
```
Default 10000 matches docker compose and the frontend's fallback API URL; on Render set `PORT=10000`; Vercel sets PORT itself. All four NestJS services use this pattern. Next.js does not listen on PORT this way (platform serves the build).

## 3. Vercel (the path actually shipped)
Architecture: browser -> frontend (`cs425-frontend.vercel.app` or `cs425-frontend.netlify.app`, `NEXT_PUBLIC_API_URL` baked at build) -> gateway (`cs425-gateway.vercel.app`) -> `cs425-users-service`, `cs425-products-service`, `cs425-orders-service` (`.vercel.app`). Orders asks users/products over HTTP then stores the order in memory. The browser talks ONLY to the gateway.

Steps:
1. Import the repo with "Import single project" (not multi-service), once per folder: frontend, gateway, products-service, users-service, orders-service.
2. Root Directory = the folder; Application Preset = NestJS for the four backends, Next.js for frontend; Project Name `cs425-<folder>` (default is repo name and would collide).
3. Deploy, wait for Ready, then open `/health`; Ready is not enough. Gateway `/health` returns `{ "gateway":"up", "users-service":"up", "products-service":"up", "orders-service":"up" }` (it probes every service; the frontend health bar uses it). Service URLs can be opened directly for debugging (e.g. `/users`); the frontend never calls them.
4. Deploy order: users -> products -> orders (set `USERS_SERVICE_URL`, `PRODUCTS_SERVICE_URL`) -> gateway (three service URLs) -> both frontends (`NEXT_PUBLIC_API_URL`) -> gateway again (add both origins to `FRONTEND_ORIGIN`, redeploy).
5. A git push also redeploys. Env var edits need a redeploy (Functions and baked `NEXT_PUBLIC_*` values do not update otherwise).

ESM fix (slides 13-14): NestJS 12 ships native ESM; a CommonJS build fails on Vercel with `500 FUNCTION_INVOCATION_FAILED` / `Error [ERR_REQUIRE_ESM]` even on Node 24. Fix in all four NestJS services:
```json
{ "type": "module", "engines": { "node": "24.x" } }
```
```json
// tsconfig.json
{ "module": "nodenext", "moduleResolution": "nodenext" }
```
```ts
// every local import needs the .js extension (Node ESM resolves emitted files)
import { AppModule } from "./app.module.js";
```
Also set Node.js Version 24.x in Vercel Project Settings, then redeploy. (Contrast: the Lab 7 zip is still CommonJS-style imports without `.js` and no `"type":"module"`; its tsconfig uses nodenext but package.json has no `type`. Treat the deployment deck's ESM recipe as required only when deploying to Vercel serverless.)

Frontend env (slide 16), `frontend/lib/api.ts`:
```ts
const API_URL = (process.env.NEXT_PUBLIC_API_URL
  ?? "http://localhost:10000").replace(/\/$/, "");
return request<Product[]>("/api/products");
```
Value `https://cs425-gateway.vercel.app` with NO trailing slash, scope Production and Preview. Inlined at build time: a new value needs a new build.

CORS (slide 37), only the gateway enables CORS (only it is called by the browser), `gateway/src/main.ts`:
```ts
function corsOrigins(): string[] {
  const raw = process.env.FRONTEND_ORIGIN ?? "http://localhost:3000";
  return raw.split(",").map((o) => o.trim()).filter((o) => o.length > 0);
}
app.enableCors({ origin: corsOrigins() });
```
Shipped value: `https://cs425-frontend.vercel.app,https://cs425-frontend.netlify.app` (comma-separated, no trailing slashes).

## 4. Render (Docker path, prepared but not completed)
- Sign up with GitHub; New Web Service; Language = Docker; Root Directory = service folder (e.g. `products-service`); repeat 4 times (users, products, orders, gateway) or apply a Blueprint.
- Instance type Free; env `PORT=10000` (must equal the port the app listens on); Health Check Path `/health` (every NestJS service already implements it; Render docs sometimes show `/health-check`); Auto-Deploy "On Commit" (default for Git-backed).
- Orders additionally needs the two service URLs.
- A card is required even on Free (temporary 1 USD authorization, not charged). The class stopped there, so no live `*.onrender.com` URL exists.
Blueprint `render.yaml` (one service shown, same pattern for the others):
```yaml
services:
  - type: web
    name: products-service
    runtime: docker
    plan: free
    region: frankfurt
    rootDir: products-service
    healthCheckPath: /health
    envVars:
      - key: PORT
        value: "10000"
```
Blueprint details: `fromService` lets orders-service and gateway read `RENDER_EXTERNAL_URL` of the other web services (public URLs, because a free web service cannot receive private-network traffic); `FRONTEND_ORIGIN` uses `sync: false` so you paste the two frontend origins in the dashboard afterwards; Frankfurt region chosen for students in Egypt.
Free-tier limits quoted (as of 29 Nov 2026; recheck): sleep after 15 min idle (~1 min wake); 750 h/month, 512 MB RAM; no private traffic in, no SSH, no persistent disks; free Postgres expires after 30 days (1 GB, 14-day grace).

## 5. Netlify (frontend only)
Not a host for the NestJS Docker services. Settings: base directory `frontend`, build `npm run build`, publish `.next`, env `NEXT_PUBLIC_API_URL` = same Vercel gateway URL (new value needs new build). Failure: deploy "Published" but every page 404 because the Next.js runtime plugin was missing. Fix in `netlify.toml` at repo root, then redeploy and confirm the log says "Built using the Next.js Runtime":
```toml
[build]
  base = "frontend"
  command = "npm run build"
  publish = ".next"

[[plugins]]
  package = "@netlify/plugin-nextjs"
```

## 6. Vercel vs Netlify (slide 40)
Vercel: frontend + all four NestJS services as Functions; Next.js preset or NestJS preset per folder; preview deployments for PRs; not for long-running Docker processes (container runtime beta, still a Function). Netlify: frontend only here; plugin required; Deploy Previews on by default.

## 7. In-memory data (slide 39)
Demo `orders-service` uses `private readonly orders: Order[] = []; private nextId = 1;`. On serverless a new instance starts empty; two instances do not share the array; orders can vanish. Production rule: put users, products, orders in a database (Render: Postgres, remember 30-day free expiry; Vercel: attach a hosted database read by each service). (Contrast: Lab 6/7 projects already use MongoDB Atlas per service, which satisfies this rule; on a host with MONGODB_URI as env var.)

## 8. Errors table (slide 41)
| You see | Why | Fix |
|---|---|---|
| 500 FUNCTION_INVOCATION_FAILED, ERR_REQUIRE_ESM | NestJS 12 ESM-only, CJS build | `"type":"module"`, nodenext, `.js` imports, Node 24 |
| Netlify Published but all pages 404 | missing Next.js runtime plugin | add `@netlify/plugin-nextjs`, redeploy |
| Browser CORS error | `FRONTEND_ORIGIN` missing an origin or has trailing slash | list both frontend URLs, redeploy gateway |
| New env value no effect | `NEXT_PUBLIC_` baked at build; other env needs new deploy | redeploy after env edits |
| Works locally, fails on host | listened on 127.0.0.1 or ignored PORT | `0.0.0.0` + `process.env.PORT` |
| Render deploy blocked | card required even on Free | use Vercel/Netlify path |
| Order vanishes later | in-memory arrays on Functions | use a database |
Debug order when something fails: gateway logs, `FRONTEND_ORIGIN`, whether you redeployed after the last env change; open gateway `/health` and service URLs directly before looking at the UI.

## 9. What the deck does NOT cover (do not invent)
Dockerfile contents, docker-compose.yml, Docker networks (Lab 7 README says "Docker networks come in a later lab"), Kubernetes, CI/CD pipelines beyond Git-push auto-deploy, secrets managers, HTTPS/TLS setup (platform-provided), deploying TCP/WebSocket/Redis services, MongoDB Atlas network access for hosts (note: Atlas IP allowlist must permit the host; Atlas_Setup.md in the Lab 7 zip covers Atlas but not deployment).

---
## Checklist: what a project following this lab should exhibit
1. Monorepo with one folder per deployable (each service + gateway + frontend), each with its own `package.json`, and each deployed as a separate project using Root Directory (or a `render.yaml` with `rootDir` per service).
2. Each NestJS app listens on `Number(process.env.PORT) || <default>` and binds `0.0.0.0` (`app.listen(port, "0.0.0.0")`); no hard-coded production ports.
3. Every service exposes `GET /health`; the gateway `/health` aggregates `up/down` for each downstream service; Render config uses `healthCheckPath: /health`.
4. Service-to-service URLs come from env vars (`USERS_SERVICE_URL`, `PRODUCTS_SERVICE_URL`, `ORDERS_SERVICE_URL`) set per environment, never hard-coded localhost; deploy order is users -> products -> orders -> gateway -> frontend -> gateway redeploy.
5. Only the gateway enables CORS, with `FRONTEND_ORIGIN` parsed as a comma-separated list (trim, drop empties, no trailing slashes) covering every deployed frontend origin.
6. Frontend reads `NEXT_PUBLIC_API_URL` (trailing slash stripped, localhost fallback), the browser calls only the gateway, and the env var is set for Production and Preview with a rebuild after changes.
7. For Vercel serverless with NestJS 12: `"type": "module"`, `engines.node` `24.x`, tsconfig `module`/`moduleResolution` `nodenext`, and `.js` extensions on local imports.
8. For Netlify: `netlify.toml` with `base = "frontend"`, `command = "npm run build"`, `publish = ".next"`, and `@netlify/plugin-nextjs` plugin.
9. No persistent data in in-memory arrays; each service persists to a real database (MongoDB Atlas with `MONGODB_URI` from env), with real credentials only in platform env settings, never committed.
10. If a Docker path is claimed (Render): a Dockerfile per service folder, `PORT=10000` env, Auto-Deploy on commit, and `render.yaml` with `runtime: docker`, `rootDir`, `healthCheckPath`, `fromService` URLs and `sync: false` for `FRONTEND_ORIGIN`. Note TCP/WebSocket/Redis features from Lab 7 need an always-on host, not Vercel Functions (inference).
