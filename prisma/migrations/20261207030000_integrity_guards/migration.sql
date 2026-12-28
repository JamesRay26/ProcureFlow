ALTER TABLE "InventoryItem" ADD CONSTRAINT "InventoryItem_stock_bounds"
  CHECK ("stock" >= 0 AND "maxStock" > 0 AND "stock" <= "maxStock" AND "threshold" >= 0 AND "threshold" <= "maxStock");
ALTER TABLE "Request" ADD CONSTRAINT "Request_quantity_positive" CHECK ("quantity" > 0);
ALTER TABLE "InventoryAllocation" ADD CONSTRAINT "InventoryAllocation_quantity_positive" CHECK ("quantity" > 0);
ALTER TABLE "ShipmentScan" ADD CONSTRAINT "ShipmentScan_checkpoint_bounds" CHECK ("checkpointStep" BETWEEN 1 AND 4);

CREATE FUNCTION prevent_audit_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Audit records are append-only';
END;
$$;
CREATE TRIGGER "AuditLog_immutable" BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION prevent_audit_mutation();
