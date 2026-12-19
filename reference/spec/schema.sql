BEGIN;

CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE accounts(id uuid PRIMARY KEY, subject text UNIQUE NOT NULL, display_name text NOT NULL);
CREATE TABLE organizations(id uuid PRIMARY KEY, name text NOT NULL);

CREATE TABLE branches (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  name text NOT NULL,
  slug text NOT NULL,
  zone text NOT NULL,
  hours jsonb NOT NULL,
  policy jsonb NOT NULL,
  input_rev bigint DEFAULT 1 NOT NULL,
  ordering boolean DEFAULT false NOT NULL,
  UNIQUE(slug)
);

CREATE TABLE subscriptions (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  plan text NOT NULL,
  state text NOT NULL,
  until_at timestamptz NOT NULL
);

CREATE TABLE members (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  account uuid REFERENCES accounts NOT NULL,
  role text NOT NULL,
  permissions text[] NOT NULL,
  active boolean DEFAULT true NOT NULL,
  target_min int NOT NULL,
  max_min int NOT NULL,
  rest_min int NOT NULL,
  UNIQUE(org,branch,account), CHECK(role IN ('manager','employee') AND target_min BETWEEN 0 AND max_min AND rest_min>=0)
);

CREATE TABLE invites (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  email text NOT NULL,
  token_hash text UNIQUE NOT NULL,
  expires timestamptz NOT NULL,
  used_at timestamptz,
  role text NOT NULL
);

CREATE TABLE skills (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  name text NOT NULL,
  UNIQUE(org,branch,name)
);

CREATE TABLE qualifications (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  person uuid NOT NULL,
  FOREIGN KEY(org,branch,person) REFERENCES members(org,branch,id),
  skill uuid NOT NULL,
  FOREIGN KEY(org,branch,skill) REFERENCES skills(org,branch,id),
  UNIQUE(org,branch,person,skill)
);

CREATE TABLE templates (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  weekday int CHECK(weekday BETWEEN 0 AND 6) NOT NULL,
  valid daterange NOT NULL,
  label text NOT NULL,
  starts time NOT NULL,
  ends time NOT NULL,
  next_day boolean NOT NULL,
  break_min int NOT NULL
);

CREATE TABLE needs (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  qty int CHECK(qty>0) NOT NULL,
  template uuid NOT NULL,
  FOREIGN KEY(org,branch,template) REFERENCES templates(org,branch,id),
  skill uuid NOT NULL,
  FOREIGN KEY(org,branch,skill) REFERENCES skills(org,branch,id),
  UNIQUE(org,branch,template,skill)
);

CREATE TABLE calendar_changes (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  day date NOT NULL,
  kind text NOT NULL,
  detail jsonb NOT NULL
);

CREATE TABLE availability (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  valid daterange NOT NULL,
  default_open boolean NOT NULL,
  confirmed boolean NOT NULL,
  person uuid NOT NULL,
  FOREIGN KEY(org,branch,person) REFERENCES members(org,branch,id),
  EXCLUDE USING gist(org WITH =,branch WITH =,person WITH =,valid WITH &&) WHERE (confirmed)
);

CREATE TABLE rules (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  weekday int,
  day date,
  start_min int NOT NULL,
  end_min int NOT NULL,
  kind text NOT NULL,
  template_rev bigint,
  period uuid NOT NULL,
  FOREIGN KEY(org,branch,period) REFERENCES availability(org,branch,id),
  template uuid,
  FOREIGN KEY(org,branch,template) REFERENCES templates(org,branch,id),
  CHECK((weekday IS NULL) <> (day IS NULL)), CHECK(start_min>=0 AND start_min<end_min AND end_min<=1440)
);

CREATE TABLE leaves (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  span tstzrange NOT NULL,
  state text NOT NULL,
  reason text,
  person uuid NOT NULL,
  FOREIGN KEY(org,branch,person) REFERENCES members(org,branch,id),
  reviewer uuid,
  FOREIGN KEY(org,branch,reviewer) REFERENCES members(org,branch,id)
);

CREATE TABLE weeks (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  first_day date NOT NULL,
  UNIQUE(org,branch,first_day)
);

CREATE TABLE schedules (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  state text NOT NULL,
  input_rev bigint NOT NULL,
  base_rev bigint NOT NULL,
  score jsonb,
  snapshot jsonb NOT NULL,
  week uuid NOT NULL,
  FOREIGN KEY(org,branch,week) REFERENCES weeks(org,branch,id)
);

