-- Admin verified a gateway refund in its portal. The ledger uses the same
-- receipt prefix as a bank transfer, but records a gateway resolution.
UPDATE refunds AS r
SET channel = 'ORIGINAL', transfer_reference = NULL
FROM payment_transactions AS t
WHERE r.channel = 'BANK_TRANSFER'
  AND r.external_refund_id LIKE 'REFUND:MANUAL:%'
  AND t.payment_id = r.payment_id
  AND t.external_transaction_id = r.external_refund_id
  AND t.payload ? 'resolution'
  AND t.payload->>'manual' IS DISTINCT FROM 'true';
