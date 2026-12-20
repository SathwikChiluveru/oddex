# Private group metadata

The migration creates authenticated group membership and market descriptions with row-level security. Creating a group automatically adds its owner. Only members can read its metadata, and only members can create metadata under their own authenticated identity. Market addresses are informational and must be verified against on-chain program data before use.

This is a database foundation, not an integrated backend. Wallet sign-in, member invitations, market immutability, transaction indexing, migration execution, and database integration tests remain to be implemented. No service credentials or database have been configured. Avoid storing sensitive personal details because on-chain activity remains public.

Owners can create invitations for an existing authenticated user ID, valid for up to 30 days. Only the recipient can accept an unexpired invitation, and acceptance is atomic. Account discovery, sending notifications, revocation, and wallet authentication are not implemented. These migrations still require execution and integration testing in a configured Supabase environment.
