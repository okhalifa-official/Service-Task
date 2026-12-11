# Lab 3 - Introduction to TypeScript (React + Vite + Zod + React Hook Form)

Sources: `#3-Lab.pptx` (30 slides, Eng. Mohamed Soltan) and `Week 3 Typescript.rar` (extracted OK with bsdtar). Project: "Student Registration Form". Teaching rule: ES modules only (`import`/`export`), never `module.exports`/`require()`; prefer `unknown` over `any`; types vanish at runtime; Zod checks runtime values; RHF manages form state and does not replace Zod; assertions are not validation. Generics not taught deeply.

## Stack and commands
- Vite + React 19 + TypeScript (`react-ts` template), `zod` ^4, `react-hook-form` ^7, `@hookform/resolvers` ^5.
- Create: `npm create vite@latest week3-typescript -- --template react-ts`, `cd week3-typescript`, `npm install`, then `npm install react-hook-form zod @hookform/resolvers`.
- Run: `npm install`, `npm run dev` (http://localhost:5173), `npm run build` = `tsc --noEmit && vite build`, `npm run preview`.
- package.json has `"type": "module"`; scripts `dev: vite`, `build: tsc --noEmit && vite build`, `preview: vite preview`.

## Folder structure
```
Code_Folder/
  index.html  package.json  tsconfig.json  vite.config.ts  Steps.txt
  src/ main.tsx  App.tsx  types.ts  typeExamples.ts  asyncExamples.ts  validation.ts  styles.css
```
`vite.config.ts`: `defineConfig({ plugins: [react()] })`. `index.html` has `<div id="root">` and `<script type="module" src="/src/main.tsx">`.

## tsconfig.json (key options the lab says to recognise)
```json
{ "compilerOptions": { "target": "ES2022", "lib": ["ES2022","DOM","DOM.Iterable"],
  "module": "ESNext", "moduleResolution": "Bundler", "jsx": "react-jsx",
  "strict": true, "noEmit": true, "isolatedModules": true,
  "verbatimModuleSyntax": true, "skipLibCheck": true },
  "include": ["src","vite.config.ts"] }
```
- `strict` stronger checks (null/undefined); `Bundler` Vite-style imports; `react-jsx` JSX; `noEmit` type-check only (Vite builds); `DOM` browser types; `verbatimModuleSyntax` keeps type vs value imports explicit => use `import type`.

## TypeScript concepts taught (with lab snippets)
- Basics: `let studentName: string = "Mona"; let skills: string[]; let id: string | number = 101; let status: "online" | "offline"`.
- Inference: prefer inferred types for obvious locals (`let courseName = 'SOA'`); explicit on parameters/public APIs.
- Functions: `function price(value: number, tax = 0.14): number`; optional param `id?: number` with `id ?? "No ID"`; function type `type Formatter = (name: string) => string`.
- Styles: function declaration vs arrow; `interface` vs `type` alias; `import type { Student } from './types'`.
- Union + literal: `type StudentStatus = "draft" | "submitted" | "approved"`.
- Narrowing: `if (typeof id === "string") return id.toUpperCase(); return id.toFixed(0);`.
- `any` (unsafe escape hatch, compiles then fails at runtime) vs `unknown` (must narrow via typeof/instanceof/schema first; use for external data and `catch` values).
- null/undefined: `string | null | undefined`; `?.` optional chaining; `??` fallback for null/undefined only.
- Nested interfaces + extension + typed arrays:
```ts
export interface Address { city: string; country: string; }
export interface Person { name: string; email: string; }
export interface Student extends Person { age: number; status: StudentStatus; address: Address; }
export type StudentFormatter = (student: Student) => string;
export const sampleStudents: Student[] = [ ... ];
```
- "Service payloads are usually nested objects - model them explicitly."
- Modules: `export interface ...`, `import { formatStudent } from "./types"; import type { Student } from "./types";`.
- Async: async functions always return a Promise.
```ts
export async function saveStudent(student: StudentFormData): Promise<SaveResult> { await wait(450); return { ok: true, id: Date.now(), message: `...` }; }
saveStudent(s).then(r => r.message).catch((error: unknown) => { const message = error instanceof Error ? error.message : "Unknown error"; ... }).finally(() => console.log("..."));
const [courses, statuses] = await Promise.all([loadCourses(), loadStatuses()]);
await Promise.allSettled([loadCourses(), loadStatuses()]);
```
  - `Promise.all`: independent work, need every value, one rejection rejects all. `Promise.allSettled`: wait for every outcome. Do not use for dependent steps. Mistake to avoid: awaiting independent requests one-by-one.
- Type assertions: `document.querySelector("#student-name") as HTMLInputElement | null; element?.value ?? ""`. Assertion != conversion != validation; bad use = forcing untrusted API data into a type.
- Decorators: concept only (`@logMethod` wraps a method) - preview for NestJS.
- React typing: `interface WelcomeProps { name: string }`, `function Welcome({ name }: WelcomeProps)`, `React.ChangeEvent<HTMLInputElement>`; state may include null: `useState<StudentFormData | null>(null)`.

## Runtime validation: Zod + RHF (the key pattern)
Flow: Input -> React Hook Form -> `zodResolver` -> Zod schema -> validated `StudentFormData` -> async save.
```ts
// validation.ts
import { z } from "zod";
export const studentSchema = z.object({
  name: z.string().min(2),
  email: z.email(),
  age: z.number().int().min(16),
  status: z.enum(["draft", "submitted", "approved"]),
  address: z.object({ city: z.string().min(2), country: z.string().min(2) }),
});
export type StudentFormData = z.infer<typeof studentSchema>;   // single source of truth
export function validateUnknownStudent(data: unknown) { return studentSchema.safeParse(data); }
```
```tsx
// App.tsx
import { zodResolver } from "@hookform/resolvers/zod";
import { studentSchema, type StudentFormData } from "./validation";
const { register, handleSubmit, reset, formState: { errors, isSubmitting } } =
  useForm<StudentFormData>({ resolver: zodResolver(studentSchema), defaultValues: { ... } });
async function onSubmit(data: StudentFormData): Promise<void> { try { await saveStudent(data); } catch (error: unknown) { ... } }
<form onSubmit={handleSubmit(onSubmit)}>
<input id="student-name" {...register("name")} />  {errors.name && <small>{errors.name.message}</small>}
<input type="number" {...register("age", { valueAsNumber: true })} />   // HTML values are text; convert before z.number()
<input {...register("address.city")} />  {errors.address?.city && ...}
<button type="submit" disabled={isSubmitting}>
```
- `main.tsx`: `const rootElement = document.getElementById("root"); if (!rootElement) throw new Error("Root element was not found"); createRoot(rootElement).render(<StrictMode><App /></StrictMode>)`.
- Test data: invalid (Name "M", Email "wrong", Age 10, City "C") must show errors; valid (Mona Ali / mona@example.com / 20 / Approved / Cairo / Egypt) saves.
- `safeParse` returns success+data or issues (does not throw); `parse` throws.

## Common mistakes listed by the lab
any whenever TS complains (keep real type / narrow / unknown); interface "validates" data (no - Zod); `as Student` on external data (validate first); sequential awaits of independent requests (Promise.all); mixing import/export with require (use ES modules consistently).

## Checklist: what a project following this lab should exhibit
- [ ] All TypeScript files use ES modules (`import`/`export`, `import type` for types); no `require()`/`module.exports` in TS source (NestJS decorator/CommonJS output via tsconfig is fine).
- [ ] `tsconfig.json` has `"strict": true`; no blanket `any` - `unknown` + narrowing (or Zod) for external data and `catch (error: unknown)` with `instanceof Error`.
- [ ] Shared shapes are `interface`/`type` declarations (nested interfaces, `extends`, `Entity[]`, literal unions like status enums) rather than inline untyped objects.
- [ ] External/untrusted data (forms, API responses, request bodies) is validated at runtime (Zod schema or class-validator DTO); TS types alone are not treated as validation; assertions (`as X`) not used to skip validation.
- [ ] Frontend forms use React Hook Form + `zodResolver` with a Zod schema and `type X = z.infer<typeof schema>`; number inputs use `valueAsNumber`; errors from `formState.errors` rendered; submit button disabled while `isSubmitting`.
- [ ] Async code uses `async/await` with `Promise<T>` return types, try/catch with `unknown` errors, and `Promise.all` for independent parallel calls (`allSettled` when partial failure is acceptable).
- [ ] Null/undefined handled explicitly (`?.`, `??`, `T | null` state) instead of assuming presence.
- [ ] Function types / typed props / typed events (`React.ChangeEvent<HTMLInputElement>`) used in React components.
- [ ] Build includes type-check (`tsc --noEmit` in build for Vite projects) and passes.
