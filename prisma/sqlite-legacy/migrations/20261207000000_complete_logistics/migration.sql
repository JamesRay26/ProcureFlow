-- Archived SQLite migration.
ALTER TABLE "Request" ADD COLUMN "reviewNotes" TEXT;
ALTER TABLE "Request" ADD COLUMN "currentCheckpoint" INTEGER NOT NULL DEFAULT 1;

CREATE TABLE "ShipmentScan" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "requestId" TEXT NOT NULL,
  "checkpointStep" INTEGER NOT NULL,
  "checkpointName" TEXT NOT NULL,
  "location" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "notes" TEXT,
  "latitude" REAL NOT NULL,
  "longitude" REAL NOT NULL,
  "scannedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "scannedById" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  FOREIGN KEY ("requestId") REFERENCES "Request"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY ("scannedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "ShipmentScan_requestId_idx" ON "ShipmentScan"("requestId");
CREATE INDEX "ShipmentScan_organizationId_idx" ON "ShipmentScan"("organizationId");
