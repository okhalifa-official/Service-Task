// Base URL of the chat-service (Socket.IO + REST + SSE all live on this one server).
// Serves Part 1 (Socket.IO client) and Part 2 (SSE dashboard) of the live-chat assignment.
export const CHAT_URL: string = (process.env.NEXT_PUBLIC_CHAT_URL || 'http://localhost:3004').replace(/\/+$/, '');
