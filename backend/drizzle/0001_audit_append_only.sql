-- Custom migration: make audit_logs append-only and seed the hash-chain head.
--
-- This makes the log tamper-EVIDENT, not tamper-proof: a database superuser can still
-- disable triggers. The SHA-256 hash chain (Step 2.6) is what detects that kind of change.

CREATE OR REPLACE FUNCTION audit_logs_reject_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only: % is not allowed', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER audit_logs_no_update_delete
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION audit_logs_reject_mutation();
--> statement-breakpoint
CREATE TRIGGER audit_logs_no_truncate
  BEFORE TRUNCATE ON audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION audit_logs_reject_mutation();
--> statement-breakpoint

-- The chain head may be updated (it moves forward with every entry) but never removed.
CREATE OR REPLACE FUNCTION audit_chain_head_reject_delete() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_chain_head cannot be deleted or truncated (%)', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER audit_chain_head_no_delete
  BEFORE DELETE ON audit_chain_head
  FOR EACH ROW EXECUTE FUNCTION audit_chain_head_reject_delete();
--> statement-breakpoint
CREATE TRIGGER audit_chain_head_no_truncate
  BEFORE TRUNCATE ON audit_chain_head
  FOR EACH STATEMENT EXECUTE FUNCTION audit_chain_head_reject_delete();
--> statement-breakpoint

-- Genesis: the first audit entry's prev_hash will be 64 zeros.
INSERT INTO audit_chain_head (id, last_audit_id, last_hash)
VALUES (1, NULL, repeat('0', 64))
ON CONFLICT (id) DO NOTHING;
