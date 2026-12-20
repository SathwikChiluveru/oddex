# MARCO and Oddex prototypes

Both sites are Next.js applications with simulated data. No token, wallet connection, exchange, market program, or settlement service has been deployed.

Install Node.js 20.9 or newer. In each application directory, run `npm install` followed by `npm run dev`. Run MARCO on port 3000 and Oddex on port 3001. The MARCO site links to Oddex at `http://localhost:3001` by default and supports `NEXT_PUBLIC_ODDEX_URL` for other deployments.

Run the economic checks from the repository root with `node --test packages/economics/index.test.mjs`. See `docs/economics.md` and `docs/launch-boundaries.md` for limitations and remaining design decisions.
