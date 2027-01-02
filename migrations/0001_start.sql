CREATE TABLE rates (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  give_rate REAL NOT NULL, take_rate REAL NOT NULL, border_rate REAL, min_mmk REAL,
  pay_thb TEXT, pay_mmk TEXT, qr_thb TEXT, qr_mmk TEXT, rules TEXT,
  updated_at TEXT, rate_updated_at TEXT
);
CREATE TABLE orders (
  id TEXT PRIMARY KEY, order_no TEXT NOT NULL UNIQUE,
  direction TEXT NOT NULL CHECK (direction IN ('THB_MMK', 'MMK_THB')),
  send_amount REAL NOT NULL, receive_amount REAL NOT NULL, rate REAL NOT NULL,
  name TEXT NOT NULL, phone TEXT NOT NULL, receive_method TEXT NOT NULL, receive_account TEXT NOT NULL,
  slip_path TEXT, recv_qr_path TEXT, payout_slip_path TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'rejected')),
  note TEXT, created_at TEXT NOT NULL
);
CREATE INDEX orders_status ON orders (status, created_at);
CREATE INDEX orders_at ON orders (created_at);
-- Photos as base64 text. kind: slips (owner only), payouts and qr (anyone who has the name)
CREATE TABLE files (kind TEXT NOT NULL, name TEXT NOT NULL, type TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (kind, name));
CREATE TABLE push_subs (
  id INTEGER PRIMARY KEY, role TEXT NOT NULL CHECK (role IN ('admin', 'user', 'rate')), order_no TEXT NOT NULL DEFAULT '',
  lang TEXT NOT NULL, endpoint TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL,
  UNIQUE (endpoint, role, order_no)
);
CREATE INDEX push_role ON push_subs (role, order_no, id);
CREATE TABLE owner (
  id INTEGER PRIMARY KEY CHECK (id = 1), email TEXT NOT NULL, salt TEXT NOT NULL, pw_hash TEXT NOT NULL,
  totp TEXT NOT NULL, totp_on INTEGER NOT NULL DEFAULT 0, totp_step INTEGER NOT NULL DEFAULT 0
);
-- full = 0 after the password alone, 1 after the 6-digit code or a passkey
CREATE TABLE sessions (token TEXT PRIMARY KEY, full INTEGER NOT NULL, until INTEGER NOT NULL);
CREATE TABLE passkeys (id TEXT PRIMARY KEY, alg INTEGER NOT NULL, spki TEXT NOT NULL);
CREATE TABLE once (k TEXT PRIMARY KEY, until INTEGER NOT NULL);
CREATE TABLE hits (k TEXT PRIMARY KEY, n INTEGER NOT NULL, until INTEGER NOT NULL);
CREATE TABLE meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);
