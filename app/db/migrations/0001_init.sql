-- Sarv Cafe OS — initial schema (derived from reference/spec/schema.sql v1, extended; see docs/decisions.md)
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE accounts(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  issuer text NOT NULL,
  subject text NOT NULL,
  email text,
  email_verified boolean NOT NULL DEFAULT false,
  display_name text NOT NULL,
  UNIQUE(issuer,subject)
);

CREATE TABLE organizations(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  name text NOT NULL
);

CREATE TABLE branches (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  name text NOT NULL,
  slug text NOT NULL UNIQUE CHECK(slug ~ '^[a-z0-9][a-z0-9-]{2,40}$'),
  zone text NOT NULL,
  hours jsonb NOT NULL,
  policy jsonb NOT NULL,
  theme jsonb NOT NULL DEFAULT '{}',
  address text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  input_rev bigint NOT NULL DEFAULT 1,
  ordering boolean NOT NULL DEFAULT false,
  next_order_no int NOT NULL DEFAULT 1
);

CREATE TABLE subscriptions (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  plan text NOT NULL,
  modules text[] NOT NULL DEFAULT '{workforce,sales}',
  state text NOT NULL CHECK(state IN ('trial','active','suspended','cancelled')),
  until_at timestamptz NOT NULL
);

CREATE TABLE members (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  account uuid NOT NULL REFERENCES accounts,
  role text NOT NULL CHECK(role IN ('manager','employee')),
  permissions text[] NOT NULL DEFAULT '{}',
  active boolean NOT NULL DEFAULT true,
  target_min int NOT NULL DEFAULT 0,
  max_min int NOT NULL DEFAULT 2640,
  rest_min int NOT NULL DEFAULT 660,
  UNIQUE(org,branch,account),
  CHECK(target_min BETWEEN 0 AND max_min AND rest_min>=0 AND max_min<=10080)
);

CREATE TABLE invites (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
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
  revoked_at timestamptz,
  role text NOT NULL CHECK(role IN ('manager','employee')),
  skills uuid[] NOT NULL DEFAULT '{}',
  invited_by uuid NOT NULL,
  FOREIGN KEY(org,branch,invited_by) REFERENCES members(org,branch,id),
  accepted_member uuid,
  FOREIGN KEY(org,branch,accepted_member) REFERENCES members(org,branch,id)
);

CREATE TABLE skills (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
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
  id uuid NOT NULL DEFAULT gen_random_uuid(),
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
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  weekday int NOT NULL CHECK(weekday BETWEEN 0 AND 6),
  valid daterange NOT NULL CHECK(NOT isempty(valid)),
  label text NOT NULL,
  starts time NOT NULL,
  ends time NOT NULL,
  next_day boolean NOT NULL,
  break_min int NOT NULL CHECK(break_min>=0),
  archived boolean NOT NULL DEFAULT false,
  CHECK(next_day OR ends>starts)
);

CREATE TABLE needs (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  qty int NOT NULL CHECK(qty>0 AND qty<=50),
  template uuid NOT NULL,
  FOREIGN KEY(org,branch,template) REFERENCES templates(org,branch,id),
  skill uuid NOT NULL,
  FOREIGN KEY(org,branch,skill) REFERENCES skills(org,branch,id),
  UNIQUE(org,branch,template,skill)
);

CREATE TABLE calendar_changes (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  day date NOT NULL,
  kind text NOT NULL CHECK(kind IN ('closed','reopen','replace','extra')),
  detail jsonb NOT NULL,
  note text
);

CREATE TABLE availability (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  valid daterange NOT NULL CHECK(NOT isempty(valid) AND NOT lower_inf(valid) AND NOT upper_inf(valid)),
  default_open boolean NOT NULL,
  confirmed boolean NOT NULL DEFAULT false,
  confirmed_at timestamptz,
  label text NOT NULL DEFAULT '',
  person uuid NOT NULL,
  FOREIGN KEY(org,branch,person) REFERENCES members(org,branch,id),
  EXCLUDE USING gist(org WITH =,branch WITH =,person WITH =,valid WITH &&) WHERE (confirmed)
);

