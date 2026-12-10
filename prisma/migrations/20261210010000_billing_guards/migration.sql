-- PACROTEK ONE – database-level financial guards.
-- These protect data even if application code is bypassed.

-- 1. Duplicate billing prevention: a work order may have at most ONE primary,
--    non-voided billing allocation. Management-approved exceptions are stored
--    with is_primary_billing = false and reference an approval request.
CREATE UNIQUE INDEX "uq_wo_primary_billing"
  ON "invoice_work_order_allocations" ("work_order_id")
  WHERE "is_primary_billing" = true AND "is_voided" = false;

ALTER TABLE "invoice_work_order_allocations"
  ADD CONSTRAINT "ck_exception_requires_approval"
  CHECK ("is_primary_billing" = true OR "approval_request_id" IS NOT NULL);

-- 2. Sanity checks on money.
ALTER TABLE "invoices" ADD CONSTRAINT "ck_invoice_amount_paid_nonneg" CHECK ("amount_paid" >= 0);
ALTER TABLE "invoices" ADD CONSTRAINT "ck_invoice_exchange_rate_pos" CHECK ("exchange_rate" > 0);
ALTER TABLE "payments" ADD CONSTRAINT "ck_payment_amount_pos" CHECK ("amount" > 0);
ALTER TABLE "payment_allocations" ADD CONSTRAINT "ck_payment_alloc_pos" CHECK ("amount" > 0);
ALTER TABLE "expenses" ADD CONSTRAINT "ck_expense_amount_pos" CHECK ("amount" > 0);
ALTER TABLE "purchase_orders" ADD CONSTRAINT "ck_po_value_nonneg" CHECK ("total_value" >= 0);
ALTER TABLE "work_order_po_allocations" ADD CONSTRAINT "ck_po_alloc_pos" CHECK ("amount" > 0);
ALTER TABLE "exchange_rates" ADD CONSTRAINT "ck_fx_rate_pos" CHECK ("rate" > 0);
ALTER TABLE "rate_card_versions" ADD CONSTRAINT "ck_rate_amount_nonneg" CHECK ("amount" >= 0);

-- 3. Finalized invoices are immutable in their financial substance.
--    Only payment-driven fields (status, amount_paid, balance) and void
--    metadata may change once finalized_at is set.
CREATE OR REPLACE FUNCTION protect_finalized_invoice() RETURNS trigger AS $$
BEGIN
  IF OLD."finalized_at" IS NOT NULL THEN
    IF NEW."subtotal" IS DISTINCT FROM OLD."subtotal"
       OR NEW."tax_amount" IS DISTINCT FROM OLD."tax_amount"
       OR NEW."total" IS DISTINCT FROM OLD."total"
       OR NEW."currency" IS DISTINCT FROM OLD."currency"
       OR NEW."customer_id" IS DISTINCT FROM OLD."customer_id"
       OR NEW."invoice_date" IS DISTINCT FROM OLD."invoice_date"
       OR NEW."exchange_rate" IS DISTINCT FROM OLD."exchange_rate"
       OR NEW."total_base" IS DISTINCT FROM OLD."total_base"
       OR NEW."number" IS DISTINCT FROM OLD."number"
       OR NEW."finalized_at" IS DISTINCT FROM OLD."finalized_at" THEN
      RAISE EXCEPTION 'FINALIZED_INVOICE_IMMUTABLE: invoice % is finalized; issue a credit note or adjustment instead', OLD."number"
        USING ERRCODE = 'P0001';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_protect_finalized_invoice
  BEFORE UPDATE ON "invoices"
  FOR EACH ROW EXECUTE FUNCTION protect_finalized_invoice();

CREATE OR REPLACE FUNCTION protect_finalized_invoice_children() RETURNS trigger AS $$
DECLARE
  inv_id text;
  fin timestamptz;
BEGIN
  inv_id := COALESCE(NEW."invoice_id", OLD."invoice_id");
  SELECT "finalized_at" INTO fin FROM "invoices" WHERE "id" = inv_id;
  IF fin IS NOT NULL THEN
    -- allow voiding a billing allocation (is_voided false -> true) only
    IF TG_TABLE_NAME = 'invoice_work_order_allocations' AND TG_OP = 'UPDATE'
       AND NEW."amount" = OLD."amount" AND NEW."work_order_id" = OLD."work_order_id"
       AND OLD."is_voided" = false AND NEW."is_voided" = true THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'FINALIZED_INVOICE_IMMUTABLE: lines of finalized invoice % cannot be changed', inv_id
      USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_protect_finalized_invoice_items
  BEFORE INSERT OR UPDATE OR DELETE ON "invoice_items"
  FOR EACH ROW EXECUTE FUNCTION protect_finalized_invoice_children();

CREATE TRIGGER trg_protect_finalized_invoice_wo_alloc
  BEFORE INSERT OR UPDATE OR DELETE ON "invoice_work_order_allocations"
  FOR EACH ROW EXECUTE FUNCTION protect_finalized_invoice_children();

-- 4. Audit log is append-only.
CREATE OR REPLACE FUNCTION audit_log_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'AUDIT_LOG_APPEND_ONLY' USING ERRCODE = 'P0001';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_audit_log_append_only
  BEFORE UPDATE OR DELETE ON "audit_logs"
  FOR EACH ROW EXECUTE FUNCTION audit_log_append_only();
