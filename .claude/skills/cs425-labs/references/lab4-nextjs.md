# Lab 4 - Introduction to Next.js (App Router)

Sources: `#4-Lab.pptx` (50 slides, Eng. Mohamed Soltan) and `Week4_Introduction_to_Nextjs.rar` (extracted OK with bsdtar). Project: "University Course Catalog". Targets Next.js 16.4, React 19, Node.js >= 20.9, TypeScript. Builds on Lab 3 (interfaces, typed arrays, ES modules, async/Promise, useState, Zod). Lab scope: keep small; no DB, auth, Server Actions or advanced caching yet.

## Create / run
- Check: `node -v`, `npm -v`. Create: `npx create-next-app@latest week4-nextjs` (or `npm create next-app@latest my-app --yes`).
- CLI choices: TypeScript Yes, App Router Yes, Tailwind No, `src/` directory No, import alias default `@/*`, Linter none.
- `npm install`, `npm run dev` (http://localhost:3000), `npm run build`, `npm start`.
- package.json: `next ^16.4.0`, `react`/`react-dom ^19.3.0`, `typescript ^5`, `@types/node ^20`; scripts `dev: next dev`, `build: next build`, `start: next start`.
- tsconfig: `strict: true`, `noEmit`, `moduleResolution: bundler`, `jsx: react-jsx`, plugin `next`, `"paths": {"@/*": ["./*"]}`.
- next.config.ts: `NextConfig` with `logging.browserToTerminal: true` and `images.remotePatterns` (https, images.unsplash.com, `pathname: "/**"`) showing how to allow external images.

## Folder structure (no src/)
```
app/
  layout.tsx  page.tsx  globals.css
  courses/page.tsx
  courses/[id]/page.tsx
  api/courses/route.ts
components/CourseSearch.tsx
lib/courses.ts          # Course interface, typed array, getCourseById()
next.config.ts  tsconfig.json  next-env.d.ts  package.json
```
Rules: do NOT create a router config; folders + special files create routes. `page.tsx` = UI at a URL; `layout.tsx` wraps pages; `route.ts` = HTTP endpoint. `components/*.tsx` and `api/*/route.ts` do not own page `<head>` metadata.

## File-based routing
| File | URL |
|---|---|
| app/page.tsx | / |
| app/courses/page.tsx | /courses |
| app/courses/[id]/page.tsx | /courses/:id (e.g. /courses/nextjs) |
| app/api/courses/route.ts | /api/courses |
- Navigation: `import Link from "next/link"; <Link href="/courses">Courses</Link>` for internal navigation (plain `<a href="/api/courses">` used for the API link, which is not a page route).

## Layout (verbatim pattern)
```tsx
export const metadata: Metadata = {
  title: { default: "University Course Catalog", template: "%s | University Course Catalog" },
  description: "..." };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (<html lang="en"><body><header>...<Link/> nav</header><main className="container">{children}</main><footer/></body></html>);
}
```
Layout persists across navigation; only page content changes. Layout metadata is inherited; `metadataBase: new URL("https://catalog.example.edu")` resolves relative canonical/OG URLs (shown on slides).

## Server vs Client Components
- Server Component = default (no directive): pages, layouts, data reads, non-interactive UI; less client JS. Lab: `app/page.tsx`, `app/courses/page.tsx` are Server Components.
- Client Component = `"use client";` first line; required for `useState`, event handlers, effects, browser APIs. Lab: `components/CourseSearch.tsx` (typed props `interface CourseSearchProps { courses: Course[] }`, `useState("")`, `onChange={(event) => setQuery(event.target.value)}`, filters with `.toLowerCase().includes(...)`, `key={course.id}`, `<Link href={`/courses/${course.id}`}>` works inside it).
- Pattern: server page reads data -> passes typed props to a small client "island". Do not add `"use client"` to every file; it does not make the whole page CSR.
- Server Component != SSR; Client Component != CSR (component boundary vs rendering strategy).
- Async data fits Server Components: `async function Page()` -> `await` data -> render; `Promise.all` for independent reads.

## Dynamic route [id] (current Next: params is a Promise)
```tsx
interface CoursePageProps { params: Promise<{ id: string }>; }
export function generateStaticParams() { return courses.map((course) => ({ id: course.id })); }
export async function generateMetadata({ params }: CoursePageProps): Promise<Metadata> {
  const { id } = await params; const course = getCourseById(id);
  if (!course) return { title: "Course Not Found" };
  return { title: course.title, description: course.description };
}
export default async function CourseDetailsPage({ params }: CoursePageProps) {
  const { id } = await params; const course = getCourseById(id);
  if (!course) { notFound(); }   // import { notFound } from "next/navigation"
  ...
}
```
Old tutorials with synchronous params are wrong. Real 404s for missing pages.

## Data layer
`lib/courses.ts`: `export interface Course { id; code; title; description }`, `export const courses: Course[]`, `export function getCourseById(id: string): Course | undefined`. Imported via alias `@/lib/courses`. "TypeScript contracts connect every layer."

## Route Handler (simple service)
```ts
// app/api/courses/route.ts  -> GET /api/courses
import { courses } from "@/lib/courses";
export async function GET() { return Response.json(courses); }
```
Route handlers can export GET, POST, PUT, PATCH, DELETE. Flow: Browser -> HTTP GET -> Route Handler -> JSON.

## Rendering strategies (WHERE and WHEN)
| | Where/when | Use | Example |
|---|---|---|---|
| CSR | browser, after JS loads | interactive/private, SEO not primary | analytics dashboard |
| SSR | server, per request (dynamic rendering) | fresh/personalised; public + SEO | flight search |
| SSG | build time, CDN-cacheable | stable shared content | program page, docs |
| ISR | static + revalidated later | catalog changing occasionally | course catalog |
- `generateStaticParams()` = SSG for dynamic routes. ISR: `revalidatePath("/courses")` (from `next/cache`) after data changes, or interval/tag. Static vs dynamic: dynamic when reading request-time data (cookies). Modern model: static shell + cached data + client interactive pieces mixed in one route.
- First question: "Can I produce useful HTML before the user's browser JavaScript does the work?" CSR is weakest default for public SEO.

## Metadata / SEO
- Three levels: global (`app/layout.tsx`), page (`export const metadata` in page), dynamic (`generateMetadata`). `title.template` "%s | Site".
- Every important route: unique descriptive title (not "Home") + page-specific description. Home example title "Computer Science Courses".
- Slides also show `alternates: { canonical: "/courses" }` on the listing page (not in the sample code); also robots, openGraph/twitter, `metadataBase`, icons.
- File-based: `app/robots.ts`, `app/sitemap.ts` (include dynamic course pages), `app/icon.png`, `app/opengraph-image.png`, `app/twitter-image.png`.
- Google ignores meta-keywords; do not stuff keywords. JSON-LD structured data only for content actually visible.
- SEO beyond metadata: one H1 and semantic headings, crawlable internal links, image alt text, stable URLs, real 404s, mobile/performance.

## Common mistakes (lab)
`"use client"` everywhere; creating a router config file; confusing Server Component with SSR; sync params copied from old tutorials; adding DB/auth/caching/Server Actions immediately.

## Checklist: what a project following this lab should exhibit
- [ ] Next.js App Router with TypeScript; routes by folders (`app/<route>/page.tsx`), dynamic `[id]` segments, root `app/layout.tsx` with shared nav/footer rendering `{children}`; no separate router config.
- [ ] Internal navigation uses `next/link` `<Link>`; no full-page `<a>` for internal pages.
- [ ] Server Components by default; `"use client"` only on small interactive files (state, events, effects); data fetched in server pages and passed as typed props.
- [ ] Dynamic pages type `params: Promise<{ id: string }>` and `await params`; use `notFound()` for missing resources.
- [ ] Metadata: site-wide `metadata` with `title.default` + `title.template` in layout; unique `metadata`/`generateMetadata` per page (dynamic from data); descriptive titles/descriptions.
- [ ] Rendering strategy chosen deliberately per page (SSG via `generateStaticParams`, ISR via `revalidate`/`revalidatePath` for changing public catalogs, CSR only for private/interactive); public SEO-critical content in initial HTML.
- [ ] Typed data contracts (interfaces) in `lib/`, imported with `@/` alias; Route Handlers (`route.ts`) return `Response.json(...)` for any Next-hosted API.
- [ ] Verified with `npm run build` (no type errors); dev on port 3000; Node >= 20.9.
- [ ] Bonus SEO artifacts when public: `app/robots.ts`, `app/sitemap.ts`, canonical alternates, Open Graph; semantic headings, alt text, internal links.