CREATE TABLE rules (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  weekday int CHECK(weekday BETWEEN 0 AND 6),
  day date,
  start_min int NOT NULL,
  end_min int NOT NULL,
  kind text NOT NULL CHECK(kind IN ('allow','deny','prefer','avoid')),
  template_rev bigint,
  period uuid NOT NULL,
  FOREIGN KEY(org,branch,period) REFERENCES availability(org,branch,id),
  template uuid,
  FOREIGN KEY(org,branch,template) REFERENCES templates(org,branch,id),
  CHECK((weekday IS NULL) <> (day IS NULL)),
  CHECK(start_min>=0 AND start_min<end_min AND end_min<=1440)
);

CREATE TABLE leaves (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  span tstzrange NOT NULL CHECK(NOT isempty(span) AND NOT lower_inf(span) AND NOT upper_inf(span)),
  state text NOT NULL CHECK(state IN ('pending','approved','rejected','cancelled')),
  reason text,
  decided_at timestamptz,
  person uuid NOT NULL,
  FOREIGN KEY(org,branch,person) REFERENCES members(org,branch,id),
  reviewer uuid,
  FOREIGN KEY(org,branch,reviewer) REFERENCES members(org,branch,id)
);

CREATE TABLE weeks (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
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
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  state text NOT NULL CHECK(state IN ('draft','published','archived')),
  version int NOT NULL,
  input_rev bigint NOT NULL,
  base_rev bigint NOT NULL,
  score jsonb,
  status text NOT NULL DEFAULT 'manual' CHECK(status IN ('optimal','feasible','unknown','infeasible','manual')),
  snapshot jsonb NOT NULL,
  published_at timestamptz,
  week uuid NOT NULL,
  FOREIGN KEY(org,branch,week) REFERENCES weeks(org,branch,id),
  base uuid,
  FOREIGN KEY(org,branch,base) REFERENCES schedules(org,branch,id),
  created_by uuid,
  FOREIGN KEY(org,branch,created_by) REFERENCES members(org,branch,id),
  UNIQUE(org,branch,week,version)
);

CREATE TABLE shifts (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  origin text NOT NULL,
  local_day date NOT NULL,
  span tstzrange NOT NULL,
  break_min int NOT NULL,
  label text NOT NULL,
  extra boolean NOT NULL DEFAULT false,
  hard boolean NOT NULL DEFAULT false,
  schedule uuid NOT NULL,
  FOREIGN KEY(org,branch,schedule) REFERENCES schedules(org,branch,id),
  template uuid,
  FOREIGN KEY(org,branch,template) REFERENCES templates(org,branch,id),
  UNIQUE(org,branch,schedule,origin),
  CHECK(NOT isempty(span) AND lower(span)<upper(span) AND break_min>=0)
);

CREATE TABLE slots (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  ordinal int NOT NULL,
  locked boolean NOT NULL DEFAULT false,
  diagnosis jsonb,
  shift uuid NOT NULL,
  FOREIGN KEY(org,branch,shift) REFERENCES shifts(org,branch,id),
  skill uuid NOT NULL,
  FOREIGN KEY(org,branch,skill) REFERENCES skills(org,branch,id),
  person uuid,
  FOREIGN KEY(org,branch,person) REFERENCES members(org,branch,id),
  UNIQUE(org,branch,shift,skill,ordinal),
  CHECK(NOT locked OR person IS NOT NULL)
);

CREATE TABLE bookings (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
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
  UNIQUE(org,branch,slot),
  CHECK(blocking @> span),
  EXCLUDE USING gist(org WITH =,branch WITH =,person WITH =,blocking WITH &&)
);

CREATE TABLE offers (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  state text NOT NULL CHECK(state IN ('pending','accepted','declined','expired','superseded','withdrawn')),
  expires timestamptz NOT NULL,
  rank int NOT NULL DEFAULT 1,
  replied_at timestamptz,
  slot uuid NOT NULL,
  FOREIGN KEY(org,branch,slot) REFERENCES slots(org,branch,id),
  person uuid NOT NULL,
  FOREIGN KEY(org,branch,person) REFERENCES members(org,branch,id),
  created_by uuid,
  FOREIGN KEY(org,branch,created_by) REFERENCES members(org,branch,id),
  UNIQUE(org,branch,slot,person,created_at)
);

