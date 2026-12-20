# MARCO and Oddex prototypes

The repository currently contains two simulated interfaces and an economic calculation prototype. No token, wallet connection, exchange, market program, or settlement service has been deployed.

Open `apps/marco/index.html` to view the MARCO site. To run Oddex, install Node.js, then run `npm install` and `npm run dev` in `apps/oddex`. Both sites use illustrative data and neither handles funds. The link between them depends on how they are hosted and may need configuration.

Run the economic checks with `node --test packages/economics/index.test.mjs`. See `docs/economics.md` and `docs/launch-boundaries.md` for limitations and remaining design decisions.
