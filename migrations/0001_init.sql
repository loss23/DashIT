CREATE TABLE accounts (
  id TEXT PRIMARY KEY, uid TEXT NOT NULL, email TEXT NOT NULL, role TEXT NOT NULL CHECK (role IN ('client','msp','tech')),
  name TEXT NOT NULL, area TEXT NOT NULL, rate REAL, skills TEXT NOT NULL DEFAULT '[]', bio TEXT NOT NULL DEFAULT '',
  team TEXT NOT NULL DEFAULT '[]', online INTEGER NOT NULL DEFAULT 1, closed INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
CREATE UNIQUE INDEX accounts_one_per_role ON accounts(uid, role) WHERE closed = 0;
CREATE INDEX accounts_online ON accounts(online, closed);
CREATE TABLE suspended (uid TEXT PRIMARY KEY, at INTEGER NOT NULL);
CREATE TABLE orders (
  id TEXT PRIMARY KEY, client TEXT NOT NULL REFERENCES accounts(id), status TEXT NOT NULL DEFAULT 'open', items TEXT NOT NULL,
  fee REAL NOT NULL, price REAL NOT NULL, list REAL NOT NULL, rush TEXT NOT NULL, at TEXT, place TEXT NOT NULL, area TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL, who TEXT NOT NULL, to_pro TEXT, pro TEXT, tech TEXT, eta TEXT, fix TEXT,
  rating INTEGER, created INTEGER NOT NULL, done_at INTEGER);
CREATE INDEX orders_client ON orders(client, created);
CREATE INDEX orders_pro ON orders(pro, created);
CREATE INDEX orders_status ON orders(status, created);
CREATE TABLE offers (order_id TEXT NOT NULL REFERENCES orders(id), pro TEXT NOT NULL, price REAL NOT NULL, eta TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL, PRIMARY KEY (order_id, pro));
CREATE INDEX offers_pro ON offers(pro);
CREATE TABLE declined (order_id TEXT NOT NULL, pro TEXT NOT NULL, PRIMARY KEY (order_id, pro));
-- pro: which pro the conversation is with, so a replacement never sees the last one's messages
CREATE TABLE messages (id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), pro TEXT NOT NULL, sender TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX messages_order ON messages(order_id, pro, at);
CREATE INDEX messages_sender ON messages(sender, at);