CREATE TABLE attendance (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  started timestamptz NOT NULL,
  ended timestamptz,
  state text NOT NULL CHECK(state IN ('open','closed','approved')),
  flags text[] NOT NULL DEFAULT '{}',
  approved_at timestamptz,
  person uuid NOT NULL,
  FOREIGN KEY(org,branch,person) REFERENCES members(org,branch,id),
  slot uuid,
  FOREIGN KEY(org,branch,slot) REFERENCES slots(org,branch,id),
  approved_by uuid,
  FOREIGN KEY(org,branch,approved_by) REFERENCES members(org,branch,id),
  CHECK(ended>started),
  EXCLUDE USING gist(org WITH =,branch WITH =,person WITH =,tstzrange(started,ended) WITH &&)
);

CREATE TABLE breaks (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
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
  CHECK(ended>started),
  EXCLUDE USING gist(org WITH =,branch WITH =,entry WITH =,tstzrange(started,ended) WITH &&)
);

CREATE TABLE corrections (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  before_data jsonb NOT NULL,
  proposed jsonb NOT NULL,
  state text NOT NULL CHECK(state IN ('pending','approved','rejected')),
  reason text NOT NULL,
  decision_note text,
  decided_at timestamptz,
  entry uuid NOT NULL,
  FOREIGN KEY(org,branch,entry) REFERENCES attendance(org,branch,id),
  requested_by uuid NOT NULL,
  FOREIGN KEY(org,branch,requested_by) REFERENCES members(org,branch,id),
  reviewer uuid,
  FOREIGN KEY(org,branch,reviewer) REFERENCES members(org,branch,id)
);

CREATE TABLE menus (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  name text NOT NULL,
  state text NOT NULL CHECK(state IN ('draft','published','archived')),
  version int NOT NULL DEFAULT 1,
  windows jsonb NOT NULL,
  theme jsonb NOT NULL,
  published_at timestamptz,
  source uuid,
  FOREIGN KEY(org,branch,source) REFERENCES menus(org,branch,id)
);

CREATE TABLE categories (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  name text NOT NULL,
  position int NOT NULL,
  layout text NOT NULL CHECK(layout IN ('list','grid')),
  menu uuid NOT NULL,
  FOREIGN KEY(org,branch,menu) REFERENCES menus(org,branch,id),
  parent uuid,
  FOREIGN KEY(org,branch,parent) REFERENCES categories(org,branch,id)
);

CREATE TABLE items (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  image_url text,
  tags text[] NOT NULL DEFAULT '{}',
  allergens text[] NOT NULL DEFAULT '{}',
  position int NOT NULL DEFAULT 0,
  state text NOT NULL CHECK(state IN ('available','soldout','hidden')),
  station text NOT NULL,
  category uuid NOT NULL,
  FOREIGN KEY(org,branch,category) REFERENCES categories(org,branch,id)
);

CREATE TABLE variants (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  name text NOT NULL,
  price bigint NOT NULL CHECK(price>=0),
  position int NOT NULL DEFAULT 0,
  item uuid NOT NULL,
  FOREIGN KEY(org,branch,item) REFERENCES items(org,branch,id)
);

CREATE TABLE option_groups (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  name text NOT NULL,
  min_qty int NOT NULL,
  max_qty int NOT NULL,
  position int NOT NULL DEFAULT 0,
  item uuid NOT NULL,
  FOREIGN KEY(org,branch,item) REFERENCES items(org,branch,id),
  CHECK(min_qty>=0 AND max_qty>=1 AND min_qty<=max_qty)
);

CREATE TABLE modifiers (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  name text NOT NULL,
  price bigint NOT NULL CHECK(price>=0),
  position int NOT NULL DEFAULT 0,
  available boolean NOT NULL DEFAULT true,
  grp uuid NOT NULL,
  FOREIGN KEY(org,branch,grp) REFERENCES option_groups(org,branch,id)
);

CREATE TABLE cafe_tables (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  label text NOT NULL,
  code_hash text UNIQUE NOT NULL,
  code_gen int NOT NULL DEFAULT 1,
  code_created_at timestamptz NOT NULL DEFAULT now(),
  active boolean NOT NULL DEFAULT true,
  UNIQUE(org,branch,label)
);

CREATE TABLE guest_sessions (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  nonce_hash text UNIQUE NOT NULL,
  code_gen int NOT NULL,
  expires timestamptz NOT NULL,
  desk uuid NOT NULL,
  FOREIGN KEY(org,branch,desk) REFERENCES cafe_tables(org,branch,id)
);

