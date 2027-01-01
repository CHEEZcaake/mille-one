-- A cart and favorites are replaced as a unit under one session revision.
CREATE TABLE sessions (
  id TEXT PRIMARY KEY NOT NULL,
  expires INTEGER NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  cart TEXT NOT NULL DEFAULT '[]' CHECK (json_type(cart) = 'array'),
  favorites TEXT NOT NULL DEFAULT '[]' CHECK (json_type(favorites) = 'array'),
  postcode TEXT,
  coupon TEXT CHECK (coupon = 'MILLE10')
) STRICT;
CREATE INDEX session_expiry ON sessions(expires);

-- Preview orders only. No account credentials, contact fields or payment details.
CREATE TABLE orders (
  number TEXT PRIMARY KEY NOT NULL,
  owner TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  fingerprint TEXT NOT NULL,
  summary TEXT NOT NULL CHECK (json_valid(summary)),
  pricing TEXT NOT NULL CHECK (json_valid(pricing)),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status = 'pending'),
  UNIQUE (owner, fingerprint),
  UNIQUE (owner, number)
) STRICT;

CREATE TABLE order_requests (
  owner TEXT NOT NULL,
  request_key TEXT NOT NULL,
  payload_mac TEXT NOT NULL,
  number TEXT NOT NULL,
  PRIMARY KEY (owner, request_key),
  FOREIGN KEY (owner, number) REFERENCES orders(owner, number) ON DELETE CASCADE
) STRICT;

PRAGMA user_version = 1;