CREATE TABLE shifts (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  origin uuid NOT NULL,
  span tstzrange NOT NULL,
  break_min int NOT NULL,
  label text NOT NULL,
  schedule uuid NOT NULL,
  FOREIGN KEY(org,branch,schedule) REFERENCES schedules(org,branch,id),
  template uuid,
  FOREIGN KEY(org,branch,template) REFERENCES templates(org,branch,id),
  UNIQUE(org,branch,schedule,origin), CHECK(NOT isempty(span) AND lower(span)<upper(span) AND break_min>=0)
);

CREATE TABLE slots (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  ordinal int NOT NULL,
  locked boolean DEFAULT false NOT NULL,
  diagnosis jsonb,
  shift uuid NOT NULL,
  FOREIGN KEY(org,branch,shift) REFERENCES shifts(org,branch,id),
  skill uuid NOT NULL,
  FOREIGN KEY(org,branch,skill) REFERENCES skills(org,branch,id),
  person uuid,
  FOREIGN KEY(org,branch,person) REFERENCES members(org,branch,id),
  UNIQUE(org,branch,shift,skill,ordinal), CHECK(NOT locked OR person IS NOT NULL)
);

CREATE TABLE bookings (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  span tstzrange NOT NULL,
  blocking tstzrange NOT NULL,
  slot uuid NOT NULL,
  FOREIGN KEY(org,branch,slot) REFERENCES slots(org,branch,id),
  person uuid NOT NULL,
  FOREIGN KEY(org,branch,person) REFERENCES members(org,branch,id),
  UNIQUE(org,branch,slot), CHECK(blocking @> span), EXCLUDE USING gist(org WITH =,branch WITH =,person WITH =,blocking WITH &&)
);

CREATE TABLE offers (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  state text NOT NULL,
  expires timestamptz NOT NULL,
  slot uuid NOT NULL,
  FOREIGN KEY(org,branch,slot) REFERENCES slots(org,branch,id),
  person uuid NOT NULL,
  FOREIGN KEY(org,branch,person) REFERENCES members(org,branch,id)
);

CREATE TABLE attendance (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  started timestamptz NOT NULL,
  ended timestamptz,
  state text NOT NULL,
  person uuid NOT NULL,
  FOREIGN KEY(org,branch,person) REFERENCES members(org,branch,id),
  slot uuid,
  FOREIGN KEY(org,branch,slot) REFERENCES slots(org,branch,id),
  CHECK(ended>started), EXCLUDE USING gist(org WITH =,branch WITH =,person WITH =,tstzrange(started,ended) WITH &&)
);

CREATE TABLE breaks (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  started timestamptz NOT NULL,
  ended timestamptz,
  entry uuid NOT NULL,
  FOREIGN KEY(org,branch,entry) REFERENCES attendance(org,branch,id),
  CHECK(ended>started), EXCLUDE USING gist(org WITH =,branch WITH =,entry WITH =,tstzrange(started,ended) WITH &&)
);

CREATE TABLE corrections (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  before_data jsonb NOT NULL,
  proposed jsonb NOT NULL,
  state text NOT NULL,
  reason text NOT NULL,
  entry uuid NOT NULL,
  FOREIGN KEY(org,branch,entry) REFERENCES attendance(org,branch,id),
  reviewer uuid,
  FOREIGN KEY(org,branch,reviewer) REFERENCES members(org,branch,id)
);

CREATE TABLE menus (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  name text NOT NULL,
  state text NOT NULL,
  windows jsonb NOT NULL,
  theme jsonb NOT NULL
);

CREATE TABLE categories (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  name text NOT NULL,
  position int NOT NULL,
  layout text NOT NULL,
  menu uuid NOT NULL,
  FOREIGN KEY(org,branch,menu) REFERENCES menus(org,branch,id)
);

CREATE TABLE items (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  name text NOT NULL,
  description text NOT NULL,
  image_url text,
  tags text[] NOT NULL,
  state text NOT NULL,
  station text NOT NULL,
  category uuid NOT NULL,
  FOREIGN KEY(org,branch,category) REFERENCES categories(org,branch,id)
);

CREATE TABLE variants (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  name text NOT NULL,
  price bigint CHECK(price>=0) NOT NULL,
  item uuid NOT NULL,
  FOREIGN KEY(org,branch,item) REFERENCES items(org,branch,id)
);