CREATE TABLE orders (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  number int NOT NULL,
  guest_hash text NOT NULL,
  state text NOT NULL CHECK(state IN ('awaiting_payment','new','accepted','preparing','ready','served','cancelled')),
  total bigint NOT NULL CHECK(total>0),
  currency text NOT NULL CHECK(currency='IRR'),
  business_day date NOT NULL,
  table_label text NOT NULL,
  menu_id uuid NOT NULL,
  menu_rev bigint NOT NULL,
  paid_at timestamptz,
  cancel_reason text,
  attention text,
  desk uuid NOT NULL,
  FOREIGN KEY(org,branch,desk) REFERENCES cafe_tables(org,branch,id),
  UNIQUE(org,branch,number)
);

CREATE TABLE order_lines (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  snapshot jsonb NOT NULL,
  qty int NOT NULL CHECK(qty>0 AND qty<=50),
  unit_price bigint NOT NULL CHECK(unit_price>=0),
  note text,
  purchase uuid NOT NULL,
  FOREIGN KEY(org,branch,purchase) REFERENCES orders(org,branch,id),
  variant uuid NOT NULL,
  FOREIGN KEY(org,branch,variant) REFERENCES variants(org,branch,id)
);

CREATE TABLE payments (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  provider text NOT NULL,
  merchant_ref uuid UNIQUE NOT NULL,
  provider_ref text,
  amount bigint NOT NULL CHECK(amount>0),
  currency text NOT NULL,
  state text NOT NULL CHECK(state IN ('pending','unknown','failed','paid')),
  redirect_url text,
  scenario text,
  verified_at timestamptz,
  failure text,
  purchase uuid NOT NULL,
  FOREIGN KEY(org,branch,purchase) REFERENCES orders(org,branch,id),
  UNIQUE(provider,provider_ref)
);

CREATE TABLE refunds (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  state text NOT NULL CHECK(state IN ('requested','processing','confirmed','failed')),
  amount bigint NOT NULL CHECK(amount>0),
  reason text NOT NULL,
  external_ref text,
  confirmed_at timestamptz,
  payment uuid NOT NULL,
  FOREIGN KEY(org,branch,payment) REFERENCES payments(org,branch,id),
  requested_by uuid NOT NULL,
  FOREIGN KEY(org,branch,requested_by) REFERENCES members(org,branch,id),
  confirmed_by uuid,
  FOREIGN KEY(org,branch,confirmed_by) REFERENCES members(org,branch,id),
  UNIQUE(org,branch,payment)
);

CREATE TABLE print_jobs (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  kind text NOT NULL CHECK(kind IN ('receipt','station')),
  station text,
  state text NOT NULL CHECK(state IN ('queued','opened','confirmed','failed')),
  copy_no int NOT NULL,
  payload jsonb NOT NULL,
  failure text,
  purchase uuid NOT NULL,
  FOREIGN KEY(org,branch,purchase) REFERENCES orders(org,branch,id),
  operator_id uuid NOT NULL,
  FOREIGN KEY(org,branch,operator_id) REFERENCES members(org,branch,id),
  UNIQUE(org,branch,purchase,kind,station,copy_no)
);

CREATE TABLE jobs (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  kind text NOT NULL CHECK(kind IN ('generate','notify','expireOffer','reconcilePayment','refund')),
  payload jsonb NOT NULL,
  state text NOT NULL CHECK(state IN ('queued','running','done','failed')),
  run_at timestamptz NOT NULL DEFAULT now(),
  lease_until timestamptz,
  attempts int NOT NULL DEFAULT 0,
  dedupe text NOT NULL,
  result jsonb,
  error text,
  UNIQUE(org,branch,dedupe)
);

CREATE TABLE notifications (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  kind text NOT NULL,
  body jsonb NOT NULL,
  link text,
  seen_at timestamptz,
  person uuid NOT NULL,
  FOREIGN KEY(org,branch,person) REFERENCES members(org,branch,id)
);

