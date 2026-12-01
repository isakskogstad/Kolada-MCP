# Security Policy

## Supported versions

Security fixes are released for the latest major version (3.x).

## Reporting a vulnerability

Please do not open a public issue for security problems. Report them privately through
[GitHub Security Advisories](https://github.com/isakskogstad/Kolada-MCP/security/advisories/new).
You can expect a first response within a week.

## Security model

- The server only **reads public data** from the Kolada API. It needs no API key, stores
  nothing on disk and has no write operations.
- Every id supplied by a client is validated against a strict pattern before it is used in a
  request URL.
- In stdio mode the server is only reachable by the client that started it.
- In HTTP mode the server binds to `127.0.0.1` by default. If you expose it to a network, set
  `MCP_AUTH_TOKEN` so that requests must carry `Authorization: Bearer <token>`, and terminate
  TLS in front of it.

## Automated checks

- CI runs type checking, linting, tests and `npm audit` on every push and pull request.
- Dependabot opens pull requests for dependency and GitHub Actions updates.
