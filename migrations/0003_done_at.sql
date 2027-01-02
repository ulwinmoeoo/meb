-- When an order was settled: its photos are deleted 7 days later
ALTER TABLE orders ADD COLUMN done_at TEXT;
UPDATE orders SET done_at = created_at WHERE status <> 'pending';
CREATE INDEX orders_done ON orders (done_at);
