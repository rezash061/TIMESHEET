# ER diagram

Generated from `db/migrations` by `scripts/gen/er.py` (47 tables). Every tenant table carries `org` and most carry `branch`; composite foreign keys `(org, branch, id)` make cross-tenant references impossible at the database level.

```mermaid
erDiagram
  organizations ||--o{ branches : has
  organizations ||--o{ subscriptions : has
  accounts ||--o{ members : has
  branches ||--o{ members : has
  organizations ||--o{ members : has
  branches ||--o{ invites : has
  members ||--o{ invites : has
  organizations ||--o{ invites : has
  branches ||--o{ skills : has
  organizations ||--o{ skills : has
  branches ||--o{ qualifications : has
  members ||--o{ qualifications : has
  organizations ||--o{ qualifications : has
  skills ||--o{ qualifications : has
  branches ||--o{ templates : has
  organizations ||--o{ templates : has
  branches ||--o{ needs : has
  organizations ||--o{ needs : has
  skills ||--o{ needs : has
  templates ||--o{ needs : has
  branches ||--o{ calendar_changes : has
  organizations ||--o{ calendar_changes : has
  branches ||--o{ availability : has
  members ||--o{ availability : has
  organizations ||--o{ availability : has
  availability ||--o{ rules : has
  branches ||--o{ rules : has
  organizations ||--o{ rules : has
  templates ||--o{ rules : has
  branches ||--o{ leaves : has
  members ||--o{ leaves : has
  organizations ||--o{ leaves : has
  branches ||--o{ weeks : has
  organizations ||--o{ weeks : has
  branches ||--o{ schedules : has
  members ||--o{ schedules : has
  organizations ||--o{ schedules : has
  weeks ||--o{ schedules : has
  branches ||--o{ shifts : has
  organizations ||--o{ shifts : has
  schedules ||--o{ shifts : has
  templates ||--o{ shifts : has
  branches ||--o{ slots : has
  members ||--o{ slots : has
  organizations ||--o{ slots : has
  shifts ||--o{ slots : has
  skills ||--o{ slots : has
  branches ||--o{ bookings : has
  members ||--o{ bookings : has
  organizations ||--o{ bookings : has
  slots ||--o{ bookings : has
  branches ||--o{ offers : has
  members ||--o{ offers : has
  organizations ||--o{ offers : has
  slots ||--o{ offers : has
  branches ||--o{ attendance : has
  members ||--o{ attendance : has
  organizations ||--o{ attendance : has
  slots ||--o{ attendance : has
  attendance ||--o{ breaks : has
  branches ||--o{ breaks : has
  organizations ||--o{ breaks : has
  attendance ||--o{ corrections : has
  branches ||--o{ corrections : has
  members ||--o{ corrections : has
  organizations ||--o{ corrections : has
  branches ||--o{ menus : has
  organizations ||--o{ menus : has
  branches ||--o{ categories : has
  menus ||--o{ categories : has
  organizations ||--o{ categories : has
  branches ||--o{ items : has
  categories ||--o{ items : has
  organizations ||--o{ items : has
  branches ||--o{ variants : has
  items ||--o{ variants : has
  organizations ||--o{ variants : has
  branches ||--o{ option_groups : has
  items ||--o{ option_groups : has
  organizations ||--o{ option_groups : has
  branches ||--o{ modifiers : has
  option_groups ||--o{ modifiers : has
  organizations ||--o{ modifiers : has
  branches ||--o{ cafe_tables : has
  organizations ||--o{ cafe_tables : has
  branches ||--o{ guest_sessions : has
  cafe_tables ||--o{ guest_sessions : has
  organizations ||--o{ guest_sessions : has
  branches ||--o{ orders : has
  cafe_tables ||--o{ orders : has
  organizations ||--o{ orders : has
  branches ||--o{ order_lines : has
  orders ||--o{ order_lines : has
  organizations ||--o{ order_lines : has
  variants ||--o{ order_lines : has
  branches ||--o{ payments : has
  orders ||--o{ payments : has
  organizations ||--o{ payments : has
  branches ||--o{ refunds : has
  members ||--o{ refunds : has
  organizations ||--o{ refunds : has
  payments ||--o{ refunds : has
  branches ||--o{ print_jobs : has
  members ||--o{ print_jobs : has
  orders ||--o{ print_jobs : has
  organizations ||--o{ print_jobs : has
  branches ||--o{ jobs : has
  organizations ||--o{ jobs : has
  branches ||--o{ notifications : has
  members ||--o{ notifications : has
  organizations ||--o{ notifications : has
  branches ||--o{ audit_log : has
  organizations ||--o{ audit_log : has
  branches ||--o{ push_subscriptions : has
  members ||--o{ push_subscriptions : has
  organizations ||--o{ push_subscriptions : has
  branches ||--o{ menu_images : has
  members ||--o{ menu_images : has
  organizations ||--o{ menu_images : has
  branches ||--o{ step_up_proofs : has
  members ||--o{ step_up_proofs : has
  organizations ||--o{ step_up_proofs : has
  accounts ||--o{ sessions : has
  accounts ||--o{ webauthn_credentials : has
  accounts ||--o{ auth_challenges : has
  branches {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    text name
    text slug
    text zone
    jsonb hours
    jsonb policy
    jsonb theme
    text address
    text phone
    bigint input_rev
    boolean ordering
  }
  subscriptions {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    text plan
    text_arr modules
    text state
    timestamptz until_at
  }
  members {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    uuid account
    text role
    text_arr permissions
    boolean active
    int target_min
    int max_min
    int rest_min
  }
  invites {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    text email
    text token_hash
    timestamptz expires
    timestamptz used_at
    timestamptz revoked_at
    text role
    uuid_arr skills
    uuid invited_by
    uuid accepted_member
  }
  skills {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    text name
  }
  qualifications {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    uuid person
    uuid skill
  }
  templates {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    int weekday
    daterange valid
    text label
    time starts
    time ends
    boolean next_day
    int break_min
    boolean archived
  }
  needs {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    int qty
    uuid template
    uuid skill
  }
  calendar_changes {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    date day
    text kind
    jsonb detail
    text note
  }
  availability {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    daterange valid
    boolean default_open
    boolean confirmed
    timestamptz confirmed_at
    text label
    uuid person
  }
  rules {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    int weekday
    date day
    int start_min
    int end_min
    text kind
    bigint template_rev
    uuid period
    uuid template
  }
  leaves {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    tstzrange span
    text state
    text reason
    timestamptz decided_at
    uuid person
    uuid reviewer
  }
  weeks {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    date first_day
  }
  schedules {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    text state
    int version
    bigint input_rev
    bigint base_rev
    jsonb score
    text status
    jsonb snapshot
    timestamptz published_at
    uuid week
  }
  shifts {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    text origin
    date local_day
    tstzrange span
    int break_min
    text label
    boolean extra
    boolean hard
    uuid schedule
    uuid template
  }
  slots {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    int ordinal
    boolean locked
    jsonb diagnosis
    uuid shift
    uuid skill
    uuid person
  }
  bookings {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    tstzrange span
    tstzrange blocking
    uuid slot
    uuid person
  }
  offers {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    text state
    timestamptz expires
    int rank
    timestamptz replied_at
    uuid slot
    uuid person
    uuid created_by
  }
  attendance {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    timestamptz started
    timestamptz ended
    text state
    text_arr flags
    timestamptz approved_at
    uuid person
    uuid slot
    uuid approved_by
  }
  breaks {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    timestamptz started
    timestamptz ended
    uuid entry
  }
  corrections {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    jsonb before_data
    jsonb proposed
    text state
    text reason
    text decision_note
    timestamptz decided_at
    uuid entry
    uuid requested_by
    uuid reviewer
  }
  menus {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    text name
    text state
    int version
    jsonb windows
    jsonb theme
    timestamptz published_at
    uuid source
  }
  categories {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    text name
    int position
    text layout
    uuid menu
    uuid parent
  }
  items {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    text name
    text description
    text image_url
    text_arr tags
    text_arr allergens
    int position
    text state
    text station
    uuid category
  }
  variants {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    text name
    bigint price
    int position
    uuid item
  }
  option_groups {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    text name
    int min_qty
    int max_qty
    int position
    uuid item
  }
  modifiers {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    text name
    bigint price
    int position
    boolean available
    uuid grp
  }
  cafe_tables {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    text label
    text code_hash
    int code_gen
    timestamptz code_created_at
    boolean active
  }
  guest_sessions {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    text nonce_hash
    int code_gen
    timestamptz expires
    uuid desk
  }
  orders {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    int number
    text guest_hash
    text state
    bigint total
    text currency
    date business_day
    text table_label
    uuid menu_id
    bigint menu_rev
  }
  order_lines {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    jsonb snapshot
    int qty
    bigint unit_price
    text note
    uuid purchase
    uuid variant
  }
  payments {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    text provider
    uuid merchant_ref
    text provider_ref
    bigint amount
    text currency
    text state
    text redirect_url
    text scenario
    timestamptz verified_at
  }
  refunds {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    text state
    bigint amount
    text reason
    text external_ref
    timestamptz confirmed_at
    uuid payment
    uuid requested_by
    uuid confirmed_by
  }
  print_jobs {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    text kind
    text station
    text state
    int copy_no
    jsonb payload
    text failure
    uuid purchase
    uuid operator_id
  }
  jobs {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    text kind
    jsonb payload
    text state
    timestamptz run_at
    timestamptz lease_until
    int attempts
    text dedupe
    jsonb result
    text error
  }
  notifications {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    text kind
    jsonb body
    text link
    timestamptz seen_at
    uuid person
  }
  audit_log {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    text actor
    text action
    uuid entity
    jsonb detail
  }
  push_subscriptions {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    text endpoint_hash
    jsonb subscription
    text_arr topics
    text device_id
    timestamptz updated_at
    timestamptz revoked_at
    uuid member
  }
  menu_images {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    text path
    text mime
    int bytes
    uuid created_by
  }
  step_up_proofs {
    uuid org
    uuid id
    timestamptz created_at
    bigint rev
    uuid branch
    text action
    uuid request_id
    text method
    timestamptz expires
    timestamptz used_at
    uuid member
  }
  sessions {
    text id_hash
    uuid account
    text csrf
    timestamptz created_at
    timestamptz expires
    timestamptz revoked_at
    text auth_method
    timestamptz auth_time
  }
  idempotency {
    text principal
    text route
    uuid key_value
    text digest
    int status
    jsonb response
    timestamptz created_at
    timestamptz expires
  }
  webauthn_credentials {
    uuid id
    uuid account
    text credential_id
    bytea public_key
    bigint counter
    text_arr transports
    text nickname
    timestamptz created_at
    timestamptz last_used_at
    timestamptz revoked_at
  }
  auth_challenges {
    uuid id
    uuid account
    text purpose
    text challenge
    jsonb context
    timestamptz expires
    timestamptz used_at
  }
  rate_limits {
    text bucket
    timestamptz window_start
    int hits
  }
  sandbox_gateway_txns {
    text ref
    text merchant
    bigint amount
    text currency
    text status
    bigint reported_amount
    text scenario
    timestamptz confirm_at
    timestamptz created_at
  }
  sandbox_refunds {
    text ref
    text payment_ref
    bigint amount
    timestamptz created_at
  }
```
