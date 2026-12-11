# enrollment-service

NestJS microservice that enrolls a user in a course (the Lab 6 "orders-service" pattern).
It owns its own MongoDB database (`enrollments_db`) and validates input by calling
`user-service` and `course-service` over HTTP (never their databases).

## Environment (`.env`, see `.env.example`)

| Key | Default / example |
|---|---|
| `PORT` | `3003` |
| `MONGODB_URI` | `mongodb+srv://<db_user>:<db_password>@<cluster-host>/` |
| `MONGODB_DB_NAME` | `enrollments_db` |
| `USER_SERVICE_URL` | `http://localhost:3000` |
| `COURSE_SERVICE_URL` | `http://localhost:3001` |

## Routes

Responses use the envelope `{ statusCode, message: 'Success', data }`.

| Method | Path | Result |
|---|---|---|
| GET | `/health` | `{ service: 'enrollment-service', status: 'ok' }` |
| GET | `/enrollments` | `Enrollment[]` |
| GET | `/enrollments/:id` | `Enrollment` or 404 "Enrollment not found" |
| POST | `/enrollments` `{ userId, courseId }` | 201 `Enrollment` |
| DELETE | `/enrollments/:id` | `{ id }` or 404 |

`Enrollment = { id, userId, courseId, courseName, price, enrolledAt }`.

POST errors: 400 validation / "User does not exist" / "Course does not exist";
409 "User is already enrolled in this course"; 503 "User service is unavailable" /
"Course service is unavailable" (network error, 5 s timeout, or other downstream failure).

## Run

```
cp .env.example .env   # then fill in real values
npm install
npm run start:dev      # watch mode
npm run build && npm start
npm test
```
