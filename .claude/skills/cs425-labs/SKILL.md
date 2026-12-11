---
name: cs425-labs
description: Use when reviewing, upgrading, or extending this CS425 (Service-Oriented Computing) course project — NestJS microservices, API gateway, service-to-service communication (HTTP fetch, TCP ClientProxy, Socket.IO, SSE, webhooks), MongoDB Atlas per-service databases, Next.js App Router frontend, TypeScript/Zod validation, or deploying to Render/Vercel/Netlify — and you need to know what the course labs actually teach and expect.
---

# CS425 Labs Reference

## Overview
Distilled content of the CS425 labs (Labs 1, 3–7, the revision sheet, and the deployment deck). The **labs are the grading baseline**: when upgrading the project, match lab conventions first, then add improvements on top and label them as beyond-lab.

Source material lives in `../../../Labs` relative to the project root (`Service_CS425/Labs`), but read the references below instead of re-extracting.

## Which reference to load

| Task touches… | Read |
|---|---|
| SOA principles, service boundaries, REST vs RPC, gateway concept | `references/lab1-soa-intro.md` |
| TS strictness, `unknown` vs `any`, Zod, React Hook Form, async | `references/lab3-typescript.md` |
| Next.js App Router, server/client components, metadata, SSG/ISR | `references/lab4-nextjs.md` |
| NestJS module/controller/service/DTO, guards, middleware | `references/lab5-nestjs-basics.md` |
| Gateway `forward()`, per-service Mongo DB, health, error mapping, ports | `references/lab6-microservices-gateway.md` |
| TCP microservice, `@MessagePattern`, `ClientProxy`, `RpcException`, Socket.IO chat, SSE, webhooks | `references/lab7-service-communication.md` |
| Render/Vercel/Netlify, `PORT`, CORS origins, deploy order | `references/deployment.md` |
| What the instructor emphasizes as exam/grading points across labs | `references/revision.md` |

Each reference ends with a **"Checklist: what a project following this lab should exhibit"** — use those checklists as the review rubric.

## Core conventions (quick reference)
- One NestJS app per concern; gateway is the **only** public entry and the only app with CORS; frontend calls only `NEXT_PUBLIC_API_URL`.
- Every app: `ConfigModule.forRoot({ isGlobal: true })`, `GET /health`, ports from env.
- Each domain service owns its own DB (`MONGODB_URI`, `MONGODB_DB_NAME`); no service reads another's collections.
- Gateway error mapping: unreachable/timeout → 503, invalid JSON → 502, downstream status passes through. All outbound calls time out at 5000 ms.
- Cross-service validation: downstream 404 → 400 "X does not exist".
- Lab 7: at least one service over TCP (`Transport.TCP`, `@MessagePattern({ cmd: 'resource.action' })`, `RpcException`), gateway uses `ClientProxy` + `firstValueFrom(...pipe(timeout(5000)))`.

## Known lab gaps (improvements, not violations)
Labs do **not** require: `ValidationPipe`/class-validator in Lab 6 code (revision sheet recommends it), stock decrement on order, rate limiting, retries/circuit breakers, real auth (Lab 8). Adding these is an upgrade; their absence is not a lab deviation.

## Common mistakes
- Flagging a lab-sanctioned simplification as a bug — check the reference's "limitations" notes first.
- Calling NestJS modules in one app "microservices" (Lab 1 explicitly rejects this).
- Copying `.env` values into code or docs — use `.env.example` with placeholders.
