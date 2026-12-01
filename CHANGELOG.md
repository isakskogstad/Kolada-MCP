# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [3.0.0] - 2026-12-01

A ground-up overhaul. Tool names are unchanged, but the server has been rewritten against the
current Kolada API v3, several long-standing bugs that produced incomplete or wrong answers
are fixed, and the HTTP transport now follows the MCP specification.

### Breaking changes

- **Node.js 20 or later is required** (was 18).
- **Tool responses have a new, more compact shape.** Data tools return
  `{ year, values: { T, M, K } }` per year instead of Kolada's raw rows, include names next to
  ids, and list endpoints return `total_matches`, `returned`, `offset` and `has_more`.
- **HTTP mode uses Streamable HTTP on `POST /mcp`.** The `/sse`, `/message` and `/rpc`
  endpoints are removed, as is the README page served on `/`.
- **HTTP mode binds to `127.0.0.1` by default.** Set `HOST=0.0.0.0` to accept remote connections.
- `get_kpi_trend` and `compare_municipalities` now default to `gender: "T"` (was `"all"`).
- `compare_municipalities` returns the five latest years with data when `years` is omitted.
- `search_kpis` no longer accepts `publication_date`.
- Tool failures are returned as tool results with `isError: true` and a
  `{ error, message, suggestion }` payload instead of JSON-RPC protocol errors.

### Fixed

- **Pagination never worked against API v3.** The client looked for `next_page`, but v3 returns
  `next_url`. Only the first 5,000 rows were ever read, so about 900 KPIs were missing from
  search, operating areas and the KPI catalog, and unit searches were cut off at 5,000 of
  roughly 35,000 units.
- **`get_kpis` returned the wrong KPIs.** It sent `?id=…`, which the API ignores, and returned
  the first page of the whole catalog. It now resolves ids correctly and reports `not_found`.
- **`get_municipality_kpis` dropped every KPI that applies to both municipalities and regions.**
  The API marks these with type `A`; the code compared against `"alla"`.
- **Analysis tools could report the wrong gender.** When the requested gender was missing they
  silently used the first value in the row, which could be men or women instead of the total.
- **Riket (the national total) was ranked as a region** in region analyses, and municipality
  groups could leak into results. Riket is now reported separately as a reference value.
- **Bottom rankings had wrong rank numbers** when fewer municipalities had data than `bottom_n`.
- **`get_kpi_trend` computed changes from the wrong values** (first value in each row regardless
  of gender), skipped changes when a value was `0`, and requested every year up to the current
  one individually.
- **The HTTP transport did not work with MCP clients.** `/sse` never routed incoming messages,
  and the hand-written `/rpc` handler returned errors for notifications and hard-coded an old
  protocol version.
- **Stray output on stdout could corrupt the stdio protocol.** The cache's hourly cleanup logged
  with `console.log`, and its timer kept the process alive.
- **`get_ou_types` and the `find_schools` prompt listed unit types that do not exist** (V16, V18,
  V12, V13). Types are now derived from the actual units.
- `MCP_AUTH_TOKEN` was documented but never enforced. It is now checked in HTTP mode.
- `npm run lint` failed because the ESLint configuration was missing.
- Version numbers were hard-coded in several places and out of sync; the version is now read
  from `package.json`.

### Added

- **Ranked KPI search.** `search_kpis` matches every word, ranks title matches first, falls back
  to partial matches, and can filter on `municipality_type` and `has_ou_data`.
- **Municipality groups as data targets.** Group ids (`G…`) work in `get_kpi_data`,
  `compare_municipalities` and `get_kpi_trend`, giving the group average.
- `get_municipality_kpis` takes an optional `year` and then lists only KPIs with published data.
- `compare_municipalities` accepts up to 25 ids, fetches them in one request, and adds a ranking
  for the latest year.
- `analyze_kpi_across_municipalities` reports quartiles and the value for Riket.
- `compare_kpis` reports r² alongside Pearson's r.
- **Actionable empty results and errors.** Empty answers explain the likely cause (KPI not
  divided by gender, no unit-level data, wrong municipality type), and `NO_DATA` errors list
  years that do have data.
- `offset` on all list tools for paging through results.
- Strict validation of every id before it is placed in a request URL.
- Server instructions, tool titles and `openWorldHint` annotations.
- Bearer-token authentication, CORS headers and a `/health` endpoint in HTTP mode.
- `--http`, `--version` and `--help` command-line flags.
- **Hosted server** at `https://kolada-mcp-bsjy.onrender.com/mcp` (Render free plan, no
  authentication), a `render.yaml` blueprint for deploying your own copy, and README
  instructions for connecting from Claude, ChatGPT and other remote-capable clients.
- End-to-end tests that run a real MCP client against the server with a fake Kolada backend,
  HTTP transport tests, live contract tests against the real API (`npm run test:live`) and a
  smoke test that calls every tool through a real MCP client over stdio (`npm run smoke`).
- CI workflow (Node 20, 22 and 24), a weekly live API check, and a release workflow that
  publishes to npm and the MCP Registry.

### Changed

