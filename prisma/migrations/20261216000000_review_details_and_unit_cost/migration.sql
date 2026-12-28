-- Record who decided a request and when on the request itself (TC-RW-03/04),
-- and hold a real unit cost so managers never see an invented estimate.
ALTER TABLE "InventoryItem" ADD COLUMN "unitCost" DECIMAL(12,2);
ALTER TABLE "InventoryItem" ADD CONSTRAINT "InventoryItem_unitCost_nonnegative" CHECK ("unitCost" IS NULL OR "unitCost" >= 0);

ALTER TABLE "Request" ADD COLUMN "reviewedAt" TIMESTAMP(3);
ALTER TABLE "Request" ADD COLUMN "reviewedById" TEXT;
CREATE INDEX "Request_reviewedById_idx" ON "Request"("reviewedById");
ALTER TABLE "Request" ADD CONSTRAINT "Request_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Existing decisions: copy the latest matching decision from the audit trail.
UPDATE "Request" r SET "reviewedAt" = d."createdAt", "reviewedById" = d."userId"
FROM (
  SELECT DISTINCT ON ("requestId") "requestId", "createdAt", "userId"
  FROM "AuditLog" WHERE "actionType" IN ('APPROVAL', 'REJECTION', 'RETURNED') AND "requestId" IS NOT NULL
  ORDER BY "requestId", "createdAt" DESC
) d
WHERE d."requestId" = r."id" AND r."status" <> 'PENDING';
