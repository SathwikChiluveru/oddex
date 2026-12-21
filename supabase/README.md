# Private group metadata

The migration creates authenticated group membership and market descriptions with row-level security. Creating a group automatically adds its owner. Only members can read its metadata, and only members can create metadata under their own authenticated identity. Market addresses are informational and must be verified against on-chain program data before use.

This is a database foundation, not an integrated backend. Wallet sign-in, member invitations, market immutability, transaction indexing, migration execution, and database integration tests remain to be implemented. No service credentials or database have been configured. Avoid storing sensitive personal details because on-chain activity remains public.

Owners can create invitations for an existing authenticated user ID, valid for up to 30 days. Only the recipient can accept an unexpired invitation, and acceptance is atomic. Account discovery, sending notifications, revocation, and wallet authentication are not implemented. These migrations still require execution and integration testing in a configured Supabase environment.

The Oddex client in `apps/oddex/lib/groups.mjs` provides authenticated REST calls for groups, invitations and market metadata. It requires a Supabase access token and uses the anonymous project key, relying on row-level security. The prototype UI does not call it yet, and Phantom connection alone does not create a Supabase session. Do not pass a service-role key. Run its isolated tests with `node --test apps/oddex/lib/groups.test.mjs`.

Oddex can optionally use Supabase Auth's native Solana Web3 sign-in. Configure `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`, enable Solana Web3 authentication in the project, and configure allowed application URLs in Supabase Auth. Apply the migrations before using groups. The group UI appears only when these public settings are supplied. Never expose a service-role key. Supabase Auth handles signature verification; replay and expiry behavior and the complete flow have not been integration-tested against a configured project. Wallet connection and sign-in are separate actions. Demo markets remain simulated.

For an isolated PostgreSQL-only check, create a fresh disposable database, then run `tests/auth_mock.sql`, all migration files in filename order, and `tests/rls_mock.sql` in that order using `psql -v ON_ERROR_STOP=1`. The mock creates a minimal `auth.users` table and `auth.uid()` function and must never be applied to a real Supabase project. This tests selected database policies, not Supabase Auth or the full production environment. Ensure the client encoding is UTF-8.


The metadata column restriction migration limits authenticated inserts to group, creator, question, and rules. Linking an on-chain address requires a trusted verification flow, which does not yet exist. Apply and integration-test all migrations in a dedicated Supabase project before relying on the policies.
