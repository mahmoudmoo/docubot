-- DOC-24: per-bot overrides of the widget rate limits. NULL keeps the global defaults (20 messages
-- per visitor per minute, WIDGET_BOT_DAILY_LIMIT per bot per day); the live demo bot is seeded with
-- stricter values. Nullable columns only (expand step): the previous API ignores them, so an
-- Instant Rollback stays safe.
ALTER TABLE "Bot" ADD COLUMN "widgetVisitorPerMinute" INTEGER,
ADD COLUMN "widgetDailyLimit" INTEGER;

ALTER TABLE "Bot" ADD CONSTRAINT "Bot_widgetVisitorPerMinute_positive_check" CHECK ("widgetVisitorPerMinute" IS NULL OR "widgetVisitorPerMinute" > 0);
ALTER TABLE "Bot" ADD CONSTRAINT "Bot_widgetDailyLimit_positive_check" CHECK ("widgetDailyLimit" IS NULL OR "widgetDailyLimit" > 0);