- Rewritten on the SDK's high-level `McpServer` API with `@modelcontextprotocol/sdk` 1.32
  and Zod 4.
- **Far fewer API calls.** Ranking all municipalities takes one request instead of twelve, and
  concurrent tool calls share in-flight requests.
- Runtime dependencies reduced from twelve to two (`@modelcontextprotocol/sdk` and `zod`).
  `axios`, `axios-retry`, `bottleneck`, `express` and `marked` are replaced by Node's built-in
  `fetch` and `http`. `npm audit` reports no vulnerabilities (previously 29).
- Requests are retried with exponential backoff on network errors, 429 and 5xx responses, and
  `Retry-After` is honoured.
- Prompts are rewritten in Swedish with correct tool workflows.
- The `kolada://kpi-catalog` resource is slimmer (id, title, operating area and type).
- README rewritten with step-by-step setup for Claude Code and Codex, usage examples,
  troubleshooting and a developer guide.

### Removed

- Non-functional workflows: the nightly "API auto-sync" (it wrote to a git-ignored file and could
  never detect a change) and the registry "submission" workflow (it published nothing).
- Outdated internal documents under `.github/` and security tooling claims in the README that
  did not match the repository.

## [2.2.1] - 2025-11-29

### Changed

- Documentation and CI no longer reference the decommissioned hosted server.

## [2.2.0] - 2025-11-29

### Added

- Analysis tools: `analyze_kpi_across_municipalities`, `filter_municipalities_by_kpi`,
  `compare_kpis`, `list_operating_areas` and `get_kpis_by_operating_area`.
- Gender filtering (T/M/K) in data tools.

## [2.1.0] - 2025-11-29

### Added

- **Tool Annotations (MCP 2024-11-05)** - All tools now include:
  - `readOnlyHint: true` - Indicates read-only operations
  - `idempotentHint: true` - Safe to call multiple times
  - `destructiveHint: false` - No destructive operations
  - `openWorldHint: false` - Closed-world data access

- **Structured Logging** - JSON-formatted logs to stderr:
  - Tool call tracking with timing
  - Cache hit/miss statistics
  - API request/response logging

- **Refactored Architecture** - Shared handlers module:
  - Cleaner separation of concerns
  - Easier maintenance and testing

### Changed

- Upgraded `@modelcontextprotocol/sdk` from 1.0.4 to 1.23.0
- Updated server version to 2.1.0

### Removed

- Removed unused code and dead types (~95 lines)
- Removed test shell scripts with hardcoded credentials
- Cleaned up unused validation functions

## [2.0.0] - 2025-01-20

### Added ✨

#### Core Features

- **Prompts System** - 6 guided analysis workflows:
  - `analyze_municipality` - Comprehensive municipality analysis
  - `compare_municipalities` - Multi-municipality comparisons
  - `trend_analysis` - Historical trend analysis
  - `find_schools` - School discovery and analysis
  - `regional_comparison` - Regional performance comparisons
  - `kpi_discovery` - KPI exploration and discovery

#### Performance

- **Caching System** - In-memory cache with configurable TTL:
  - 24-hour cache for municipalities and KPI catalog
  - Automatic cache cleanup and expiration
  - Cache statistics endpoint in health check
  - Reduces API calls by up to 90% for repeated queries

#### Error Handling

- **MCP Error Codes** - Standardized error handling:
  - Proper MCP error codes (InvalidRequest, InvalidParams, InternalError)
  - Input validation (KPI IDs, municipality IDs, OU IDs)
  - Batch size validation
  - Helpful error messages with suggestions
  - Context-aware error reporting

#### Testing

- **Unit Tests** - Comprehensive test coverage:
  - Cache functionality tests
  - Error handling tests
  - Prompt generation tests
  - All tests pass with Vitest

### Changed 🔄

- Upgraded version to 2.0.0
- Enhanced tool descriptions for better AI understanding
- Improved resource handlers with caching
- Better error messages across all tools

### Fixed 🐛

- Input validation now catches invalid IDs before API calls
- Proper handling of 404 responses from Kolada API
- Rate limiting errors now handled gracefully
- Cache expiration now works correctly

### Technical Improvements 🔧

- Added TypeScript utilities for error handling
- Implemented singleton cache pattern
- Added cache key generation utilities
- Improved API client error handling
- Better logging throughout the application

## [1.0.0] - 2024-12-XX

### Added

- Initial release
- 16 tools for Kolada API access
- 3 resources (municipalities, KPI catalog, API info)
- Dual transport support (stdio + HTTP/SSE)
- Rate limiting and retry logic
- TypeScript support
- Documentation and examples

[3.0.0]: https://github.com/isakskogstad/Kolada-MCP/compare/v2.2.1...v3.0.0
[2.1.0]: https://github.com/isakskogstad/KOLADA-MCP/compare/v2.0.0...v2.1.0
[2.0.0]: https://github.com/isakskogstad/KOLADA-MCP/compare/v1.0.0...v2.0.0
[1.0.0]: https://github.com/isakskogstad/KOLADA-MCP/releases/tag/v1.0.0
