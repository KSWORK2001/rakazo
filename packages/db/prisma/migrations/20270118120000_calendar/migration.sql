CREATE TABLE "calendar_events" (
    "id" TEXT PRIMARY KEY,
    "spaceId" TEXT NOT NULL REFERENCES "spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "externalId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "allDay" BOOLEAN NOT NULL DEFAULT false,
    "timeZone" TEXT,
    "location" TEXT,
    "notes" TEXT,
    "url" TEXT,
    "pending" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE UNIQUE INDEX "calendar_events_spaceId_userId_externalId_key" ON "calendar_events"("spaceId", "userId", "externalId");
CREATE INDEX "calendar_events_spaceId_userId_startsAt_idx" ON "calendar_events"("spaceId", "userId", "startsAt");
CREATE INDEX "calendar_events_userId_idx" ON "calendar_events"("userId");

ALTER TABLE "calendar_events" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "calendar_events_tenant" ON "calendar_events"
    USING ("spaceId" = current_setting('app.space_id', true) AND "userId" = current_setting('app.user_id', true));
CREATE POLICY "calendar_events_system" ON "calendar_events"
    USING ((SELECT app_rls_bypass()));

CREATE TABLE "calendar_syncs" (
    "spaceId" TEXT NOT NULL REFERENCES "spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "installId" TEXT REFERENCES "capability_installs"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    "writable" BOOLEAN NOT NULL DEFAULT false,
    "syncedAt" TIMESTAMP(3),
    "error" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    PRIMARY KEY ("spaceId", "userId")
);

CREATE INDEX "calendar_syncs_userId_idx" ON "calendar_syncs"("userId");
CREATE INDEX "calendar_syncs_installId_idx" ON "calendar_syncs"("installId");

ALTER TABLE "calendar_syncs" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "calendar_syncs_tenant" ON "calendar_syncs"
    USING ("spaceId" = current_setting('app.space_id', true) AND "userId" = current_setting('app.user_id', true));
CREATE POLICY "calendar_syncs_system" ON "calendar_syncs"
    USING ((SELECT app_rls_bypass()));