CREATE TABLE audit_log (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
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

CREATE TABLE push_subscriptions (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  endpoint_hash text NOT NULL,
  subscription jsonb NOT NULL,
  topics text[] NOT NULL DEFAULT '{}',
  device_id text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  member uuid NOT NULL,
  FOREIGN KEY(org,branch,member) REFERENCES members(org,branch,id),
  UNIQUE(org,branch,endpoint_hash)
);

CREATE TABLE menu_images (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  path text NOT NULL,
  mime text NOT NULL,
  bytes int NOT NULL CHECK(bytes>0 AND bytes<=3145728),
  created_by uuid NOT NULL,
  FOREIGN KEY(org,branch,created_by) REFERENCES members(org,branch,id)
);

CREATE TABLE step_up_proofs (
  org uuid NOT NULL REFERENCES organizations,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  rev bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(org,id),
  branch uuid NOT NULL,
  FOREIGN KEY(org,branch) REFERENCES branches(org,id),
  UNIQUE(org,branch,id),
  action text NOT NULL,
  request_id uuid NOT NULL,
  method text NOT NULL,
  expires timestamptz NOT NULL,
  used_at timestamptz,
  member uuid NOT NULL,
  FOREIGN KEY(org,branch,member) REFERENCES members(org,branch,id),
  UNIQUE(org,branch,member,action,request_id)
);

-- Global (pre-branch) security tables
CREATE TABLE sessions (
  id_hash text PRIMARY KEY,
  account uuid NOT NULL REFERENCES accounts,
  csrf text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires timestamptz NOT NULL,
  revoked_at timestamptz,
  auth_method text NOT NULL,
  auth_time timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_account ON sessions(account);

CREATE TABLE idempotency (
  principal text NOT NULL,
  route text NOT NULL,
  key_value uuid NOT NULL,
  digest text NOT NULL,
  status int NOT NULL,
  response jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires timestamptz NOT NULL,
  PRIMARY KEY(principal,route,key_value)
);

CREATE TABLE webauthn_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account uuid NOT NULL REFERENCES accounts,
  credential_id text UNIQUE NOT NULL,
  public_key bytea NOT NULL,
  counter bigint NOT NULL DEFAULT 0,
  transports text[] NOT NULL DEFAULT '{}',
  nickname text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

CREATE TABLE auth_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account uuid REFERENCES accounts,
  purpose text NOT NULL,
  challenge text NOT NULL,
  context jsonb NOT NULL DEFAULT '{}',
  expires timestamptz NOT NULL,
  used_at timestamptz
);

CREATE TABLE rate_limits (
  bucket text PRIMARY KEY,
  window_start timestamptz NOT NULL,
  hits int NOT NULL
);

CREATE UNIQUE INDEX current_schedule ON schedules(org,branch,week) WHERE state='published';
CREATE UNIQUE INDEX live_payment ON payments(org,branch,purchase) WHERE state IN ('pending','unknown','paid');
CREATE UNIQUE INDEX one_pending_offer ON offers(org,branch,slot,person) WHERE state='pending';
CREATE UNIQUE INDEX open_attendance ON attendance(org,branch,person) WHERE ended IS NULL;
CREATE UNIQUE INDEX open_break ON breaks(org,branch,entry) WHERE ended IS NULL;
CREATE UNIQUE INDEX one_published_menu_name ON menus(org,branch,name) WHERE state='published';
CREATE INDEX ready_jobs ON jobs(state,run_at);
CREATE INDEX order_queue ON orders(org,branch,state,created_at);
CREATE INDEX leave_lookup ON leaves USING gist(org,branch,person,span);
CREATE INDEX shift_lookup ON shifts(org,branch,schedule);
CREATE INDEX offer_lookup ON offers(org,branch,person,state);
CREATE INDEX notice_lookup ON notifications(org,branch,person,created_at DESC);
CREATE INDEX audit_lookup ON audit_log(org,branch,entity,created_at);
CREATE INDEX attendance_lookup ON attendance(org,branch,person,started);

-- Sandbox payment provider ledger (acts as the external gateway in APP_MODE=sandbox only)
CREATE TABLE sandbox_gateway_txns (
  ref text PRIMARY KEY,
  merchant text NOT NULL,
  amount bigint NOT NULL,
  currency text NOT NULL,
  status text NOT NULL CHECK(status IN ('created','pending','paid','failed')),
  reported_amount bigint,
  scenario text,
  confirm_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE sandbox_refunds (
  ref text PRIMARY KEY,
  payment_ref text NOT NULL,
  amount bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