CREATE TABLE option_groups (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  name text NOT NULL,
  min_qty int NOT NULL,
  max_qty int NOT NULL,
  item uuid NOT NULL,
  FOREIGN KEY(org,branch,item) REFERENCES items(org,branch,id),
  CHECK(min_qty BETWEEN 0 AND max_qty)
);

CREATE TABLE modifiers (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  name text NOT NULL,
  price bigint CHECK(price>=0) NOT NULL,
  grp uuid NOT NULL,
  FOREIGN KEY(org,branch,grp) REFERENCES option_groups(org,branch,id)
);

CREATE TABLE cafe_tables (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  label text NOT NULL,
  code_hash text UNIQUE NOT NULL,
  active boolean NOT NULL
);

CREATE TABLE orders (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  guest_hash text NOT NULL,
  state text NOT NULL,
  total bigint CHECK(total>=0) NOT NULL,
  currency text NOT NULL,
  business_day date NOT NULL,
  table_label text NOT NULL,
  desk uuid NOT NULL,
  FOREIGN KEY(org,branch,desk) REFERENCES cafe_tables(org,branch,id)
);

CREATE TABLE order_lines (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  snapshot jsonb NOT NULL,
  qty int CHECK(qty>0) NOT NULL,
  unit_price bigint CHECK(unit_price>=0) NOT NULL,
  note text,
  purchase uuid NOT NULL,
  FOREIGN KEY(org,branch,purchase) REFERENCES orders(org,branch,id),
  variant uuid NOT NULL,
  FOREIGN KEY(org,branch,variant) REFERENCES variants(org,branch,id)
);

CREATE TABLE payments (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  provider text NOT NULL,
  merchant_ref uuid UNIQUE NOT NULL,
  provider_ref text,
  amount bigint CHECK(amount>0) NOT NULL,
  currency text NOT NULL,
  state text NOT NULL,
  purchase uuid NOT NULL,
  FOREIGN KEY(org,branch,purchase) REFERENCES orders(org,branch,id),
  UNIQUE(provider,provider_ref)
);

CREATE TABLE refunds (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  state text NOT NULL,
  reason text NOT NULL,
  external_ref text,
  payment uuid NOT NULL,
  FOREIGN KEY(org,branch,payment) REFERENCES payments(org,branch,id),
  UNIQUE(org,branch,payment)
);

CREATE TABLE print_jobs (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  kind text NOT NULL,
  state text NOT NULL,
  copy_no int NOT NULL,
  payload jsonb NOT NULL,
  purchase uuid NOT NULL,
  FOREIGN KEY(org,branch,purchase) REFERENCES orders(org,branch,id),
  operator_id uuid NOT NULL,
  FOREIGN KEY(org,branch,operator_id) REFERENCES members(org,branch,id),
  UNIQUE(org,branch,purchase,kind,copy_no)
);

CREATE TABLE jobs (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  kind text NOT NULL,
  payload jsonb NOT NULL,
  state text NOT NULL,
  run_at timestamptz NOT NULL,
  lease_until timestamptz,
  attempts int DEFAULT 0 NOT NULL,
  dedupe text NOT NULL,
  result jsonb,
  UNIQUE(org,branch,dedupe)
);

CREATE TABLE notifications (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  body jsonb NOT NULL,
  seen_at timestamptz,
  person uuid NOT NULL,
  FOREIGN KEY(org,branch,person) REFERENCES members(org,branch,id)
);

CREATE TABLE audit_log (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  actor text NOT NULL,
  action text NOT NULL,
  entity uuid NOT NULL,
  detail jsonb NOT NULL
);

CREATE TABLE requests (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  principal text NOT NULL,
  route text NOT NULL,
  key_value text NOT NULL,
  digest text NOT NULL,
  response jsonb NOT NULL,
  expires timestamptz NOT NULL,
  UNIQUE(org,branch,principal,route,key_value)
);

CREATE UNIQUE INDEX current_schedule ON schedules(org,branch,week) WHERE state='published';
CREATE UNIQUE INDEX live_payment ON payments(org,branch,purchase) WHERE state IN ('pending','unknown','paid');
CREATE INDEX ready_jobs ON jobs(state,run_at);
CREATE INDEX order_queue ON orders(org,branch,state,created_at);
CREATE INDEX leave_lookup ON leaves USING gist(org,branch,person,span);
CREATE INDEX shift_lookup ON shifts(org,branch,schedule);
CREATE INDEX offer_lookup ON offers(org,branch,person,state);
COMMIT;