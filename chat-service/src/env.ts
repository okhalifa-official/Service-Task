// Loads .env early and exposes the allowed browser origins. Needed because the @WebSocketGateway({ cors })
// decorator is evaluated at import time, before Nest's ConfigModule has read .env (supports Part 1 setup).
try {
  process.loadEnvFile();
} catch {
  // No .env file: rely on real environment variables.
}

/** FRONTEND_ORIGIN may hold one origin or a comma-separated list. */
export function frontendOrigins(): string[] {
  return (process.env.FRONTEND_ORIGIN || 'http://localhost:3002')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}
