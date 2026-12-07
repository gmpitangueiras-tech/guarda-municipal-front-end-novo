-- Enable RLS on the private idempotency table. No client policies are created.
-- Direct client access remains denied; SECURITY DEFINER RPCs run as their owner.
ALTER TABLE gm_retifications_private.request_idempotency ENABLE ROW LEVEL SECURITY;
