/**
 * Jest `setupFiles` entry for unit and integration tests. Tests must never reach a real AI
 * API (Engineering Standards §7), so the fake provider is forced here regardless of the
 * developer's shell or `.env`.
 */
process.env.AI_PROVIDER = 'fake';
