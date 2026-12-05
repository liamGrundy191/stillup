UPDATE "Monitor" SET "failures" = 0, "status" = 'PENDING' WHERE "status" = 'DOWN';

CREATE UNIQUE INDEX "Incident_one_open_per_monitor" ON "Incident"("monitorId") WHERE "resolvedAt" IS NULL;
