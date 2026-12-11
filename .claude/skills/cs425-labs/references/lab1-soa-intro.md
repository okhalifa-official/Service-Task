# Lab 1 - Introduction to Service-Oriented Architecture (concepts only)

Sources: `#1-Lab.pptx` (31 slides + speaker notes), `Lab-1.pdf` (course rules page). No code this week; "Do not open NestJS or React". Running example: a "Campus shop" (products, customers, later orders). Instructor note: SOAP may appear on lecture exams; labs implement REST.

## Course logistics (Lab-1.pdf)
- Coursework is out of 40: 20 project, 10 lab assignments, 10 lecture quizzes.
- Project teams of 4-6; form teams and pick an idea in the first 3 weeks; project work starts in lab from week 4; real-client collaboration recommended.
- Grading "rubric wants responsibilities, not folders" (slide 3).

## Evolution of code style (each invented to fix the previous one's pain)
1. Spaghetti: one script mixing UI, rules, DB calls; globals, copy-paste; "one tangled Express file is still spaghetti".
2. OOP: data + behaviour in classes, encapsulation; still can be one deploy.
3. Components: reusable blocks with a published interface (React, npm packages, Nest modules). A Nest module becomes a service only with a network contract.
4. Services: programs that talk through contracts; clients must not import your database.

## Design patterns named (starter set the course will touch)
- Facade / Gateway: one front door to many internals (-> API gateway).
- Repository: hide load/save from HTTP code.
- DTO / Contract: JSON shape in and out.
- Adapter: wrap a foreign API cleanly.
- Observer / Events: announce changes (Week 09).
- Singleton (careful): one shared config or pool.
- SOLID (slide shows only the five names): Single responsibility, Open/closed, Liskov substitution, Interface segregation, Dependency inversion.

## Server architectures
| Architecture | Shape | Limitation |
|---|---|---|
| Client-server monolith | One app server: UI + rules + data access; one shared DB; one deploy | Crash stops whole shop; one release train; locked stack. "Still a valid baseline - not a failure" |
| Layered / N-tier | Presentation -> Business/Domain -> Data access -> Database | Still one system, DB often shared; fixes spaghetti inside a monolith, not microservices by itself |
| SOA | Shared reusable services with contracts; apps composed from them | Design approach, not a deploy rule |
| Microservices | Independently deployed services, often one DB per service, talk via HTTP/TCP/later messages, API Gateway as common front door | More moving parts |

- SOA roles (slide 20 diagram): service provider registers with service registry (1); consumer looks up in registry (2); consumer makes remote call to provider (3).
- Timeline diagram: monolith -> frontend+backend -> microservices behind API gateway/BFF each with own DB -> micro-frontends + microservices. Account / Inventory / Shipping each with their own DB.
- SOA = design approach; microservice = deploy/ownership style. "Related, not identical - tiny folders with one DB is incomplete." Do not say SOA is obsolete.
- Slide notes: Labs 02-03 start as monolith (Express :4000); "Independent HTTP apps in Labs 04 and 06 are services. They are not yet a microservice system"; TCP later (Lab 08); gateway is the goal of the course. (Lab numbering in slide notes follows an older syllabus; treat as sequencing hints only.)

## What is a service? (memorise: three markers)
1. Owns a job: one clear responsibility (products, users, orders).
2. Exposes a contract: paths, methods, JSON, status codes other programs can depend on.
3. Hides storage: callers never touch your Mongo collections.
- A service is a program with a contract, not a Mongo collection. Three collections = no real boundaries. Copying folders is not microservices.

## Coupling and cohesion
- Loose coupling: changing Product should not rewrite User; depend on the contract, not private files. Tight = importing another service's models.
- High cohesion: product code and product data stay together; do not store user emails in Product. (Week 06 makes data ownership concrete.)

## The contract is the product
Contract = method + path (`GET /products/:id`), JSON fields callers send/receive, status codes callers may see, what counts as a breaking change. NOT the framework (Express vs Nest can share a contract). React (Week 05) uses the same `/products` contract.

## HTTP
Request (method, path, headers, body) -> response (status + promised body). No shared memory; works across machines. This course: HTTP outside, TCP later.

## SOAP vs REST (accurate)
| | SOAP | REST |
|---|---|---|
| Stands for / nature | Simple Object Access Protocol; a protocol | Representational State Transfer; architectural style |
| Exposes | operations (service interface) | resources (URIs) + HTTP methods; "exposes the data" |
| Format | XML only (envelope) | JSON usually; XML, plain text, HTML possible |
| Contract | WSDL | optional; OpenAPI as formal contract |
| Transport | often HTTP, not only | HTTP |
| Weight | heavier, more server/bandwidth, WS-* incl. WS-Security | lighter; secure via HTTPS |
| Analogy | envelope | postcard |
- Forbidden myths: "SOAP is secure, REST is not"; "REST has no contract". Security = HTTPS, auth, validation. Labs use REST for simplicity, not security.
- Rewrite RPC URLs as resources: `POST /AddUser` is poor (RPC/procedure); use `POST /users`.

## Common mistakes slide
NestJS is microservices (no: framework, not architecture) / SOAP secure, REST not / REST has no contract / A Mongo collection is a service / Folders = microservices.

## Knowledge check (answers from notes)
1. Three markers: responsibility, contract, hidden data. 2. `POST /AddUser` is RPC/procedure, not a resource. 3. One NestJS app is not automatically a microservice. 4. XML+WSDL/operations vs HTTP resources/JSON; not security. 5. Components: reusable in-process interfaces; services: network contracts + independent ownership.

## Checklist: what a project following this lab should exhibit
- [ ] Each service has ONE clear responsibility (e.g. users / courses / orders) documented in README/comments; no catch-all service.
- [ ] Each service has a written/observable contract: method + path, JSON request/response fields, status codes (README table or OpenAPI/Swagger).
- [ ] Each service hides its storage: its DB/collections are accessed only by that service; other services call its API (no shared models, no cross-service imports, no reading another service's collection).
- [ ] REST resource-style URLs with HTTP verbs (`POST /users`, `GET /products/:id`); no RPC verbs in paths (`/AddUser`, `/getAllCourses`).
- [ ] An API gateway / single front door exists (facade pattern); clients do not call internal services directly.
- [ ] Architecture is described honestly: services are independently runnable, own their data, communicate over HTTP; not merely NestJS modules or folders in one app.
- [ ] Loose coupling / high cohesion: no foreign data duplicated into a service (e.g. user emails inside products); changing one service does not force edits in another.
- [ ] Code is layered (controller -> service/business -> repository/data) rather than spaghetti; DTOs define JSON shapes.
- [ ] Documentation/report does not repeat the myths (NestJS = microservices; SOAP secure vs REST insecure; REST has no contract).
- [ ] Project meets team/process expectations: 4-6 members, real-client collaboration encouraged.
