# AGENTS.md — noodle

Terminal REST client. Inspect, send, and iterate on HTTP requests from YAML files on disk. Built with OpenTUI (React binding) on Bun.

## Quick commands

```bash
bun install
bun run dev                           # local services + TUI with dev/collection
bun run dev:check                     # validate the local development collection
bun test                              # all tests of noodle; the desktop app has its own: cd gui && bun test src
cd gui && bun run test:e2e            # desktop app in a browser; first: bunx playwright install webkit
bun test tests/lang.test.ts           # single file
bun run audit                         # fail on vulnerable dependencies
bun run lint                          # oxlint
bun run typecheck                     # tsc --noEmit
bunx oxfmt --check ./src ./tests      # format check (oxfmt, only src+tests)
bun run build:bin                    # compile standalone binary via bun build --compile
bun scripts/desktop.ts build         # installer of the desktop app for this computer; needs Rust
bun run build:homebrew --opentui-source <dir> --zig <path> # source-build host native assets
bun run release:context              # summarize public surfaces changed since the latest tag
bun run release:check -- --tag vX.Y.Z # validate code, docs site, and release readiness
```

## CLI usage

```
noodle [<path>] [--collection <dir>] [--env <name>] [--noproxy] [--insecure]
noodle import <source> [--format <format>] [--output <dir>] [--dry-run] [--json]
noodle export <collection> --format <openapi|postman> --output <file|dir>
noodle update
noodle agent install [--json] [--force]
noodle workspace list [--json]
noodle collection run <path> [<target>...] [--env <name>] [--tag <tag>]... [--exclude-tag <tag>]... [--fail-fast] [--delay <milliseconds>] [--data <file>] [--dry-run] [--noproxy] [--insecure] [--json | --reporter junit] [--output <file>]
noodle collection <create|init|list|inspect|format|audit> ... [--json]
noodle collection activity <path> [<target>...] [--env <name>] [--json]
noodle request <create|run> ... [--noproxy] [--insecure] [--json]
noodle request run <id> --collection <dir> [--body] [--headers] [--cookies] ...
noodle request run <id> --collection <dir> [--output/-o <file>] ...
noodle request run <id> --collection <dir> --stream ...
noodle cookie <list|clear> --collection <dir> [--json]
noodle environment set <key> <value> --env <name> [--collection <dir>] [--json]
noodle secret <set|list|delete> ... --env <name> [--collection <dir>] [--json]
```

- **Default command** (TUI mode): optional positional `<path>` (use `.` for current directory), `--collection/-c`, `--env/-e`, `--noproxy`, and `--insecure`. Positional path overrides `--collection`; supplying both is invalid. Without either, the first existing registered collection in `~/.config/noodle/config.yml` is used, then the current directory. `--noproxy` forces direct connections and `--insecure` disables TLS verification for that invocation.
- **Import subcommand**: `source` (positional, required; a file path or an `http://`/`https://` URL), `--format/-i` (`openapi`, `swagger`, `postman`, or `insomnia`; auto-detected if omitted), `--output/-o` (default: ./collections), `--dry-run` (prints the summary, planned paths, and warnings, writes nothing, and exits 1 on conflicts; warnings alone never change the exit code). Results carry the detected `format`, `counts` (`requests`, `folders`, `environments`, `warnings`, `skipped`), and a `docsUrl` per warning; dry runs add `dryRun`, `paths`, `replaces`, `updates`, and `conflicts`. Postman and Insomnia importers asynchronously preserve source that passes conservative static compatibility checks and compile-only QuickJS syntax validation, without executing it or translating foreign APIs. Postman pre events map to collection/folder/request pre; only request test events map to tests. Insomnia preserves request pre/post hooks only. Unconverted scripts produce ordered warnings with safe item/phase, unsupported names, and reason metadata. Any import retaining scripts or tests requires a new collection; current or existing targets are rejected before writes. The TUI previews format, destination, counts, and warnings before writing; Esc returns to the form with its values. After the import, warnings appear in a scrollable notification before the new-collection open confirmation.
- **Import warnings:** `ImportWarning` in `src/converters/index.ts` covers unconverted scripts, OpenAPI/Swagger fields (`openapi-field-not-converted`), cleanup failures, and every other loss as `unsupported-method|item|auth|body|header|variable|setting|example|description` with `format`, `itemPath`, `field`, and `message`. Report a loss through `fieldWarner()` in `src/converters/shared.ts`; never drop source data silently, change a method, or put credentials, script source, or literal values in a message. `importWarningDocsUrl()` owns the code-to-URL map; its anchors must exist in the noodle-site migration pages. OpenAPI 3.0 and Swagger warnings must not change what those imports produce.
- **Import plan:** `planImport()` loads, converts, validates, and checks the target without writing; `writeImport(plan)` rechecks the target and writes. An import into an existing collection is a conflict when its folder settings would change the auth or headers of requests already in a folder without a `folder.yml` (`findChangedFolders()`). The CLI dry run and the TUI preview use the same plan as the import, so a URL is downloaded once.
- **Import from a URL**: `planImport()` loads files and URLs for both the CLI and the TUI; `src/importSource.ts` owns the download. One GET for one document (external `$ref`s are never fetched), 30 seconds in total, 20 MiB decoded, and at most five `http`/`https` redirects; HTTPS to HTTP is refused and URL credentials stay on their own origin. It uses the global proxy settings, never the open collection's proxy, and always verifies TLS, also with `--insecure`. Errors show only the origin and path, with no `cause`. Importers receive the final `documentUrl` without credentials or query: relative servers resolve against it, a missing OpenAPI `servers` becomes its origin, and Swagger 2.0 takes a missing `host` or `schemes` from it. Local files get no `documentUrl` and keep their servers unchanged. Closing the TUI dialog aborts the download; after `onDownloaded` the running step can no longer be cancelled.
- **Export subcommand**: `collection` (positional, required), `--format` (`openapi` or `postman`), and `--output/-o` (a file for OpenAPI, or a new/empty directory for Postman). Postman creates `collection.postman_collection.json` plus one redacted environment file per environment; it preserves literal request values except that `@/` file paths expand to absolute home paths, so review exports for secrets and local path disclosure before sharing.
- **Update subcommand**: Self-update. Windows x64 stages a verified executable and reports a required restart plus a diagnostic log; its helper replaces the executable after Noodle exits. Reads `https://noodlerest.dev/update.json`, caches verified release metadata for one hour (with a seven-day stale fallback), and SHA-256 verifies standalone binaries before replacement. Detects Homebrew installs and prints `Run: brew upgrade noodle` without running it; JSON returns `data.status: "homebrew_managed"` and `data.command: "brew upgrade noodle"`, including with `--force`; unavailable in Bun development runtime.
- **Agent subcommand**: `agent install` writes the embedded `noodle-use` skill to `~/.agents/skills/noodle-use` and links detected Claude, Cursor, Codex, and OpenCode installations to that managed copy. It preserves unmanaged targets by default, also a link to another folder, and reports every conflict; a tool whose skills folder is a link to `~/.agents/skills` needs no link of its own; `--force` deliberately replaces all reported paths with backup-backed rollback if any target fails. Existing managed installations refresh after successful standalone, TUI standalone, and curl-installer updates. After a Homebrew upgrade, run `noodle agent install` to refresh the managed skill; refresh failures do not roll back Noodle and include a retry command.
- **Automation commands**: `workspace list`, `workspace audit [--fix]`; `collection create`, `init`, `list`, `inspect`, `format`, `audit [--fix]`, `activity [<target>...] [--env]`, `run [<target>...] [--env] [--tag]... [--exclude-tag]... [--fail-fast] [--delay <milliseconds>] [--data <file>] [--dry-run] [--noproxy] [--insecure]`; `request create --url --method --collection`, `run [--env] [--noproxy] [--insecure]`; `environment set`; `secret set|list|delete`; and `cookie list|clear --collection`. They are non-interactive and support `--json`, which writes one `{ status, data, errors }` envelope and uses a nonzero exit status for invalid input, failed pre/post scripts, failed HTTP responses, failed captures, failed assertions, or failed scripted tests. Collection-run targets are request IDs or folder paths ending in `/`; folders include nested requests, overlapping targets run once in collection order, and omitting targets runs the whole collection. Request and non-root folder tags form case-sensitive dynamic suites; repeated include tags all must match, any repeated exclude tag removes a request, exclusion wins, and fail-fast records later selected requests as skipped. Collection CLI SIGINT/SIGTERM cancellation returns a partial result and exits 130; existing exit codes 0/1/2 remain success/completed failure/configuration failure. Interrupted executions carry `cancelled: true`; unstarted executions use skip reason `cancelled`. Summary `completed`, `cancelled`, and `unstarted` satisfy selected = completed + cancelled + unstarted and executed = completed + cancelled; cancelled executions do not count as request failures. Finished response phases are retained, unfinished script writes roll back, and timeout remains an ordinary transport/script failure. `--delay` accepts a non-negative safe integer number of milliseconds and waits only between selected requests. `cookie list` prints jar contents grouped by domain (values included); `cookie clear` empties the jar. `secret set` prompts without echo in a TTY or accepts `--stdin`. `collection format` canonicalizes request YAML and pretty-prints valid JSON bodies without lossy numeric conversion; imports run it automatically. `collection init` bootstraps missing collection markers in an existing directory and registers it. `workspace audit --fix` removes invalid registered paths.
- **Collection activity:** `collection activity` prints what the folder Activity tab shows, for the targets of `collection run` or the whole collection. `collectionActivity()` in `src/app/services.ts` only reads: no HTTP, scripts, secrets, cookies, migration, or writes. Without `--env` it uses the `settings.yml` environment, then sends without one; an unknown environment or target exits 1. Failures and missing history exit 0, and an unreadable history file marks only its own request. JSON has `path`, `environment`, the fields of `FolderActivity`, and epoch-millisecond times. Both outputs replace URLs in names and reasons with `<url>` (`activityWithoutUrls()`).
- **Collection hooks:** Optional `hooks: { setup?: requestId, teardown?: requestId }` in collection `settings.yml` runs saved requests around each nonempty main selection, once per dataset row. IDs must exist and differ. Resolve references and preflight all stage sources before HTTP; reuse the shared lifecycle and inherited scripts. Targets/tags exclude hooks from main selection. Setup failure skips mains (`setup-failed`), then attempts teardown; ordinary failures and fail-fast also attempt teardown for the started row. Cancellation never starts cleanup HTTP. Each row shares its RunScope and cookie jar across stages; later rows are isolated and fail-fast prevents starting them. Hook-enabled results/events/details expose stage and summaries include stage counts; hooks count toward execution limits. Settings > General edits both IDs; manual sends and `request run` remain unchanged.
- **Request run streaming:** `request run --stream` writes the body to stdout as it arrives, or one NDJSON `{ event, data, id, retry?, timeMs }` line per SSE event with known secrets redacted; non-SSE bytes stay unredacted like `--output` and are control-escaped only when stdout is a terminal. Writes wait for stdout drain. Reject `--stream` with `--json`, `--output`, `--body`, `--headers`, or `--cookies` before HTTP (exit 2). NDJSON bodies stream unchanged like other non-SSE bytes. Default and `--json` output keep buffering; `--json` adds redacted `response.events` for SSE and `response.items` for NDJSON (`application/x-ndjson`, `application/ndjson`), parsed from the redacted body only at JSON serialization (`ndjsonItemsFor`), with decoded strings and keys redacted again and invalid lines marked `{ line, invalid: true, error, text }`. Results and Runner snapshots never hold items. SIGINT/SIGTERM cancels through the shared lifecycle and exits 130 (a second signal exits at once); a closed stdout reader (EPIPE) cancels the stream and exits 141. Stream-mode failures print the human summary to stderr. The contract lives in `.agents/skills/noodle-use/workflows/automation.md`.
- **Collection preview:** `collection run --dry-run` shares selection and dataset validation with execution, without reading environment values or external scripts, opening cookie jars, running scripts, or sending HTTP. Human output shows the plan; JSON returns `dryRun`, `environment` (name or null), one iteration's ordered `sequence: { id, stage }[]`, `iterations`, and `totalExecutions`, including hooks per row. Runtime failures may shorten execution and scripts can send additional requests. Reject `--output` and `--reporter` with exit 2; save previews by redirecting stdout.
- **OpenAPI imports:** Accept OpenAPI 3.0 and 3.1 JSON/YAML. A 3.1 file without servers creates a default environment with empty `base_url`. Resolve local JSON Pointers, preserve supported examples or derive editable JSON body templates, and report unsupported references, schema constructs, security requirements, callbacks, and webhooks through import warnings. Require a supported outgoing path operation. OpenAPI export remains 3.0.3.
- **Iteration data**: `collection run --data <file>` and the Runner Data file field repeat selected requests for each CSV/JSON row. CLI relative paths use the current directory; Runner paths use the collection root and support completion plus `@/` home paths. Validate the whole file before sending: 5 MiB, 1,000 rows, and 10,000 selected executions maximum. CSV cells remain strings; JSON preserves types. Row values override environment substitution and `noodle.run.get`, while `noodle.env.get` stays a snapshot. Read-only `noodle.iteration` exposes zero-based `index`, `count`, and original `data`, or null without data. Each row gets a fresh RunScope and a transient copy of the initial cookie jar; row changes never persist. Delay and fail-fast span row boundaries. Results/skips/details carry `iteration`; collection results add `iterations`. No-data behavior and result shapes remain unchanged.
- **Automation environment selection**: `request run` and `collection run` use `--env` when supplied; otherwise they use the collection root's `settings.yml` environment.
- **Run-scoped variables**: Every manual TUI send and `request run` gets an isolated `RunScope`; every `collection run` and TUI Runner call shares one scope across its ordered requests, with a fresh scope for each dataset row. Resolved environment and secret values load first, then successful captures and script writes override the same names, with the latest successful write winning. Failed captures and failed script invocations leave earlier committed values unchanged. Captures are visible to the same request's post script and later requests. Transient values disappear when the call returns. Manual sends and `request run` may persist captures declared with `persist`; collection runs and the TUI Runner ignore persistence. Script writes are transient by default. Manual sends and `request run` honor explicit `noodle.run.set/unset` options `{ persist: "environment" | "secret" }`; collection runs and the TUI Runner suppress persistence.
- **Body templates**: `src/bodyTemplate.ts` expands `$random.method` and `$time.method` with optional JSON-literal arguments in JSON, text/XML bodies, and enabled text form values. Standalone JSON placeholders preserve types; quoted JSON values escape text. Other fields retain ordinary variable substitution. Resolve once before inherited pre scripts, reuse prepared values across redirects, and keep direct `noodle.sendRequest` inputs literal. Current-time calls share one instant per request execution. Inspection, validation, formatting, and completion must not generate values; preserve `$VAR`, `$$`, numeric source tokens, and immediate generated-password redaction. Reuse `scriptRandom.ts`, `scriptTime.ts`, and `scriptJson.ts` validation.
- **Scripts**: Optional top-level `scripts` in collection `settings.yml`, non-root `folder.yml`, and request YAML accepts one string per `pre` and/or `post`. Each string is inline JavaScript or a collection-relative `./path/to/file.js` reference. Empty strings are no-ops and omitted during canonical serialization; empty mappings, unknown keys, non-string sources, and malformed external paths are rejected. Canonical YAML preserves inline source whitespace in pre/post order. Each invocation gets a fresh QuickJS runtime and context with the frozen, null-prototype `noodle` namespace exposing `noodle.request`, `noodle.env`, `noodle.run`, `noodle.crypto`, `noodle.random`, and `noodle.time`, plus captured `console`. JavaScript built-ins remain global; top-level await and Promises use controlled VM jobs. Pre/post network calls use only `noodle.runRequest` and `noodle.sendRequest`; bare reader aliases, imports, require, module loading, host APIs, raw fetch, timers, and background work are unavailable. The shared lifecycle is folder merge → environment/RunScope → one substitution pass → inherited pre → HTTP → captures → inherited post → assertions → inherited tests. Script source is not substituted. Modules and foreign scripting API translation remain unsupported; imports can preserve compatible source already using supported APIs.
- **TUI script authoring**: Request and folder `+` menus reveal empty Pre Script, Post Script, Tests, and Documentation tabs; populated tabs remain visible. Collection Settings > Scripts edits all three phases and saves drafts when leaving the editor. `ScriptEditor` reuses `CodeEditorRenderable` for JavaScript highlighting, folding, line numbers, and undo/redo. Phase-aware completion and semantic diagnostics use a worker with bundled QuickJS-compatible type libraries; `SCRIPT_API_CONTRACT` generates the API declarations. Semantic diagnostics are advisory. The request Send button commits active script/test editor drafts before sending. TUI Send and Runner use compile-only syntax preflight through the shared source resolver before HTTP; CLI execution semantics remain unchanged. External mode completes collection-relative `.js` paths; opening a script validates it through `resolveFile()` and never creates or rewrites it. Console renders bounded, redacted logs with phase, level, and request-relative timing from existing results; Results owns outcomes and origins.
- **Code formatting**: `Ctrl+Alt+F` formats an active inline script or JSON request body. `src/ui/editor/scriptFormatter.ts` formats scripts, and the YAML of the desktop app, with Prettier and its default style, only inside the script worker, so that neither interface loads it. Global `format_on_save` defaults to false and formats inline scripts/tests and JSON bodies through existing request, folder, and collection save paths. Preserve JSON source numbers and body-template tokens without evaluating them; leave external files, XML, and invalid source unchanged. Apply visible formatting only after persistence succeeds, preserve newer drafts, and warn while saving unformatted source if the formatting service fails.
- **External script sources**: `src/scriptSourceResolver.ts` is the shared host resolver for pre/post scripts and tests. References must begin with `./`, end with `.js`, and use forward slashes without absolute paths, dot/traversal segments, empty segments, or NUL bytes. Resolve the collection root and target with realpath; reject symlink escapes, non-regular files, unreadable files, invalid UTF-8, and sources over 256 KiB. Only source text enters QuickJS, never filesystem access or resolved absolute paths. Errors and result origins use safe messages and collection-relative paths. Manual sends and `request run` resolve all applicable sources before the first pre script; collection run and the TUI Runner preflight every selected request before any HTTP. Reads are deduplicated by canonical real path for one top-level run, including saved children; later manual sends read files again. Missing or invalid sources are configuration failures.
- **Async request chaining**: Pre/post scripts can await `noodle.runRequest(id)` for an exact saved request in the current collection snapshot or `noodle.sendRequest(options)` for literal HTTP inputs. Saved children use the shared lifecycle and their own authentication; direct calls do not inherit parent credentials. Successful child variables reach the parent, but combined writes commit only when the enclosing script succeeds. Child persistence is transient; HTTP effects and received cookies survive variable rollback. Allow one outstanding call per script, ten calls per top-level request, and four child levels, with inherited cancellation/deadlines and cached-only nested OAuth. Results and history retain redacted child summaries without bodies.
- **Inherited scripts and tests**: `src/scriptInheritance.ts` collects collection settings, ancestor folders derived from the request collection path, and request blocks for the shared lifecycle. Root `folder.yml` is ignored. Pre runs collection → outermost folder → nearest folder → request. After HTTP and captures, post runs collection → outermost folder → nearest folder → request. The most specific successful post write wins, including persisted writes. Declarative assertions follow, then tests run collection → outermost folder → nearest folder → request. Collection and folder blocks run once per request, including each Runner selection, not once per run. Empty blocks are no-ops and do not disable inheritance. Every block uses a fresh QuickJS invocation; JavaScript locals are isolated, and successful RunScope writes reach later blocks. A pre failure rolls back only that block, stops remaining pre blocks and HTTP, and leaves captures, assertions, and tests unevaluated. A post failure rolls back only that block and continues later posts, assertions, and tests. Successful persistence intents retain execution order; runners continue to suppress persistence. Saved `noodle.runRequest()` calls use the same inheritance. Diagnostics identify phase, scope, scope ID, source kind, and collection-relative external source path; test `errors` retains every block error and legacy `error` remains the first error. CLI, Results, and manual history retain bounded, redacted origins, logs, and diagnostics without source code or RunScope values.
- **Scripted tests**: Optional `tests` in collection `settings.yml`, non-root `folder.yml`, and request YAML accepts one inline JavaScript string or collection-relative `./path/to/file.js` reference evaluated after declarative assertions in manual sends, `request run`, and collection runners. It uses the existing QuickJS sandbox and limits, with synchronous or async `test(name, callback)` and `expect(value)` matchers, including `.not`, `toMatchSchema`, `toHaveProperty`, `toHaveLength`, `toBeTypeOf`, and `toMatchObject`. Returned Promises and thenables are awaited; tests cannot call network APIs. JSON Schema draft-07 compilation and validation run inside QuickJS with local references and standard formats, without coercion, defaults, or remote references. Tests read the final prepared request, response, environment, RunScope, and applicable cookies through `noodle.*`; request, RunScope, and cookie mutations are rejected, response JSON is frozen, and tests cannot persist values. Tests run after completed HTTP, capture, post, or assertion failures; pre and transport failures leave them unevaluated. Empty source is a successful no-op. Failed callbacks preserve declaration order and allow later tests to continue; top-level errors stop only their block while retaining completed results and allowing later blocks to run. Results expose bounded, redacted `tests: { evaluated, results, logs, error?, errors? }` diagnostics in CLI output, TUI Results, and manual timeline history, excluding test source and runtime values from history. Failed tests or a test script error add the `test` failure category and make automation exit nonzero.
- **Script time helpers**: `src/scriptTime.ts` owns frozen `noodle.time` methods shared by pre and post: Unix milliseconds/seconds, strict ISO parsing/output, named-timezone pattern formatting, and elapsed-duration arithmetic. UTC is the default; days are always 24 hours. Helpers return numbers or strings, use the existing bridge validation and rollback, and leave JavaScript `Date` and random timestamp generators available.
- **Pre-request scripts**: `scripts.pre` stages request and RunScope mutations and commits only on complete success. Pre failure skips HTTP and all response phases and returns the `script` failure category with redacted logs and errors. Successful writes survive later failures. Pre-request API behavior remains unchanged, but all Noodle API accesses require the `noodle.` prefix. Treat scripted collections as trusted code because `noodle.env.get` can read a selected-environment secret and place it in a following request.
- **Post-response scripts**: `scripts.post` runs once per completed HTTP response, including HTTP and capture failures, not intermediate redirects/auth challenges or transport failures. It sees committed captures and adds read-only `noodle.response` metadata (`status`, `statusText`, `timeMs`), case-insensitive `headers.get/has`, `text()`, and `json()`; missing headers return null. Text transfers lazily without JSON-envelope expansion or truncation, with a 5 MiB UTF-8 cap checked before copying. JSON parses inside the VM with the captured native parser and caches success or failure per invocation, preserving null; invalid JSON is a structured API error. Request readers reflect the final prepared HTTP leg after signing and cookie/header preparation; every request mutator throws a read-only error. No host objects, streams, upload buffers, or Bun types are exposed. Post failure discards only its staged RunScope/cookie changes, preserving the response, captures, earlier successful mutations, and logs; assertions still run. Successful post writes reach later collection requests even after assertion failure.
- **Script persistence**: Successful invocations stage bounded immutable `noodle.run.set/unset` intents. Manual sends and `request run` flush pre intents before HTTP, then original capture snapshots before post intents; runners report transient suppression. Persistent unset suppresses baseline substitution until a later set/capture, while ordinary unset keeps its transient behavior and `noodle.env.get` remains a snapshot. Storage failures preserve successful runtime/request/cookie commits while failing script diagnostics. Environment metadata and vault changes are coordinated under one cross-process environment-directory lock through load, transaction, save, and rollback; stale editor drafts fail before storage changes. Lock ownership is never reclaimed by age. After an interrupted writer, check vault/file consistency and ensure that no writer is active before manually removing `.environments/.mutation.lock`; timeout errors identify the exact lock path. Never expose raw intents or secret values in results.
- **Post cookie capability**: When the jar is enabled/available and `sendCookies` is not false, post exposes final-URL-scoped `noodle.cookies.get(name)`, `noodle.cookies.set(input)`, and `noodle.cookies.delete(name)`. Set requires string `name`/`value`, with optional applicable `path`, ISO 8601 date-time `expires`, boolean `secure`/`httpOnly`, and `sameSite: strict|lax|none`. Unknown attributes, including `domain`, and paths outside the URL's applicable scope are rejected. Cookies are host-only; omitted path uses tough-cookie defaults, omitted expiry means session lifetime, and past expiry is supported. Reuse tough-cookie prefix validation and secure-origin behavior, including localhost, without browser-navigation SameSite context. Get returns the first applicable matching value in tough-cookie order or null; delete removes all applicable same-name matches, preserving inaccessible cookies. Revalidate the complete staged batch against the current jar before synchronous publication together with RunScope writes. Successful operations enter the existing journal with deferred persistence, locking, encryption, and storage warnings. Response Set-Cookie processing precedes post, even with per-request suppression, and survives post failure.
- **Desktop app (`gui/`) and `noodle serve`**: `noodle serve` is the backend of the desktop pilot, not a public automation command, so `--help` does not list it. It reads one JSON message per line from stdin (`{ id, method, params }`), answers `{ id, result }` or `{ id, error: { message, code? } }` in any order, and emits `progress` events; stdout carries nothing else. During a send, each `progress` event has only what is new: the first one the `head` (status, headers, cookies, network events), later ones `text` (never for a binary body) and SSE `events`. `createLiveBody()` in `src/liveBody.ts` reads them for the TUI and `serve`. The last part before a pause is always reported, and the answer still has the complete response. `receive()` in `gui/src/response/sending.ts` joins them into a partial response, which the response tabs show like a complete one; it has no `file`, so it cannot be saved. The status, size, and time of a response start the bar at the end of the response pane, as the `before` of its buttons, which float everywhere else except in an open Runner result, whose bar starts with its status, and the Timeline is an icon at the end of the tabs, with its number in the tooltip. While a request runs, the badge of the response pane shows how long it already takes and, until the response starts, how long the last one took, and the Send button is a ring that turns around an X. Before the first send, each empty response tab shows only a random tip from `gui/src/response/tips.ts`; a tip names an action in braces to show its key, must be true in this app, and is left out when its action has no key. Without a response, every tab that has nothing to show has `Failure`, which says what went wrong and puts what solves it first; `failureOf()` in `gui/src/response/failureReason.ts` reads the message of noodle. For a variable without a value, its button and the key of `env_editor` open the environment editor at that variable, which gets a new row, or is turned on again, as an unsaved change. A read-only `CodeEditor` appends text that extends its value, and follows the end of a stream until the user scrolls up. `StreamList` shows the events of an SSE response, or the lines of NDJSON, as rows like those of the Timeline, with the colors of JSON; `bodyView()` makes this the first view, and `m` switches to the raw text. `VisualBody` shows JSON and XML as rows that open, from the parser of the terminal app (`src/ui/responseVisual.ts`); `visualRows.ts` has its pure part, and `useRowsInView.ts` what both lists share. What is open stays with its response while another view shows. The values of an object start in one column, as in the terminal app, and a line shows each level. `pathOf()` gives the JSONPath of the selected row of JSON, in the form that the filter of the Source reads; its button copies it, and so does the command palette. Only the rows in view are on the page, because a stream can have 100,000, so the list has the focus and moves the selection itself, not `navigation.ts`. `ROW` in `stream.ts` is the height of a row in `stream.css`. The highlight of a row between lines keeps 2px from them, so that they do not cut its round corners. The pure parts (reading NDJSON lines as they arrive, the filter, the places of the rows) are in `gui/src/response/stream.ts`. The count of the rows, which opens their filter (`/`), and the button for new rows are among the floating buttons, as the `children` of `BodyActions`. A JSON string over `LARGE_VALUE_LIMIT` shows as its placeholder: `largeValues.ts` puts it over the text of the Source, which stays complete, and a click or Enter shows all of the value or hides it again. Its copy and save buttons appear only on hover, there and in `VisualBody`; `response_value_copy` and `response_value_save` click those at the cursor or in the selected row, the only ones with a `data-action`. `saveValue` in noodle writes the decoded bytes. The window of a Timeline entry shows the notices of the app itself (`NoticeContext`), because it covers the page. Copy and save always use the whole body. `src/app/serve.ts` owns the methods and reuses the TUI's send, history, and file code. Use stdin/stdout only, never a local port, because responses are unredacted and scripts run. Drafts stay in the app: `save` takes the `version` from `get` and fails with code `conflict` when the file changed since; `save` and `rename` check and write under one lock across processes (`.noodle/requests.lock`). A click on a variable without a value, or `Alt+Enter` at the cursor (`defineMissing()` in `variableSupport.ts`), opens `DefineVariable`, which saves the value in an environment through `define` in `useEnvironments.ts`, as text or as a secret, without the editor and without touching what is unsaved there. A variable that is already a secret there, but off, stays one. `colorOptions()` in `gui/src/environments/colors.ts` names the colors of an environment as they look in the theme, such as Green, while the file keeps `success`. `environment` returns the rows of an environment with the status of each secret but never its value; only `revealSecret`, on an explicit request, does. An unchanged secret comes back to `saveEnvironment` empty, matched by `origin`. Closing stdin cancels running requests, saves their history, and exits. It ignores `SIGINT` and `SIGHUP`, which would cut off a save. `gui/` is a separate Tauri package (`bun run gui`, `cd gui && bun run typecheck`, `bun test src`), which `.github/workflows/gui.yml` builds and tests apart from the CI that a release needs; its Rust side only relays messages, opens the file dialog, and asks before quitting with unsaved changes. Its menu is only for macOS; elsewhere it would be a bar inside the window, so it is removed, and `useShortcuts.ts` handles `Ctrl+Q` and, in a plain field, undo and redo. On Windows and Linux the window has no title bar of the system (`decorations` in `main.rs`): the header moves it, as on macOS, and `WindowButtons.tsx` draws its buttons, also when noodle could not start. In a browser they show only with `noodle-window` in `localStorage`, for the tests. `bun run gui:web` runs the same interface in a browser on `http://localhost:1421`, for development only: `gui/vite.web.config.ts` starts one `noodle serve` per page and relays it over Vite's WebSocket, and `gui/src/backend/webShell.ts` replaces the Tauri module. This is the one exception to the no-port rule: keep it on localhost, with Vite's token check and without CORS, and out of the built app. The token stops websites, not other processes on the same computer, so do not run it on a shared one. The window shares settings with the TUI: `configure` saves the theme and layout in `config.yml`, `setEnvironment` saves the active environment in the collection's `settings.yml`, and the app reads both again when it gets focus. `gui/src/` has one folder per area, with its tests beside the code: `app` (the window: `useWorkspace.ts` has the open collection, its requests, and what is unsaved; `useAppState.ts` adds what is open on the screen and returns it all as one `app` object, which the parts of the window take whole; `actions.ts` has what each shortcut does, and `pickers.ts` the content of each picker), `requests`, `folders`, `response`, `environments`, `cookies` (the cookie jar), `transfer` (import and export), `components` (shared controls, without data of their own), `editor` (CodeMirror), `keyboard`, `backend` (the connection to `noodle serve`), and `styles` (one file per area, imported in order by `index.css`). Put new code in its area, not in `gui/src/` or `App.tsx`, which only lays out the window. Shortcuts live in `gui/src/keyboard/keys.ts`, by their names in `keybinds.yml`; the defaults are those of the terminal app, which `keys.test.ts` checks (`Ctrl` is `Cmd` on a Mac, except `Ctrl+W`, because `Cmd+W` closes the window; it works in a text too, so an action with it must check `typing`), and a key changed in `keybinds.yml` replaces them. `env_picker` works in every pane here, not only in the sidebar as in the terminal app, because its button in the title bar shows the key. `gui/src/keyboard/footer.ts` lists the footer shortcuts: Save and what the focused place can do now on the left, and what works everywhere on the right, always in the same order. A click on a shortcut does the same as its key where the focus is: `press()` in `StatusBar.tsx` sends a key that is always the same, such as Space, as a key event. Save shows only when there are unsaved changes, except in the environment editor, and has no button in the header. `gui/src/keyboard/navigation.ts` owns the movement between and inside the panes; the focused element is its only state, so a new kind of row needs `tabIndex={-1}` and a place in its selectors. `Ctrl` in that file is `Cmd` on a Mac. Add an action there and in `run` in `gui/src/app/actions.ts`, never as a separate key listener. `gui/src/app/tooltips.ts` shows every `title` as a tooltip of the app: after 500 ms for an icon, at once from one icon to the next, also when the keyboard focuses it, and after 900 ms for what has a text. It shows the key only while `gui_shortcuts` is off, when nothing else does. So write a `title`, with `withKey` for its key (always there, because the tooltip decides), and never another tooltip; while it shows, the `title` in the page is empty. Inside a CodeMirror text use `data-tip`, because the editor puts a changed `title` back. Every picker (commands, requests, collections, environments, themes) is the one `Palette` component; add a picker as items for it, not as a new menu. Only the theme in the settings is a `Select`, which shows the same colors and preview. Each picker lists one kind of thing: the command palette holds only commands, and `Ctrl/Cmd+F` finds requests. That one starts with the group Recent (`recentFirst()` in `gui/src/requests/recent.ts`), with the previous request selected, so that the same keys go back and forth; a request counts once it was open for a second or was sent, and the list lives until the window closes. What else a picker can do, such as editing the environments, is its `action`: a button in its footer, reached with its key, Tab, the arrows, or a click. Every error of a dialog, and every warning or error about cookies, is the one card `Message` in `gui/src/components/Message.tsx`; `ErrorMessage` takes its first line as the title. Colors are tints of the theme's text color, defined at the top of `gui/src/styles/base.css`; keep theme colors for methods, statuses, code, variables, the names of response headers and cookies, and the main action. `theme_mode` in `config.yml` (`dark` by default, `light`, or `system`, which follows the computer) is only for this app: in light, `gui/src/lightThemes.ts` replaces the colors of each theme, so a new theme needs an entry there, which `gui/src/theme.test.ts` checks. Never write a style that needs a dark page, such as a mix with white. In dark, both apps show the colors of `src/ui/theme-data.ts` as they are. Every theme there must be readable on each of its surfaces and must not use one color for two meanings, such as POST and DELETE; `tests/unit/theme.test.ts` checks both. The page uses `background`, never `backgroundPanel`. A 4xx status has the warning color and a 5xx status the error color. Motion lives in `gui/src/styles/motion.css`: only what appears, leaves, or changes its place moves, in at most 220 ms, and with reduced motion it only fades. Tabs, rows, and completions stay instant. A dialog, menu, or notice closes at once, and `useExit` fades out a copy, so never delay a close for an animation. A hidden pane is `inert`, not `display: none`. A `Divider` dragged well past its limit hides the pane there, like `sidebar_toggle` and `pane_expand`; the same drag brings it back, and later those keys do, with its size from before the drag. Inputs that accept variables use `VarInput`, a one-line CodeMirror editor with badges and completion (`hidden` shows a secret as dots but keeps its variables readable, `multiline` keeps the lines of a key); bodies use `CodeEditor` with `template`. The URL shows the `$` and `:` of its names only while it is edited: `.part-sign` hides them, and the text keeps them. Both take their rules from `src/ui/variable-completion/variableCompletion.ts`, like the TUI. `open` sends the variable names of each environment, never values, and does not read the vault, so a declared secret without a stored value is not marked as missing. `variableValues` returns the values of the named variables for the hover and the completion list, and only says that a secret is one. The settings of the app (`settings_open`, `F4`, or the button beside the search) are a window over what is open, `SettingsWindow`, with one page per category of the terminal app, and About at the bottom. The links of About are `LINKS` in `src/links.ts`, for both apps; `openLink` in noodle takes only their names. The settings of the collection are tabs, `CollectionPane`, which the button beside the name of the collection in the title bar, `collection_settings_open` (`F6`), and the command palette open in the place of a request; never mix the two. `pages.ts` lists both. The window has panes of its own (`data-pane`), so `navigation.ts` moves in it like in the page, and `IN_WINDOW` in `useShortcuts.ts` has the only shortcuts that work there. The Certificates tab has one row per client certificate, like a header; the last row adds one, `host:port` is one text, and a certificate turns on when it gets its last text. The Cookies tab (`gui/src/cookies/`) is the cookie jar, with the switch that turns it on; `openJar` in `useAppState.ts` opens it for the command palette (`cookie_jar_open`) and for the Cookies tab of a response. Its keys are the "Cookies" group of `keys.ts`, those of the jar of the terminal app, and work only while it is open. The filter hides the button that clears the jar, because that would seem to delete only the matches. `cookies` in noodle reads the jar without writing a collection ID; `saveCookie`, `removeCookies`, and `resetCookies` save before they answer, and `resetCookies` works only for a jar that cannot be read, which it backs up. `send` reports a jar that it could not read or save, or saved without encryption, as `cookieProblem`, never in `warnings`, so it shows as a card in the Cookies tab and, unless it was saved, colors its number. The Cookies tab of a response shows each cookie in one line, with only what most cookies do not have at its end and the value that was sent when the response changed it (`valueBefore`); Enter or a click opens the line to all of the cookie. `useSettings.ts` saves each setting by itself: a text when it loses the focus, everything else at once, one after another. `field()` gives a setting its draft; a refused value keeps its text and shows the reason on its row, and counts as unsaved. In noodle, `changeCollection` saves only the named fields and removes those that are `null`, `configure` does the same for `config.yml`, and all writes of `settings.yml` in `serve.ts` go through `changeSettings()`, which holds the lock of the requests. Proxy logins and passphrases only go in (`saveProxyLogin`, `changeCertificate`): the window learns whether one is stored, never its value. `changeCertificate` finds a certificate by what the window shows, so that a late change cannot reach another one; its place only tells apart those that are the same. `saveKeybind` refuses a key that another action of either app uses. A button that waits for a key has `data-captures`, which `useShortcuts` leaves alone. `format_on_save` and `confirm_undo_all` work here too, and so does the external editor: two commands of the palette open the collection and the folder of the settings in it, through `openInEditor` in noodle. Three more have no button: Reload collection, which keeps unsaved changes and says so without a question, Install the Noodle skill for agents (`installSkill`, the function of `agent install`, without `--force`), and Show the last notice, which stays until it is closed and is hidden when there was none. `gui_shortcuts: false` (Appearance > Show shortcuts) hides the keys of this app only: `keyFor` returns none, `.no-shortcuts` on the root hides every other `kbd` except in every `Palette` (whose items use `labelOf`), the list of shortcuts, the Keyboard page, and the tooltips, and the footer is gone, so a Commands button in the title bar opens the palette for the mouse. Four more settings are only for this app. `gui_wrap_lines` (off by default, also in the command palette) breaks long lines in every `CodeEditor`, except in a text with a line over `WRAP_LIMIT`, not counting its large values, or with a value over `WRAP_VALUE_LIMIT`, where CodeMirror can stop for seconds. `gui_font_size` (12 to 18, 14 by default; `FONT_SIZE` in `src/fontSize.ts`) is the size of most of its text. `1rem` is 10px at the default size, so write every size of a text in `rem`, and in `px` what must not grow, such as icons and gaps; `textScale()` in `gui/src/theme.ts` scales the heights that a script calculates. `FONT_SIZE_KEYS` (`Ctrl/Cmd` with `+` or `-`) changes it everywhere, also over a window. `gui_last_status` and `gui_git_changes` are both off by default and independent, and the command palette switches them, like the shortcuts. They show marks at the end of the rows of the sidebar, which `gui/src/requests/useMarks.ts` reads again after each reload, only while the setting is on. `lastStatuses` in noodle reads only the first entries of each history, with the manual sends, and a request that was never sent has no mark. `gitChanges` and `gitVersions` use `src/git.ts`, which runs `git` of the user only to read, for the folder of the collection, also when the repository starts above it; without Git, a repository, or a commit there is no error. A collection can come from someone else, so that file must never let the settings of a repository name a program (filters, monitors, downloads of missing objects, or a folder that looks like a bare repository); `serve-marks.test.ts` has a trap for each. The letter of a row, Show changes in its menu, and the command palette put `Changes.tsx` in the place of the tabs, like Edit YAML; it is only for reading. `Diff.tsx` and `diffRows.ts` in `gui/src/components/` show the lines that differ, also for two responses. `createServer()` takes the folder of the settings, so that tests never use that of the user. The path of a file always uses `PathInput`: `paths` completes absolute paths, `@/` paths, and names in the home folder, or with a collection, its scripts. Its button calls `pickFile()`, which opens the dialog of the system through `pick_file` (`tauri-plugin-dialog`, which only `save_file` uses too); `shortPath` in noodle turns the choice into `@/…` below the home folder, or `./…` for a script, and rejects a script outside the collection. In a browser, a prompt asks for the path. Every completion list is `completionList` in `gui/src/editor/variableSupport.ts`, with the parts of a row in `completionRow.ts`: an icon for its kind and the name. Beside the list, a column of fixed size has the details of the selected row (its parameters, an explanation, a value or an example), so the box never changes its size while the selection moves; keep the last details until the next ones are loaded. A problem in a body or script shows on the line of the floating buttons, so it never moves the editor. Templates group their names as Generated and Environment; the sample of a generator is a fixed text in `examples.ts`, because a completion must not generate values. `scriptCompletions` gives the `kind` and `parameters` of each name, and `scriptCompletionDetails` explains one. `src/scriptParameters.ts`, `scriptRandom.ts`, and `scriptTime.ts` say what each parameter of the Noodle API means, with its default and limits; a test fails for a new parameter without a text. They reach the generated declarations as `@param`, so noodle explains its own functions and those of JavaScript alike. `gui/src/editor/callHelp.ts` shows them above a call while its arguments are typed: `scriptCall` finds the call in a script, and `callAt()` in a body. A script list opens by itself only after a letter, a dot, or a quote, so that Enter never inserts a name after a comma. The Assert, Capture, Pre Script, Post Script, Tests, and Documentation tabs follow the terminal app: `getVisibleRequestTabs()` in `src/ui/requestTabContent.ts` decides for both when they show, the `⋯` menu of `Tabs` opens an empty one, and `useAppState.ts` keeps an opened one in view for the session. Documentation is never a tab here: like Edit YAML, it is an item of the `⋯` menu (`paneMenu.tsx`), of the menu of the sidebar, and of the command palette, which puts it in the place of the tabs and takes it away again, and `g` then `w` does the same. While it or the YAML is open, a button that closes it (`instead` in `Tabs`) takes the place of the `⋯` button and keeps its letter, `o`. Escape clicks it from anywhere in the pane, after a list of completions or a search closed, and `Shift+Tab` in the YAML goes to it. A dot on the item says that it has a text. Path shows only for a URL with a path parameter, or while it is open. `RowsEditor` with `choices` shows assertions and captures, and `gui/src/requests/checks.ts` converts and checks their rows. `ScriptTab` edits a script or the path of its file; `scriptProblem`, `scriptCompletions`, and `formatScript` in noodle use the script services of the terminal app and never run the script. `ScriptOrder` is a line over the script of a request with whose scripts run before it, from the `scripts` of `open`, which has names and phases but never a source; a step opens the script of that folder or of the collection, and `script_execution_order` goes to the line. It is not there for a folder, or without a script before it. `script_open_external` and the button of a script in a file open it through `openInEditor`, whose path then starts with `./` and is checked by the script source resolver. An open folder takes the place of the request: `useFolders.ts` keeps its draft, `FolderPane` shows General, Headers, Auth, and the script tabs with the controls of a request, and `getVisibleFolderTabs()` in `src/ui/requestTabContent.ts` decides for both apps which tabs show. A click on the name of a folder opens and expands it, and a click on the open folder collapses or expands it, like Enter. Its `.arrow`, Left, and Right do that without opening it, and Up and Down open it without expanding. A right click beside the rows opens the menu of the whole list, `rootActions()` in `actions.ts`, which creates in the root whatever is open. The rows of the sidebar move by dragging (`useTreeDrag.ts`, with pointer events, because the window takes the drag and drop of the browser for files) and with `Alt` and the arrows: up and down along its neighbors, right into the folder above, and left out of its own. `dropTarget()`, `dropMark()`, and `arrowTarget()` in `gui/src/requests/tree.ts` have the rules. `move` in noodle moves the file or folder with its history and then writes the order, and returns each file whose `seq` it changed, also after a failure in between. It replaces nothing, and refuses a request of the collection hooks, and a folder with a script or a certificate that something uses by its path. Nothing is sent or saved until it is done. What is open stays open with its unsaved changes under its new path. `folder` returns the fields of `folder.yml`, with `headers` and `auth` always present; `saveFolder` checks the `version` like `save`, and `removeFolder` refuses a folder with a request of the collection hooks inside. The name is only the `meta.name`: it never renames the directory, so General also shows the location of the folder, which opens in the external editor (`openInEditor` with a `path`), and the tags with the `TagsField` of a request. `Activity.tsx` shows the times of the requests inside as one bar each, in one scale, then the recent failures and what was never sent, in the active environment. `folderActivity` in noodle calculates them with `src/folderActivity.ts`, like the terminal app. A row opens its request, and a failed manual send opens its Timeline entry. `exportActivity` in noodle writes the CSV of the terminal app, from a floating button, `activity_export` (`x`), or the command palette. Every export of this app asks for its place with the dialog of the system (`saveAs()` in `noodle.ts`), and never uses the Downloads folder by itself. The auth type of a request or folder is a floating select (`.toolbar`), like the body type. An inherited auth says which type it is and which folder or the collection has it, with a button that opens it there; `open` in noodle sends these types as `auths`, never their values. For OAuth 2, also an inherited one, `TokenActions` shows beside that select whether there is a token, and gets, copies, renews, or clears it; the command palette does the same for the keyboard. `tokenStatus` never returns the token, and adds no ID to `settings.yml`; only `revealToken`, for a copy, returns it. `fetchToken` hides known secrets in its errors, because a provider can repeat them, and `cancel` stops it. `useToken.ts` keeps the state of each place and environment, so that a late answer never shows at another one. The Documentation tab (`DocumentationTab.tsx`) of a request, a folder, and the collection edits the `description` in one editor, which shows the Markdown formatted and its signs only at the cursor: `gui/src/editor/liveMarkdown.ts` decorates the text of a `CodeEditor` and never changes it. In the settings of the collection the tab is always in view, like those of the scripts. `markdownFormats.ts` has the pure part of its buttons and of `FORMAT_KEYS` (`Ctrl/Cmd+B` and `Ctrl/Cmd+I`), which go before the actions with the same key while the text has the focus. The command palette has every format, and the check of a task, for the keyboard. The text is untrusted: never render its HTML, load its images, or open a link. The first item of the `⋯` menu at the end of the tabs of a request or folder, `request_edit_yaml` (`Ctrl/Cmd+Alt+E`), and the command palette replace the tabs with the YAML of the file (`YamlEditor.tsx`). It is another view of the same draft: valid text changes the draft at once, and a change in the form or the URL bar writes the text again, without its comments. `yamlDraft.ts` has these rules for both. `save` and `saveFolder` take the typed `text`, which noodle checks with its parser and writes as it is, not formatted. While the text has a problem, which shows with its line, the draft keeps its last valid state, the URL bar is locked, and nothing is saved or sent; leaving the editor then asks before it discards the text. `src/ui/editor/yamlFields.ts` says what each field means and which values it takes, with the lists of the parser; a test fails for a field that is missing there. `yamlPlace.ts` finds the field at the cursor from the indentation, also in text that is not valid yet, and `yamlSupport.ts` completes fields, values, variables, expressions, and paths there. The floating Format button and `editor_format` run `formatYaml()` in the script worker: Prettier keeps the comments, and a result that reads as other values is refused. `format_on_save` leaves typed YAML as it is. A `$` counts as a variable only in a field that is substituted, never in a script. The bytes of a body stay in noodle: `send` returns only its `file` (name and `complete`, and for a binary body or an SVG its kind of preview, details, and `copyError`), and `serve.ts` keeps the bytes of the last complete one of each request until that request is sent again or deleted. `responseBytes` returns them as base64 for a preview or a copy, `saveResponse` writes them, and `openResponse` opens only the file that was saved. The dialog of the system (`save_file`) asks before it replaces a file; in a browser, `saveResponse` refuses to replace one. `FileBody` shows images and SVGs from `data:` URLs, which browsers never open as a page, and PDFs from a `blob:` URL in a frame; `bodyView()` decides what shows, and above 5 MiB a preview waits for `m`, which also switches an SVG to its raw text, and JSON or XML between Source and Visual, like in the terminal app. The key `editor_format` switches the Source between formatted and raw while the Body tab has the focus; in Visual and for a JSONPath result its button stays, but disabled. `/` opens the filter: JSONPath in the Source of JSON and NDJSON (`useJsonPath.ts`), text in Visual and in a stream, and the text search for everything else. `Ctrl/Cmd+F` always finds requests, like in the terminal app; only in the window of a Timeline entry it searches the text. The text search of JSON, and that of a request body or script, are only in the command palette. `formatBody()` formats only up to 5 MiB, and returns nothing when it changes nothing, so that there is no switch; `formatXml()` moves only the space between tags and leaves invalid XML as it is. Copy, Save, and the raw text are always what the server sent, except that Copy takes the result of an open JSONPath filter, like in the terminal app. `BodyActions` has the buttons of every response body: icons only, with the name and key in the tooltip, floating like those of a request body (`.toolbar`); a notice goes above them. `TabActions` has only a copy button, for the Headers, Network, Cookies, and Results tabs, and one that opens the jar in Cookies; an empty tab has none. `tabText()` in `gui/src/response/tabText.ts` writes what the tab shows as plain text, unredacted like the screen. The key `response_copy_body` copies the open tab, whichever pane has the focus; the command palette can always copy the body. In a JSON body, a button beside the text of the selected line or row, in Source and Visual, or `A`, opens `CheckMenu` for its value: it adds an assertion or a capture to the draft and opens it, or puts the path in the JSONPath filter, which changes to Source. `gui/src/response/checkValue.ts` has its rules, and the button of the Source, which shows only after the user went into the text; it is not there for a stream, a part of a body, or a filter result. `data-letter` on a button gives it a key of one letter in its pane. In the Timeline, `Space` or the checkbox selects an entry, at most two, and `C` or Compare 2 opens `CompareDialog` with their bodies and headers as the history has them, the older one first. `EntryDialog`, the window of a Timeline entry, uses the same `BodyActions`, `TabActions`, and `StreamList`, with a search button for a text without JSONPath because it has no footer. Its Export button, or `e`, writes the whole entry with both bodies as YAML (`exportEntry` in noodle), like in the terminal app. The history saves only the redacted text of a stream, so the window parses its events again and shows their number instead of a time; it has no cookies, and no binary body to preview. While a dialog is open, `useShortcuts` runs an action only by clicking the control in it with that `data-action`. A button in a dialog needs `type="button"`, because each dialog is a form. The frame of a PDF has no `sandbox`, because WebKit then shows nothing; its type is always `application/pdf`, so that a response never runs as a page. The CSP rule `frame-src blob:` keeps a link in a PDF from opening a website in the window; `gui/vite.config.ts` repeats it, because Tauri adds its CSP only to the built app. `shareKeys()` passes the keys of that frame to the app, except those typed in a form field. `CodeGenerator` shows the draft as client code: `generateCode` runs `src/codegen` in noodle, because httpsnippet needs Node, and reads the environment without the vault, so secrets stay variables. `gui/src/runner/` is the collection Runner (`runner_open`, `F5`, the button beside that of the settings of the collection, the command palette, or Run folder in the menu of a folder, which filters by its path). It takes the place of the request, with a filter in the place of the URL and three tabs: Requests (`ChooseList`), Results (`RunList`), which opens by itself when a run starts, and Options at the right end. Both lists group the requests by folder in the same way: the folder shows its tags, with those of the folders around it, and a request only those that it adds. Only what is in view and checked runs, and the first row has the number: the filter hides the rest but keeps its checks. Each part of the filter must be in the name, the folder, or a tag; `#tag` is a whole tag, and a path that ends in `/` one folder. The Tags menu and the completion after `#` list every tag of the collection, so nobody has to guess one. A tag can have spaces, so `runner.ts`, which has these pure rules, looks for the known ones. A whole tag in the filter looks like those of the lists (`marks` in `VarInput`), and Backspace removes it at once. Noodle gets only the IDs of a run, never tags. `Ctrl/Cmd+A` checks or unchecks all that is in view, `/` goes to the filter, and setup and teardown always run and cannot be chosen. The environment is always that of the title bar. `useRunner.ts` keeps the options and the last run of each collection until the window closes, so a run goes on while something else is open; its progress then shows in the title bar, and Send waits for its end. `run` in noodle reports each request as a `progress` event with only a `step`, and `cancel` stops it; a run that did not start returns its `failure`, and the results of the one before stay. `runEntry` returns one redacted result, bounded like in the terminal app by `boundedRunnerEntry()` and `retainRunnerSnapshot()`, and `runData` checks the data file. A run reads the files, so unsaved changes block it, also a setting that was refused; it waits for one that is still being saved. A result that a long run did not keep whole has `resultsOmitted`, and Results then shows only why it failed. An open result is `EntryView`, the tabs that `EntryDialog` shows too. While one is open, the arrows open the next, `O` opens its request, and Escape closes it. In its Results tab, each failure opens where it is written: `placeOf()` in `useAppState.ts` finds the tab of the request, of the folder, or of the collection, and a failure whose owner is gone cannot be opened. There `O` opens the failure, and the `failures` picker asks which one when they are in several places. Without an open result, Escape closes the runner, and also the settings of the collection, when it has nothing nearer to end, such as a text or a list: `goBack()` then opens the request or folder that was open last. The keys of a body work there by clicking its button with that `data-action`. `gui/src/collections/` has the ways to get a collection. Without one, `Start` takes the whole window, without the sidebar and its button: it creates a collection, opens a folder, or imports, and also takes a dropped folder. With one, `Ctrl/Cmd+O` has the same three as buttons in its footer, and a name that is typed there can be created. `openFolder` in noodle opens a collection at once; for another folder it only returns what is inside, writes nothing, and `initCollection` runs after `MakeCollection` asked. There is no read-only browse mode here. A folder with a YAML file at its root counts as a collection, like in the terminal app. `createCollection`, `openFolder`, and `initCollection` add it to the list of both apps. `gui/src/repair/` repairs a YAML file that noodle cannot read, in its place in the tree, while everything else keeps working; this differs from `CollectionErrorView` of the terminal app. `loadCollectionFiles()` returns these files as `fileErrors`, where `loadCollection()` throws, and `open` sends them as `problems`. A request shows as a row with its file name, a folder keeps its row with a mark at its end, and `settings.yml` is the last row, which opens by itself and in the place of the settings of the collection. `useRepair.ts` keeps the unsaved texts; a saved file opens as the request or folder that it now is, unless more was typed while it was saved, which stays unsaved. A text from before the upgrade of its collection (`old`) gets `auth: none` when it is saved after it, like the upgrade does. Nothing is sent without the auth, headers, or settings that a broken file has: `collectionFor()` in `serve.ts`, which `send` and `generateCode` use, refuses a request below a broken `folder.yml`, every request while `settings.yml` is broken, and every request of a collection that still waits for its auth upgrade, which runs only when all files can be read. Until then `inherit` and `none` mean something else, so `upgradedRoot()` refuses to read or change its requests, folders, and settings, and the window opens only the file that `open` names as `blocker`: a draft from before could later go out with the credentials of its folder. An import into the open collection waits for all files too. `failureOf()` turns this into a button that opens the file. The Runner, moves, and exports need every file. `yamlFile`, `saveYaml`, and `removeYaml` accept only YAML files inside the collection and no links, which loading skips; `saveYaml` checks the text and the `version` like `save`, and `removeYaml` refuses `settings.yml` and a request of the collection hooks. `gui/src/transfer/` has the import and export windows. `ImportDialog` takes a dropped or chosen file, a path, or a link (a pasted link downloads at once, and Cancel stops it), then shows the result before anything is written. `previewImport` in noodle plans it with `planCollectionImport()` and keeps the plan and the loaded source, so a change of the target downloads nothing again; `writeImport` takes only the ID of the last plan and adds a new collection to the list of both apps. The only environment of a new collection becomes the active one, which the notice says; with several, none does. A changed source is always shown before it can be imported. `importRows()` puts each warning at its folder or request: the `itemPath` of Postman and Insomnia has names that start with the collection, and that of OpenAPI and Swagger is the method and path. An import into the open collection keeps unsaved drafts and replaces no file. Links use the proxy of the app, never that of the collection. Only the Tauri window knows the path of a dropped file, so `tell_drag` in `main.rs` sends it as a `drag` event (`onFileDrag()`); in a browser, dropping does nothing. `ExportDialog` has no preview, refuses unsaved changes, and never replaces an earlier export: a second OpenAPI file gets a number. New request takes a cURL command in the place of the URL, which `create` in noodle parses with `parseCurl()`. In a dialog, `onConfirm` returns `false` to keep it open. `tabThrough()` in `navigation.ts` moves Tab through every control of a dialog without single `keys`, because WebKit itself only stops at texts. The app shares `src/` modules that work in a browser; keep Node, Bun, and OpenTUI imports out of what it uses, or add them to `gui/src/backend/hostStub.ts`.
- **Desktop builds and updates**: `bun scripts/desktop.ts build` builds the installer of this computer into `gui/dist-desktop`: a `.dmg`, an NSIS `-setup.exe`, or for Linux an AppImage, a `.deb`, and a `.rpm`. `tauri.bundle.conf.json` is only for these builds, so `tauri dev` needs none of it. The app has its own noodle beside it, `noodle-cli`; never name it `noodle`, because where case does not matter it would be the app itself. `isBundledCli()` keeps `noodle update` away from it, because a change breaks the signature of the app. Its entitlements let it load the addon that saves responses (`disable-library-validation`) and run at full speed (`allow-jit`). The tools of an AppImage would cut off the code of noodle, so the script gives them a `patchelf` that skips it, and `leave_app_image()` in `main.rs` takes the libraries of the AppImage out of what noodle starts. **Install noodle in the terminal** in the command palette is `installCli()` in `src/cliInstall.ts`: it looks for noodle in the PATH of the login shell, the Homebrew folders, and the folder of the install scripts, and only without one copies `noodle-cli` there as `noodle`, which then updates itself. It never replaces a file. The app looks for an update when it starts (`useUpdate.ts`, `check_update` in `main.rs`) and shows an Update button in the title bar; the button in Settings > About downloads and installs it, one click for each. A restart asks about unsaved changes. After an update, `useNews.ts` shows a link to the post about the new version in the place of that button, until it is opened or dismissed; `hasNews` in noodle first checks that the website has it. `newsUrl()` in `src/links.ts` has the address, so every post about a release needs the slug `noodle-X-Y-Z`. Windows must stop noodle first, because its file is in use. A `.deb` or `.rpm` asks for the password of the system and installs its own type, which has an entry in `desktop.json` (`desktopPackages()` in `scripts/desktop.ts`). `install_package()` in `main.rs` gives the bytes that the updater checked to `pkexec`, never a path that the user can write to. A `.rpm` skips the check of its own signature, which Fedora demands, only because the updater already checked ours. Only a build with `--release` has the updater.
- **TUI path modes**: Existing collection roots open in collection mode. Directories containing request YAML but no collection markers open in read-only browse mode; empty directories open in read-only empty mode. Invalid or non-directory paths exit with an error. Initialize browse/empty directories from the command palette before editing or sending.
- `--help`, `--version` auto-generated by citty

## Collection reports

Collection report files use `--json --output/-o` or `--reporter junit --output/-o`.
JSON stdout and file bytes match; JUnit keeps human stdout. Reject conflicting
formats and existing destinations before HTTP. Reports consume sanitized shared
results, retain failed/cancelled runs and exit codes, and include complete
per-execution `durationMs`. Prepare the pinned destination before HTTP and use
the native atomic report writer, never pathname-based staging publication.
Report-write failure preserves execution data and an existing nonzero exit code;
otherwise it exits 1. The field contract and CI artifact example live in
`.agents/skills/noodle-use/workflows/automation.md`.

## Stack

- **Runtime:** Bun (not Node). `bun run`, `bun test`.
- **UI:** [OpenTUI](https://github.com/anomalyco/opentui) React binding (`@opentui/react`, `@opentui/core`). `jsxImportSource: "@opentui/react"` — this is NOT standard React DOM. JSX renders to a terminal TUI. Use `useKeyboard`, `createCliRenderer`, `createRoot` from OpenTUI.
- **Language:** TypeScript 7, strict mode, `"type": "module"`.
- **Lint:** Oxlint 1 with ESLint and TypeScript plugins. `no-unused-vars` ignores `_`-prefixed args.
- **Format:** Oxfmt 0.74; `semi: false`, `singleQuote: false`, `printWidth: 80`.
- **Tests:** `bun:test` (not vitest/jest). `describe`, `it`, `expect`.
- **Package manager:** Bun. `bun.lock` (not `yarn.lock`/`package-lock.json`).

## Architecture

```
src/
├── collectionOrder.ts # Order of requests and folders by `seq`, and its line in the YAML
├── assertions.ts  # Declarative response assertion evaluation
├── folderFields.ts # What folder.yml says, for serve.ts and the desktop app
├── fontSize.ts    # Limits of the font size of the desktop app
├── git.ts         # What Git says about the requests of a collection, for serve.ts; only reads
├── folderActivity.ts # Folder Activity: loading, calculation, CSV, and run records
├── format.ts      # Durations, relative times, and method names for the TUI and CLI
├── executionStatus.ts # The ✓/✗/– rule for results; shared with the desktop app
├── executionResults.ts # Async shared captures → post callback → assertions execution
├── executionBounds.ts # Shared bounds for retained Runner and timeline diagnostics
├── runnerSession.ts # Per-collection app-session Runner snapshots and bounded previews
├── preRequestScript.ts # Phase-aware pre/post/tests sandbox; thin pre entry point
├── scriptAsync.ts # Controlled Promise jobs, CPU/wall deadlines, cancellation
├── scriptInheritance.ts # Collection/folder/request blocks and diagnostic origins
├── scriptSchemaValidator.ts # JSON Schema validator bundled for QuickJS
├── importSource.ts # Import source download: limits, redirects, safe errors
├── links.ts       # Pages that the About of both apps opens
├── iterationData.ts # CSV/JSON validation, execution limits, result keys
├── sse.ts         # Incremental WHATWG text/event-stream parser
├── ndjson.ts      # NDJSON media types and incremental line parser
├── requestLifecycle.ts # Shared merge → scope → substitute → pre → HTTP → capture → post → assert → tests
├── replaceFile.ts # Atomic file replacement; retries when Windows has the target open
├── response.ts    # Shared response expression parser and resolver
├── runScope.ts    # Transient capture values and capture result evaluation
├── tags.ts        # Tag validation and effective inheritance
├── timelineEntry.ts # Shared redacted timeline entry construction
├── schema/        # Types: Method, Auth, Request, Collection, Response, Environment, ParamEntry, FormEntry, KvEntry
├── lang/          # YAML request language: parse + serialize
│   ├── auth.ts     # Shared strict auth parsing and serialization
│   └── parsers/   # Tree-sitter WASM + highlights.scm for JSON and YAML
│       ├── json/  # tree-sitter-json.wasm, highlights.scm
│       └── yaml/  # tree-sitter-yaml.wasm, highlights.scm
├── filestore/     # loadCollection(dir) / saveRequest(dir, req) — disk I/O
├── env/           # loadEnvironment, listEnvironments — env file I/O + secret resolution
│   └── edit.ts    # Save, copy, and delete an environment with its vault secrets; shared by the TUI hook and serve.ts
├── auth/          # Shared auth defaults for request, folder, UI, and converters
├── secrets/       # OS credential-vault storage + redaction helpers
├── cookies/       # Per-collection cookie jar, URL-scoped post transactions, encrypted persistence
├── agentSkill.ts  # Embedded noodle-use installer + supported-agent links
├── tls.ts         # TLS/mTLS validation and per-request policy resolution
├── requests/      # executor.send, HTTP transport and sockets, content decoding, OAuth 1 signing, OAuth 2 tokens, substitution
├── hooks/         # React hooks
│   ├── useCollection.ts, useTreeNavigation.ts, useSidebarSelection.ts
│   ├── useRequestDraft.ts, useFolderDraft.ts
│   ├── useEditBrowse.ts, useFolderEditBrowse.ts
│   ├── useResponse.ts, useCollectionRunner.ts, useEnvironments.ts, useEnvironmentEditor.ts
│   ├── useConfig.ts
│   └── useKeymap.ts
├── cliInstall.ts  # Installs the noodle of the desktop app for the terminal
├── converters/
│   ├── index.ts   # Importer registry, detectFormat, getImporter
│   ├── openapi/   # OpenAPI 3.0/3.1 importer + 3.0.3 exporter
│   ├── postman/   # Postman 2.1 importer + exporter (uses postman-collection npm pkg)
│   ├── swagger/   # Swagger 2.0 → Collection importer
│   └── insomnia/  # Insomnia v4/v5 JSON → Collection importer
├── app/           # CLI args parsing, entry point (src/app/cli.ts)
└── ui/            # React components + hooks + pure helpers
    ├── App.tsx              # Root component: state wiring, theme, config, env list
    ├── AppInner.tsx         # Core logic: hooks, overlays, keymap, timeline, file actions
    ├── AppOverlays.tsx      # Central overlay rendering
    ├── MainView.tsx         # Main vs folder view dispatch (sidebar + content pane)
    ├── RequestResponseView.tsx # UrlBar + RequestPane + ResponsePane layout
    ├── [env-editor]
    │   ├── EnvironmentEditorView.tsx # Env editor top-level view
    │   ├── EnvSidebar.tsx
    │   ├── EnvHeaderPane.tsx
    │   └── EnvEditorPane.tsx
    ├── [cookie-jar]
    │   ├── CookieJarView.tsx  # Cookie jar top-level view (domains + cookie rows)
    │   ├── CookieJarSidebar.tsx # Domain list with cookie counts
    │   └── CookieJarPane.tsx  # Cookie table for the selected domain
    ├── Sidebar.tsx          # Tree sidebar: requests, folders, dirty indicators, method badges
    ├── RequestPane.tsx      # Full request detail + inline editing (8 tabs)
    ├── ResponsePane.tsx     # Response body, headers, trace, timeline, cookies, Results
    ├── ResponseResults.tsx  # Shared expandable script/capture/assertion results
    ├── CollectionRunnerView.tsx # Transient collection-run configuration and results
    ├── FolderPane.tsx       # Folder editor: meta, headers, auth overrides, activity
    ├── FolderMetaTab.tsx    # Folder name, tags, and location
    ├── TagsRow.tsx          # Tag badges of a request or folder
    ├── DocumentationField.tsx # Markdown of the Documentation tab: formatted, its source while editing
    ├── FolderActivityTab.tsx # Times and recent failures of a folder's requests, nested ones included
    ├── UrlBar.tsx           # URL editing bar with env substitution
    ├── Autocomplete.tsx     # Shared searchable variable, expression, path, and body-template menus
    ├── VarInput.tsx         # Variable-aware input/textarea with completion popup
    ├── VarText.tsx          # Variable-highlighted read-only text rendering
    ├── KeyValueSection.tsx  # Key/Value pair editor (headers/params/captures)
    ├── AuthEditor.tsx       # Auth type selector + rows for all supported auth schemes
    ├── authRows.ts          # Auth field metadata shared by request and folder editors
    ├── FormEditor.tsx       # Multipart/urlencoded form editor with text/file toggle
    ├── Checkbox.tsx, Select.tsx, Tabs.tsx, Frame.tsx, Badge.tsx, GradientBadge.tsx
    ├── CenterText.tsx, Toast.tsx, Tips.tsx
    ├── [overlays]
    │   ├── PickerOverlay.tsx           # Generic searchable picker overlay (base)
    │   ├── CommandPaletteOverlay.tsx   # Command palette: fuzzy-searchable, sectioned
    │   ├── CollectionSwitcherOverlay.tsx # Collection directory picker
    │   ├── EnvironmentPickerOverlay.tsx # Searchable active-environment picker
    │   ├── NewEnvironmentOverlay.tsx   # Environment name/color creation form
    │   ├── HelpOverlay.tsx             # F1 keybinding cheatsheet overlay
    │   ├── ConfirmOverlay.tsx          # Yes/No confirmation dialog
    │   ├── NewRequestOverlay.tsx, CloneRequestOverlay.tsx, NewFolderOverlay.tsx
    │   ├── TagEditorOverlay.tsx       # Request and Runner tag editing
    │   └── Overlay.tsx                 # Generic overlay (modal) container
    ├── [editor]
    │   ├── CodeEditor.ts              # CodeEditorRenderable class (tree-sitter highlight, folding, validation)
    │   ├── CodeEditorCompletion.tsx    # Variable completion list tied to CodeEditor
    │   ├── codeEditorParsers.ts       # Registers tree-sitter JSON + YAML + XML parsers
    │   ├── useJsonHighlight.ts        # JSON syntax + env var highlighting for textareas
    │   ├── syntax.ts                  # JSON tokenizer
    │   ├── yamlSyntax.ts              # YAML tokenizer
    │   ├── yamlFields.ts              # Fields and values of request and folder YAML, for completion in the desktop app
    │   ├── JsonBodyViewer.tsx         # JSON body viewer with line numbers + syntax highlighting
    │   ├── YamlEditorOverlay.tsx      # YAML code editor with syntax highlighting + folding
    │   └── ValidationNotice.tsx       # Validation error bar
    ├── [variable completion]
    │   ├── variableCompletion.ts       # getVariableToken, getVariableSuggestions, replaceVariableToken
    │   ├── useVariableCompletion.ts    # Cursor-aware $var completion hook
    │   ├── variableCompletionInterceptor.tsx # High-priority key interceptor for completion
    │   ├── variableHighlight.ts        # $var highlighting (resolved/missing) for Input/Textarea
    │   ├── highlightOffsets.ts         # Char-to-display offset mapping for emoji/wide chars
    │   └── envHighlight.ts             # splitEnvVars — segments text into plain/resolved $var
    ├── [themes]
    │   ├── theme.tsx                   # ThemeProvider, useTheme, ThemePickerOverlay
    │   └── theme-data.ts              # 35 themes, Theme interface, THEMES array
    ├── [infrastructure]
    │   ├── keybind.ts                  # Keybinding definitions, CommandMap, parseOverrides
    │   ├── helpTexts.ts                # Help overlay section/keys builder
    │   ├── useJumpMode.ts              # Jump mode hook (leader-key focus jumps)
    │   ├── useAppKeymap.ts             # All keymap layers (17 layers)
    │   ├── focus.ts                    # Focus type, cycleFocus, toggleExpand
    │   ├── commands.ts                 # buildCommandPaletteCommands
    │   ├── commandActions.ts           # All command action implementations
    │   ├── useCollectionFileActions.ts # Create/save/delete request/folder file operations
    │   ├── clipboard.ts                # copyToClipboard (pbcopy/xclip/wl-copy/clip.exe + OSC 52)
    │   ├── format.ts, formatRequest.ts # Display formatting helpers
    │   ├── urlParams.ts                # buildDisplayUrl, parseUrlAndParams
    │   ├── tree.ts                     # Tree helpers (findRequestById, visibleNodes, etc.)
    │   ├── selection.ts                # Clamped index navigation
    │   ├── borders.ts                  # Border presets (FullBorder, LeftBar, PaneBorder)
    │   ├── useOverlayIntercepts.ts     # All overlay keyboard intercepts
    │   └── useSaveFile.ts              # Save file logic with timeout, confirming state
    ├── tabs/                           # UI state persistence
    │   ├── uiState.ts                  # ResponseTabKind, save/load last-request, expanded-folders, folder tabs
    │   └── useUIState.ts               # Per-request and per-folder open tabs
    └── timeline/                       # Timeline viewer; large bodies load from compressed sidecars
        ├── TimelineEntry.tsx           # Single timeline entry renderer
        ├── TimelineTab.tsx             # Full timeline tab
        ├── formatTimeline.ts           # Timeline display formatting
        └── useTimeline.ts              # Per-request response history hook
collections/       # Sample request .yml files + .environments/
tests/             # bun:test suites
tests/unit/        # Unit tests for pure helpers + components
tests/integration/ # Integration tests
```

## Response bodies and downloads

`sendPrepared` calls `transport.fetch` (`src/requests/httpTransport.ts`) with
fetch-compatible inputs (`decompress: false`, `proxy`, `tls`), counts the wire
bytes, and decodes through `src/requests/contentEncoding.ts` (gzip, deflate including raw
deflate, br, zstd, and up to five stacked encodings). NTLM bodies use the same
path. Bun drops its own `Accept-Encoding` in that mode, so the transport adds
`ACCEPT_ENCODING` after signing unless the request sets the header; list only
encodings that have a decoder. zstd uses `DecompressionStream` because `node:zlib`
accepts cut-off zstd data silently. Cut-off or corrupt data fails the request; an
unknown encoding keeps the raw bytes, sets `transfer.undecoded`, and adds a
Network event. Everything after the decoder (`bodyBytes`, progress, SSE, the
retention cap, captures, scripts, Save) sees decoded bytes.

Responses carry `timings` (`ttfbMs`, `downloadMs`, the final exchange's
`dnsMs`/`connectMs`/`tlsMs`, and `legs` with `status`, `ttfbMs`, and that leg's
phases when the request URL needed more than one exchange; OAuth token requests
count toward `ttfbMs` but are not legs) and `transfer` (`wireBytes`, `decodedBytes`,
`encoding`, `undecoded`). The total stays in `timeMs`. Both are optional in
timeline entries and CLI results, so older entries load unchanged. `encoding` is
server text: redact it with `redactResponseTransfer()` before persistence or
output. `src/ui/format.ts` owns the shared formatting: `responseMetricRows()` for
`NetworkTab` and `request run --headers`, `formatTransferSize()` for the response
header, timeline details, and timeline rows, `timingWaterfall()` for the
`NetworkTab` waterfall (also shown in timeline details; bars fill the measured
panel width in two alternating colors, and unmeasured phases have no row), and
`formatConnectionPhases()` for the `request run --headers` `Phases:` line.
Narrow headers drop the encoding and ratio, then the wire size; narrow timeline
rows drop sizes, then TTFB.

**HTTP transport and connection phases.** Bun `fetch` exposes no phase timings,
so `httpFetch` sends every non-NTLM request through Bun's `node:http`/`node:https`
client on sockets opened by `src/requests/socket.ts`, which NTLM shares. It
reproduces fetch's wire request, except for `User-Agent: noodle-rest/<version>`
(`USER_AGENT` in `socket.ts`, which NTLM sends too):
`Accept: */*`,
`Connection: keep-alive`, and `Content-Length` (0 for a bodyless non-GET/HEAD
request); request, auth, and OAuth header names keep the user's spelling
(`headerNames`), other names use conventional casing; GET/HEAD bodies are
rejected; binary file bodies stream, and a file read error fails the request;
URL credentials become Basic `Authorization` (unless one is set) and never
appear in the request line. Proxies keep fetch's semantics: CONNECT
tunnels for HTTPS targets (the target certificate is checked against the
target host, never the proxy's), absolute-form requests for HTTP targets, and Basic
`Proxy-Authorization` from proxy URL credentials. Keep-alive pools are keyed by
origin, proxy URL, and resolved TLS options (a SHA-256 of them), so a socket
that presented a client certificate or proxy credentials serves only that
setup; only the 64 most recently used pools are kept, and an evicted pool's
idle sockets close. Response heads read from Noodle's sockets (CONNECT replies,
NTLM) are capped at 64 KiB. A request's signal can abort its connect but never a pooled socket
afterwards. Followed redirect bodies are cancelled, which closes their
connection. A phase is set only when it happened on this exchange's own
connection: reused connections have none, an IP literal has no DNS, HTTP has no
TLS, and through a proxy only the target TLS handshake is kept. Never write 0
for an unmeasured phase: the waterfall omits it and the CLI says "not available". Each exchange reports
its connection through `onSend` just before it is written: a `connection`
Network event (`Connected to <ip>:<port>` or `Reused connection ...`; through a
proxy only "through the proxy", never the proxy's address), a `tls` event with
the version, issuer, and expiry (server text, stripped of control characters),
and the final exchange's exact headers as `response.sentHeaders`. Those headers
are redacted in the lifecycle and again in timeline entries; the Headers tab
shows them under Sent (also live), and timeline request details list the ones
Noodle set itself after the user's, unless `timings.legs` shows that they belong
to a later exchange. `connectionFailure.ts` explains failures from error codes only; never
print a raw transport message. Redirect events list the method change, dropped
body, and removed header names. Tests that stub the
network replace `transport.fetch`, not `globalThis.fetch`.

`sendPrepared` reads bodies with a stream reader and reports `onBodyProgress`
(`status`, `headers`, `bytes`, `chunks`, every raw `chunk`, `truncated`, and new
SSE `events`) after headers and for each chunk. The final `Response`, including
non-enumerable `bodyBytes`, keeps its shape; captures, assertions, post scripts,
and tests still run on the complete retained body. `text/event-stream` bodies
are parsed once in the transport (`src/sse.ts`, WHATWG rules, no reconnect) into
`response.events` with request-relative `timeMs`. `maxStreamBytes`
(`STREAM_RETAIN_LIMIT`, 64 MiB) caps only stream responses (event streams or no
`Content-Length`); past the cap the reader keeps reading and reporting chunks,
stops retaining bytes and events, and sets `bodyTruncated`/`receivedBytes`.
Capped streams also stop retention after `STREAM_EVENT_LIMIT` (100,000) events,
or once the names, ids, and data of the events exceed the byte cap, because
every event repeats the last id,
and the SSE parser drops lines or event data longer than the cap; it scans only
new text, so work stays linear. A progress callback may return a promise to
pause reading (stdout backpressure for `--stream`). The
TUI send, the TUI Runner, and `request run --stream` pass the cap; CLI default,
`--json`, and `collection run` stay unbounded. Caller cancellation during the
body read attaches the partial response to the AbortError, so the lifecycle
returns `cancelled` with the received bytes; timeouts discard them. A failing
progress callback cancels the reader. The lifecycle redacts live and final SSE
events like network events; raw chunks are not redacted, and child script
requests never report progress. NTLM bodies stay buffered on the
connection-bound socket and report one chunk.

The TUI keeps live progress in `SendState.sending.stream`, flushed at most every
100 ms, slowing to 1 s as the text grows. `responseView()` in `sendState.ts`
turns a live text stream into the done view used by `ResponsePane`, keymap
gating, and footer hints, so `/`, `m`, and copy work while streaming. Live text
is shown unformatted and keeps filter and scroll state between flushes; the SSE
Visual view passes a stable `resetKey` so expansion survives new events. The
existing 5 MiB render guard still applies. Save As refuses a truncated or cancelled body.
Read-only `CodeEditorRenderable` keeps folds when new text only appends. Live
progress carries cookies, so the Cookies tab works while streaming. The header
measures the pane and drops the label, then size/time, then the indicator. The response header shows `connecting`, `streaming · <size>`, `closed`
(event streams and truncated streams), `cancelled` (`done.cancelled`), or `error` (failure after
headers). `m` toggles Source and an SSE Visual view with one row per event.
Timeline entries keep the retained body under the existing redaction and size
rules and do not persist parsed events.

Live responses retain optional original, non-enumerable `bodyBytes` and `bodyKind: text|binary`;
missing classification remains text-compatible. `responseBody.ts` owns MIME,
UTF-8, image-signature, byte-size, and safe filename handling. Decode text once,
keep binary `body` empty, and never rebuild downloads from text. Binary JSON
diagnostics omit `body` and bytes, reporting `bodyKind`, `size`, `contentType`,
and optional `filename`. Captures/assertions on JSON body paths fail clearly for
binary responses; status/header/time still work. Explicit post-script text/json
readers retain the existing UTF-8 behavior and 5 MiB limits.
Preserve the non-enumerable payload when copying a live response; ordinary object
spreads omit it. History and result envelopes must construct metadata explicitly.

`request run --output/-o` validates a new destination before sending (invalid or
existing paths exit 2), writes unredacted received bytes after all available
diagnostics even on completed response failures, and reports `outputFile`.
Pre-script/transport failures and cancellations produce no file; later write failures preserve
diagnostics and exit 1. `responseFile.ts` owns exclusive creation, parent creation,
partial-file cleanup, and direct platform-opener argument handling.
CLI downloads pin an existing output directory before HTTP; TUI Save As pins it
during confirmation. The private Node-API addon creates new components relative to
that directory without following symlinks; existing directory aliases are
resolved during preparation. Maintain the five release-target native prebuilds and their
manifest together (`bun scripts/build-response-file-native.ts --all`, then
`--check`); maintainer regeneration uses Zig 0.15.2, while normal installs and
binary builds require no extra tools. Native response-file CI tests shipped
prebuilds in source and standalone modes and independently rebuilds the native
source on the five release targets: macOS x64/arm64, Linux glibc x64/arm64,
and Windows x64 (beta). Linux musl and Windows ARM64 are unsupported; reject
them explicitly rather than loading an addon for a different platform.

Save As state pins the selected Response; saved paths use response identity.
TUI Save As suggests and saves to an available filename, adding compact `(1)`,
`(2)`, etc. suffixes before the extension. Retry exclusive-creation collisions
without overwriting existing files; CLI `--output` remains strict.
Keep Save/Open actions centralized in `commandActions.ts`. Body-only native image
previews support PNG/JPEG/static WebP/GIF first frame, automatic protocol and pane
fit, explicit activation above 5 MiB, decoder-error fallback, and unmount cleanup.
Binary history and Runner details retain redacted metadata only, with no response
body/sidecar or download/preview/open; history says “Binary body was not retained.”
Text history remains compatible. Add no request YAML fields for response handling.

## Entry point

`src/app/cli.ts` — citty main command, delegates to TUI, import, export, update, or automation subcommands. Automation command definitions live in `src/app/commands/automation.ts`; `src/app/services.ts` owns collection, request, environment, audit, and run behavior. TUI bootstrap is extracted to `main.tsx` (`bootstrap()` function).

## Distribution

| Method | Command |
|--------|---------|
| **curl** | `curl -LsSf https://raw.githubusercontent.com/noodle-rest/noodle/main/scripts/install.sh \| sh` |
| **Homebrew** | `brew install noodle` |
| **PowerShell (Windows x64 beta)** | `irm https://raw.githubusercontent.com/noodle-rest/noodle/main/scripts/install.ps1 \| iex` |
| **Source** | `bun install && bun run build:bin` |

- Install script at `scripts/install.sh` — detects OS/arch, downloads and verifies the binary from GitHub Releases
- Homebrew core formula is the source of truth (`https://formulae.brew.sh/formula/noodle`); old `wilfredinni/noodle` tap is retired with `tap_migrations.json` → `homebrew/core`. See `packaging/homebrew/README.md` for migration (`brew reinstall` + `brew untap wilfredinni/noodle`).
- Release workflow at `.github/workflows/release.yml`: triggered by `git tag v*` or manual recovery, reuses validated CI binaries at the exact release commit for macos-arm64, macos-x86_64, linux-x86_64, linux-arm64, and windows-x86_64 (unsigned beta `.exe`). Only absent or expired eligible artifacts trigger a rebuild; failed CI or invalid metadata blocks publication. It publishes `SHA256SUMS`, validates downloaded macOS and Windows artifacts before publication, and updates noodle-site's `update.json` after release publication. Homebrew core updates independently; no tap dispatch (manual bump via `brew bump-formula-pr`, see `packaging/homebrew/README.md`).
- `.github/workflows/desktop.yml` builds and tests the desktop app on the five platforms, and installs its packages on Debian and Fedora, by hand or for a pull request that touches its packaging, and has no secrets then. `release.yml` calls it with the key that signs updates, and only when `gui/src-tauri/updater.pub`, the public half, is in the commit. A release waits for it, but is published without the desktop app when it fails. When GitHub had no machine for it, `desktop-machine` keeps the draft while `retry.yml` runs those jobs again, at most five times. Its files are `Noodle-Desktop-beta-*`, never `noodle-*`, which are those of the CLI; `DESKTOP_NAME` in `scripts/desktop.ts` has the only "beta". `desktop.json` in the release and on noodlerest.dev is what installed apps read, apart from `SHA256SUMS` and `update.json`. The private key and its password are the secrets `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`; without that key, installed apps can never update again, so it needs a backup outside GitHub. Linux builds run in `ubuntu:22.04`, whose glibc is the oldest that the AppImage supports. The apps have no Apple or Windows certificate yet.
- Windows PowerShell 5.1+ installation uses `%LOCALAPPDATA%\Programs\Noodle\noodle.exe` and user PATH by default; `NOODLE_VERSION`, `NOODLE_INSTALL_DIR`, and `NOODLE_SKIP_PATH_UPDATE=1` override those choices. Windows updates return `restart_required` and `log_path`; the detached helper applies the verified binary after Noodle exits, verifies its version, and refreshes an installed skill. Windows ARM64 release binaries are unsupported; ordinary-account interactive terminal testing remains pending.
- macOS standalone builds run `scripts/sign-macos-binary.ts` immediately after compilation, before smoke tests and checksums. Release publication requires verifying the downloaded draft macOS artifact's checksum, signature, version, and scripting sandbox without re-signing it; published release assets cannot be replaced by rerunning the workflow.

## Key conventions

- **GitHub issues and reviews:** Never close GitHub issues, mark pull request review threads or comments as resolved, or dismiss reviews unless the user explicitly instructs you to perform that action. Reviewing code, addressing feedback, fixing CI, committing, or pushing does not grant this permission. Leave issue and review states unchanged without that explicit instruction.
- **Oxfmt check covers** only `./src ./tests`; `.agents/` is not included.
- **Do NOT commit** `docs/`, `CONTINUE.md`, `.superpowers/`, `.timeline/` (all gitignored).
- **Commit style:** `feat(scope):`, `fix(scope):`, `test(scope):`, `refactor(scope):`, `style:`, `docs:`.
- **Requests are `.yml` files**, one per request. Extension is `.yml` not `.yaml`. Optional `sendCookies: false` suppresses outgoing jar cookies and the post cookie capability, but still processes response Set-Cookie headers (serialized only when set; parsed strictly like `followRedirects`/`maxRedirects`).
- **Response assertions**: Optional request `assert` blocks are evaluated by manual TUI sends, `request run`, and `collection run`. Each row accepts optional `enabled: false`; disabled rows remain validated and editable but produce no outcomes. Expressions address `status`, `response.time`, case-insensitive `headers.<name>`, and JSON `body` paths. Failed assertions make automation runs fail; assertion expected values support recursive environment substitution, and known secrets are redacted from expected and actual result values.
- **Script results**: Requests with either phase return optional `scripts: { evaluated, results }` before capture/assertion result groups. Retain executed results in pre/post order; never invent outcomes for phases that did not run. The existing Results surface uses Pre-request/Post-response labels and shows status, duration, log count, and normalized errors with source locations; Console displays the redacted log text. Human automation output distinguishes Pre-script/Post-script without printing log text; JSON retains redacted phase-tagged logs/errors. Script failure affects request success and the fixed category order: configuration, execution, script, transport, http, capture, assertion, test. Collection continuation/fail-fast is decided after all available response diagnostics finish. Each invocation retains a 500 ms VM execution budget across resumptions (over only when both the clock and the processor time reach it, so a busy computer does not fail valid scripts) and a 30-second wall deadline bounded by ancestors, 32 MiB runtime memory, 512 KiB stack, 256 KiB source and ordinary bridged/RunScope values, depth 32 bridged JSON, 100 console entries, 64 KiB console text, 4 KiB random bytes, depth 4 console serialization, and fixed 64 MiB WASM memory. Only lazy response text gets the separate 5 MiB UTF-8 limit.
- **Response captures**: Optional request `capture` mappings bind response expressions to RunScope variable names. Every entry is an object with required `value`, optional `enabled: false`, and optional `persist: secret|environment`; scalar shorthand is invalid. Captures and assertions share one `createResponseResolver()`. Successful captures commit before post and assertions, including on HTTP error responses; missing or invalid traversal results fail without creating or replacing a variable. Outward result redaction waits for post-discovered secrets. Manual sends and `request run` honor persistence using the captured value, not a later post overwrite, even after post/assertion failure; collection runs and the TUI Runner keep captures transient. Secret-persisted capture values are fully redacted.
- **Order in a folder:** Folders come before requests, and both sort with `byPlace()` in `src/collectionOrder.ts`: by `seq` (`meta.seq` of `folder.yml`, or the top-level `seq` of a request), then those without one by name. This is also the order of a run. `placesFor()` gives as few items as possible a `seq`, and `withSeq()` changes only that line, so that comments stay. A request that moves to another folder loses its `seq`.
- **Request IDs** are collection-relative paths without `.yml`; reject traversal, absolute paths, backslashes, empty segments, hidden segments, and request basenames `settings` or `folder` (case-insensitive). Collection loads preserve original request bytes; only explicit saves/formatting rewrite them. Creating, initializing, or importing a new collection adds `/.noodle/` and `/.timeline/` to `.gitignore` while preserving existing rules.
- **Windows filenames:** `userPath.ts` validates request/folder/collection/environment names against forbidden characters, trailing dots/spaces, and reserved device names. Keep logical IDs in forward-slash form, use native path operations for disk access, and derive the config directory from `getNoodleConfigDir()`.
- **CLI response details:** `request run --body/--headers/--cookies` adds opt-in human output from the existing redacted result; `--json` keeps one envelope and includes received-cookie metadata with masked values. Escape terminal controls in displayed details and keep binary bodies metadata-only; `--output` saves unredacted original bytes.
- **Request bodies** support `none`, `json`, `xml`, `multipart`, `urlencoded`, and `binary`. XML bodies use the code editor, default to `application/xml` when no enabled Content-Type exists, and are sent unchanged after variable substitution.
- **Environments are `.env` files** under `<collection>/.environments/`. Format is `KEY=value` (dotenv-style, not YAML). Lines starting with `#` disable a var. `_color=<name>` sets sidebar badge color. `# @secret NAME` followed by a blank `NAME=` placeholder declares a credential-vault value; process environment wins over the stored value.
- **`$VARNAME` template syntax** for variable substitution in url/headers/params/body/auth and assertion expected string values. Automation overlays current RunScope values through the same substitution path. Strings substitute verbatim; numbers, booleans, null, arrays, and objects use `JSON.stringify()`.
- **Descriptions:** Requests and non-root `folder.yml` files accept an optional top-level `description` with Markdown source. `src/lang/description.ts` owns the rules: strings only, LF line endings, outer whitespace trimmed, empty text omitted, multi-line text written as a `|-` block. Descriptions are never substituted, sent, or scanned for variables, and `timelineEntry.ts` does not store them. The Documentation tab of a request or folder and the Documentation category of the collection settings show them through `DocumentationField`: formatted Markdown while browsing, where the arrows, the wheel, and PageUp/PageDown scroll, and the source while editing (Enter adds a line, Tab saves the edit into the draft, Esc cancels, opening another view saves it). `isEditingDocumentation()` gates the keymap and footer hints. The desktop app uses `DocumentationTab`. Importers copy the text as written and never run it through template conversion; `ImportResult.description` reaches `settings.yml` only when the import creates the collection. `runExport()` reads the collection description from settings. Field-level descriptions produce one warning per request. Older Noodle versions reject the field.
- **Optional request tabs:** Empty Assert, Capture, script, and Documentation tabs are hidden behind the `+` menu of the request pane, and the last two also in the folder pane. `g` then `o` focuses it; existing `g` then `v`/`c` targets reveal either tab directly. `useEditBrowse` owns per-request session reveal state and menu focus; populated tabs remain visible.
- **System theme:** Select `system` to follow the terminal palette. `ThemeProvider` listens for palette/theme notifications, refreshes colors, and retains the saved choice while using Noodle colors if detection fails.
- **Auth inheritance:** Collection `settings.yml` `auth` (no `inherit`), folder overrides, and requests share one resolver in `mergeFolderOverrides.ts`: request → nearest folder → outermost folder → collection, including root requests. Omitted auth and `type: inherit` inherit; `type: none` sends no auth and stops the search. The request serializer writes `none` and omits `inherit`; new TUI, CLI, OpenAPI/Swagger, Insomnia, and Postman requests inherit unless the source says otherwise. Postman imports and exports collection auth. Imports into an existing collection copy the source collection auth, or `none`, to inheriting top-level items so imported requests never receive the destination's credentials. `collection inspect` omits `settings.auth`. Collection Settings > Auth reuses `AuthEditor`; folder Auth defaults to Inherit. `src/filestore/migrate.ts` upgrades a collection once on the first non-tolerant load: requests without auth under a folder with auth get explicit `none`, folder `none` is removed, and `settings.yml` gets `schema_version: 2`, editing files textually where possible. `saveSettings` keeps an on-disk marker; dry-run previews, `collection list`, `collection inspect`, and audit hook validation pass `migrate: false`. `request create`, `collection audit --fix`, and imports into existing collections call `ensureAuthInheritance()` before they write. OpenAPI imports map undeclared security to inherit and empty or unmapped requirements to `none`.
- **Authentication:** Requests, folder overrides, and collection settings support bearer, basic, API key, connection-bound server NTLMv2, AWS SigV4, OAuth 1.0a, and OAuth 2.0. OAuth 1.0a supports HMAC, RSA, and PLAINTEXT signatures with header, query, or URL-encoded body placement. OAuth 2.0 accepts `discovery_url` to fill missing endpoints from an OIDC issuer or standard discovery URL; `discovery_url_kind: document` requests an exact document URL. Explicit endpoints take precedence. OAuth 2.0 supports authorization code, client credentials, implicit, and password grants; browser grants run interactively in the TUI, while automation only reuses, refreshes, or directly acquires non-browser credentials. Cached tokens live in the OS vault with a session-only memory fallback and are never written to request YAML. Keep all credentials in secret environment variables. Generated client code is unavailable for NTLM, AWS SigV4, OAuth 1.0a, and OAuth 2.0 requests.
- **`@/path` home syntax** for multipart file values and binary `file_path`; the TUI completes the shorthand from the user home directory, while expansion happens only at output boundaries, including file reads during request sending, HAR generation through `buildHar`, and Postman export.
- **Error re-throws** must preserve `{ cause: e }`, except at redaction boundaries where the original error exposes secrets or local paths. For example, `scriptSourceResolver.ts` intentionally replaces filesystem errors with safe public reasons and omits the raw cause; tests must cover inspected errors as well as public messages.
- **Settings, proxy, and TLS policy:** `F4` opens Settings. Global Behavior selects a detected external editor for command-palette actions that open the active collection or `~/.config/noodle`. Global proxy mode is `system`, `off`, or `custom`; a collection may `inherit`, use `off`, or define `custom`. Custom URLs reject credentials and variables; authenticated proxies persist only `auth: true`, while credentials live in the OS vault. `--noproxy` takes precedence for one run. Collection `settings.yml` also stores `schema_version`, default `auth`, generated `collection_id`, optional `name`, `description`, `timeline_max_entries`, active `environment`, cookie jar toggle (`cookies.enabled`, default on), and TLS verification, CA, and exact-host client-certificate metadata. Encrypted key passphrases live in the OS vault; `--insecure` disables verification for one run. Settings parsing is strict.
- **Settings editing:** Every Settings text field uses `SettingsTextField`: Enter, Space, or a click starts an edit; Enter, Tab, or leaving the field saves it; Esc discards it. A rejected value keeps its draft and error on the row, also after leaving it, until it is corrected or cancelled; an error in one proxy field does not block saving another. Actions that remove or switch what is being edited must settle the draft first through `activeSettingsEdit`. In Documentation, Enter adds a line and Tab saves. While browsing, Esc closes Settings from every pane. Clicking a row selects it. `SettingsView` feeds the edit state to `app.text-input` and the footer hints.
- **Cross-origin redirects:** Strip sensitive headers and headers containing known secret values when the origin changes. Refuse a redirect leg that would preserve a known secret in a request body; redirects that discard the body remain allowed. Apply this policy to environment, RunScope, script-created, auth, cookie, proxy, and transport-discovered secrets.
- **Invalid collection repair:** Invalid request or folder YAML opens `CollectionErrorView`, which reuses `YamlFileEditor` for per-file drafts, strict save-time validation, deletion, and reload after repair. Invalid mode must keep send and edit commands unavailable except for repair actions.
- **Read-only TUI modes**: Browse and empty modes allow inspection plus global UI actions, but block request/folder/environment edits, saves, sends, and collection-only keybindings until initialized.
- **Resizable main layout:** `AppInner.tsx` owns the current sidebar width plus separate stacked and side-by-side request/response ratios. `MainView.tsx` handles drag state, responsive minimums, and double-click reset; `RequestResponseView.tsx` renders the layout-specific resize handles. Keep sizing session-only unless persistence is explicitly requested.
- **Sidebar visibility:** `AppInner.tsx` owns session-only visibility and `toggleSidebarVisible()` centralizes both shortcut and command-palette behavior. Toggling preserves non-sidebar focus; hiding the focused sidebar falls back to the URL bar or folder pane, while the sidebar jump reopens and focuses it.
- **UI features require loading the `opentui` skill**. The skill lives at `.agents/skills/opentui/SKILL.md`.
- **Command actions are centralized** in `commandActions.ts`. Both `useAppKeymap.ts` and `commands.ts` import from it. Never duplicate command logic.
- **Overlay state travels as one object.** `useOverlayState` owns every overlay's visibility, pending value, and handle, and `AppInner` passes the whole `OverlayState` to `AppOverlays` and `useOverlayIntercepts` rather than re-declaring fields at each consumer. Adding an overlay means declaring it in `useOverlayState` (state, `activeOverlay` branch, return), handling its keys in the intercepts, and rendering it in `AppOverlays` — never widening a mirrored prop list. State owned elsewhere (`useReloadGuard`, `useCollectionSwitcher`) and behavior callbacks stay explicit props. `tests/unit/_overlayState.ts` builds a default `OverlayState` for tests.
- **Notifications and completion:** Keep transient `Toast` non-focusable. **Show Last Notification** opens `NotificationOverlay` for keyboard scrolling and resets its scroll on each opening. `Autocomplete.tsx` owns bounded, cursor-anchored completion rendering and keyboard/mouse selection; reuse it for inputs and `CodeEditorCompletion` rather than duplicating menu state.
- **Command palette commands return boolean**: `run()` returns `true` (close palette) or `false` (stay open).
- **PickerOverlay isNavigable**: Pass to skip non-selectable items (section headers) during up/down/return navigation.
- **Environment controls:** `e` opens the searchable picker from the main view; `F3` opens the full editor. New environments are created through `NewEnvironmentOverlay`, then persisted by `useEnvironmentEditor.createEnv()`. In environment browse mode, configurable `env_secret` (`s`) toggles secure storage and `env_reveal` (`r`) reveals the selected secret for the session.
- **Request history on rename:** Renaming or moving a request in the TUI calls `moveTimeline()` under the timeline lock before the new ID is selected. It rewrites `request.id`, replaces history that a deleted request left at the new ID, and keeps the old files if it fails; the rename then succeeds with a warning. It copies the sidecars and removes the old files last, so an interrupted move loses nothing. `saveTimelineEntry()` follows the renames that happened after a send started (`sentAt`), so a late response reaches the renamed request, not one that took its old ID. Deleting a request while it is still sending is not tracked: if another request then uses the deleted ID, it gets that response. The move deletes only body files, never a whole directory, because a folder can be named like `get.yml.bodies`.
- **Request history on environment rename:** Renaming an environment in the editor calls `renameTimelineEnvironment()` under the timeline lock. It changes only `envName`, replaces each file atomically, and continues past a file it cannot update; the rename then succeeds with a warning. `saveTimelineEntry()` gives a send that started before the rename (`sentAt`) the new name. Quitting waits for running history updates (`flushTimelines()`). Renaming the `.env` file outside Noodle and deleting an environment leave history unchanged.
- **Folder Activity:** `src/folderActivity.ts` owns the calculations, without React or OpenTUI, for the tab, the CSV export, and `collection activity`. `useFolderActivity.ts` holds only the hook: it loads history for every nested request and reloads when the tab opens, `historyVersion` changes (after `appendEntry` has saved or a Runner run ends), or a request ID, name, or method changes; folder draft edits do not reload it. A history file that cannot be read marks only its own row. `useFolderDraft` always returns the live `children`. It keeps one small `ActivitySend` per entry, without bodies, so `computeFolderActivity()` can switch environments without reading files again. The tab always shows the active environment. Requests in the `never-sent` state have their own section below the failures; `unreadable` and `no-saved-sends` stay in the main list, because history cannot tell whether they were sent. Sends without an `envName` appear only while no environment is active. The history limit is per request and shared by all environments, so counts are saved results, never totals. Every failure shows its source: `manual`, `runner`, or `cli`. Times use only 2xx/3xx responses. `failureReason()` returns the first cause from text that the entry already redacted, and "Check failed" when history does not explain it, as for failed captures. `openActivityTarget()` in `commandActions.ts` opens a request, or a failed manual send at its Timeline entry, also in browse mode, which loads the Timeline read-only.
- **Records of runs:** `recordRun()` in `src/folderActivity.ts` gives the TUI Runner, `collection run`, and `request run` one recorder per run, fed by the redacted entry in `onDetail`. It saves one `ActivityRun` per request with all data rows: time, source, environment, counts, median and slowest time, and the first failure reason without URLs, redacted again at the end with every secret that the run found. A run is one result, failed if anything in it failed. It saves nothing with `CI` set, a limit of 0, a dry run, or a run that sent no request; a cancelled run saves what finished. Script child requests get no record. `saveRuns()` writes `.timeline/.runs/<id>.yml` with its own `timeline_max_entries`, under a cross-process lock (`.timeline/.runs.lock`) and with atomic replacement. A failed save changes no result, output, or exit code. Records follow `moveTimeline()`, `renameTimelineEnvironment()`, and `pruneTimeline()`, and never appear in the Timeline tab. A CLI run does not know about a rename that another process makes while it runs.
- **Folder Activity export:** `activity_export` (`x`, only while the Activity tab is focused) and the command palette call `exportFolderActivity()` in `commandActions.ts`, which writes the selected folder's activity in the active environment to a new CSV file in the Downloads folder, also in browse mode. `activityCsv()` builds it from `computeFolderActivity()`, so it matches the tab. It holds no URLs, headers, or bodies, also not a URL inside a failure reason, prefixes text that a spreadsheet would run as a formula with `'`, and starts with a byte order mark for Excel.
- **Folder General tab:** It shows the name, the tags with the one that adds a tag, and the location. `folderMetaRow()` in `editMode.ts` owns the row numbers, where the tags come last, so that a change of the tags moves no other row. `TagsRow` and `TagEditorOverlay` are those of a request; `tagEditPending.kind` says whose tags change. Enter or a click on the location opens the directory in the external editor.
- **Folder tabs:** `.noodle/ui-state.yml` stores open folder tabs under `folder_tabs`, apart from request IDs; General is not stored. Every new top-level key must be added to `RESERVED_KEYS` in `uiState.ts`, or it is treated as a request. `useFolderEditBrowse` reports a tab only from user actions, so a folder switch never saves one. `lastRequest` holds what was open last: a request ID, or the path of a folder with a `/` at the end. Both apps reopen there, on its last tab.
- **Timeline security:** Request snapshots resolve ordinary variables, redact declared environment secrets and settings secrets, and mask sensitive headers, auth credentials, OAuth signatures, assertions, and tokens before persistence. Response headers and bodies receive the same known-secret redaction, sensitive response headers such as `Set-Cookie` are field-masked, and body redaction happens before compression into sidecars. Marking or updating a secret does not rewrite existing history. Capture declarations and script source persist in request YAML but are excluded from timeline snapshots; capture results and RunScope values are not persisted. Manual timeline entries retain bounded, redacted pre/post and scripted-test diagnostics and logs, including test invocation logs and script persistence outcomes. Cancelled manual sends carry `cancelled: true`, retain any completed response and partial diagnostics, and are excluded from folder success-rate and timing calculations. History loads merge entries saved while loading; late completions retain their original request and collection, and one failed save must not stop the save queue. `src/timelineEntry.ts` redacts before `src/filestore/timeline.ts` applies the existing 10,000-byte diagnostic text and per-log-array budget with `[TRUNCATED]` markers; preserve safe logs rather than replacing them with empty arrays. Successful prepared request mutations are included in manual timeline request snapshots, while automation runs create no timeline entries, only their Activity records. Timeline YAML and gzip sidecars may still contain sensitive public variables or server data that Noodle does not know is secret.
- **Timeline request bodies:** Entries save the enabled form fields (`formData`, multipart and urlencoded) and the path of a binary body (`filePath`), never file contents. `buildTimelineEntry()` resolves and redacts them like params, hides the whole value of a field with a sensitive name, and bounds each text. Older entries lack both, so the details say that the body was not saved.
- **Timeline list and details:** `executionStatus()` in `src/executionStatus.ts` owns the ✓/✗/– mark for the Results tabs of the response pane and the details, and `entryResultsStatus()` for the rows, where `captureFailed` marks a failed capture, whose result history does not store (`ok: false` in older entries). `timelineDetails()` gives the right side of all rows in shared columns, so that they align, with `-` for a missing value, and a narrow list drops the same columns in every row. A new send selects its entry. `TimelineDetailOverlay` has the structure of `EntryDialog` of the desktop app: the name, URL, status, and error on top, then the tabs Response, Request, Headers, Results, and Network, which are always there, so that `turn` (`n` and `o`) keeps the open one from entry to entry. The Timeline tab keeps its own selection. It has no comparison of two entries, on purpose. It also shows Runner results, without `turn`, and with Console when there are logs. A long URL or error is limited, and `Tab` picks whether the scroll keys move it or the open tab. `exportTimelineEntry()` writes the whole entry, with both saved bodies, to a new file in the Downloads folder and never replaces one.
- **Cookie jar security:** Jar contents are encrypted at rest (`~/.config/noodle/cookies/`), and jar-sent `Cookie` headers and response `Set-Cookie` headers are masked in timeline snapshots. Ordinary non-script cookie policy does not use short values as unrestricted substring-redaction tokens. Post-enabled execution registers applicable, received, read, staged, overwritten, and deleted values, including failed invocations and short values, for existing redaction before outward results and timeline persistence; short values may over-redact public output. Deliberately encoded/exfiltrated secrets and unknown server data remain risks, and successful cookie transactions retain deferred disk durability.
- **Visual response view:** `m` or the footer action switches the focused Body tab between Source and Visual. `ResponseVisualBody` renders JSON/XML parsed by `responseVisual.ts` as expandable rows and compact tables. `/` searches labels and values literally, case-insensitively; Source retains JSONPath. Visual copying returns the original body. Preserve the 5 MiB opt-in rendering guard, response-scoped search/expansion state, and viewport-width content sizing with intrinsic row width used only as the horizontal-scroll minimum. NDJSON responses keep one value per line in Source; Visual shows one row per line (`createNdjsonView()` parses only newly appended live text) and marks invalid lines `INVALID` with their error. A notice counts invalid lines, and the Source JSONPath filter sees the valid values as an array.
- **Large value placeholders:** `src/ui/largeValue.ts` replaces JSON strings longer than `LARGE_VALUE_LIMIT` (64 Ki characters) with `<string · size>` or `<base64 · size · type?>` in Source (quoted, so the text stays valid JSON) and Visual rows. Base64 detection is one regex pass; the type comes from a data URI or from sniffing the first decoded bytes (`?` marks a guess). Enter on the value's line or row expands it, `response_value_copy` copies the original string, and `response_value_save` opens Save As with the decoded bytes (or UTF-8 text). Placeholders are display-only: copy body, selection copy (`CodeEditorRenderable.selectedTextTransform` restores original tokens), JSONPath, captures, assertions, scripts, and history read the original body. Source scans text for string tokens only for JSON content types, JSON-looking bodies without a type, and filter results; Visual applies placeholders to any body it parses as JSON. Expanded values are keyed by the value itself and scoped to the current response view and filter.
- **Truncation marks:** Every view that shows less than the full body says how much is hidden and how to get it: the 5 MiB render guard (`v` renders, copy body copies, and a Source JSONPath result under the limit is shown), the stream retention notice (`noodle request run --output` saves everything), the large value notice, and truncated Timeline/Runner previews (send again).
- **Binary copy:** On a binary Body tab, `response_copy_body` copies the original bytes as base64 up to `BINARY_COPY_LIMIT` (1 MiB) and refuses truncated or cancelled bodies; `response_copy_metadata` copies status, content type, size, and filename. Both live in `commandActions.ts` and are reached through the keymap, the footer hints, and the palette; below the binary body, only the saved file path remains. History and Runner details stay metadata-only.
- **Response body editor:** `ResponsePane` renders bodies through a read-only `CodeEditorRenderable`; JSON folds retain source line numbers, XML responses use XML highlighting, the gutter owns fold signs, and copy operations must return original source text even when rows are folded.

## Keybindings (defaults; customizable via `~/.config/noodle/keybinds.yml`)

All except `fixed` keys can be overridden in YAML:
```yaml
env_cycle: ctrl+u
command_palette: ctrl+p
```

### Global (always active, gated on `!helpVisible`)
| Key | Action |
|-----|--------|
| `Tab` / `Shift+Tab` | Cycle focus (sidebar → URL bar → request → response) |
| `Ctrl+Return` | Send request |
| `Ctrl+S` | Save request to disk |
| `Ctrl+N` | New request |
| `Ctrl+K` | Clone request |
| `Ctrl+W` | Delete request |
| `Ctrl+U` | Cycle environment |
| `F3` | Open environment editor |
| `F4` | Open Settings |
| `F6` | Open the settings of the collection |
| `Ctrl+P` | Open command palette |
| `Ctrl+F` | Find request |
| `Ctrl+L` | Toggle layout (stacked / side-by-side) |
| `Ctrl+B` | Toggle sidebar (open / closed) |
| `F2` | Expand/collapse focused pane |
| `F5` | Open collection Runner |
| `F1` | Toggle help overlay |
| `Ctrl+T` | Open theme picker |
| `Ctrl+E` | Edit request in overlay |
| `Ctrl+Alt+E` | Edit request YAML in overlay |
| `Ctrl+Alt+B` | Copy response body (binary: base64, up to 1 MiB) |
| `Ctrl+Alt+S` | Save live binary response file (focused response Body tab) |
| `Ctrl+Alt+O` | Open saved binary response in default app (focused response Body tab) |
| `Ctrl+Alt+D` | Copy binary response metadata: status, content type, size, filename (focused response Body tab) |
| `Enter` | Expand or hide the large value placeholder on the cursor line (Source) or selected row (Visual) |
| `Ctrl+Alt+Y` | Copy the original large value at the cursor or selected row (response Body tab) |
| `Ctrl+Alt+V` | Save the large value at the cursor or selected row to a file; base64 is decoded (response Body tab) |
| `m` | Toggle Source / Visual (response Body tab focused) |
| `/` | Filter the focused Body tab with JSONPath in Source or text search in Visual |
| `Tab` / `Shift+Tab` | While the Body filter is open, switch between the filter input and the filtered results |
| `Ctrl+Alt+N` | New folder |
| `Ctrl+O` | Open collection switcher |
| `Ctrl+Z` | Undo all unsaved changes |
| `g` | Enter jump mode (press a hint letter to focus that element; `Esc` exits) |
| `e` | Open environment picker |
| `Ctrl+C` | Quit (copies selection first if text is selected) |

In browse or empty mode, collection-only actions above are unavailable. Command palette still exposes inspection, reload, layout, theme, help, and collection initialization actions.

The command palette also provides **Run Collection** or **Run Folder**, **Import Collection** (as a new collection or into the current collection), **Export Collection** (OpenAPI or Postman), **Import cURL Request**, **Export Folder Activity (CSV)** (when a folder is selected), **Generate Code**, **Install Noodle skill**, direct application and collection Settings categories, and actions to open the active collection or Noodle settings directory in a detected external editor. For an effective OAuth 2.0 request it also provides actions to fetch or authorize, copy, and clear the current token. Code generation supports choosing a language and library, and can optionally interpolate the active environment and generate the `$random` and `$time` values of the body, which needs no environment (`hasBodyTemplate()`); each change of the choices generates new ones. It is unavailable for NTLM, AWS SigV4, OAuth 1.0a, and OAuth 2.0 requests. Save pending changes before importing into the current collection.

### Jump mode (leader-key focus jumps)
Activated by `jump_mode` (default `g`). Shows `[letter]` hints on each focusable element; press a letter to focus that element, or `Esc` to cancel. Non-matching keys are swallowed (mode stays active).

| Letter | Target |
|--------|--------|
| `s` | Sidebar pane |
| `m` | URL bar method select / Folder General tab |
| `u` | URL bar URL field |
| `h` | Request Headers tab / Folder Headers tab |
| `p` | Request Params tab |
| `x` | Request Path tab |
| `b` | Request Body tab |
| `a` | Request Auth tab / Folder Auth tab |
| `v` | Request Assert tab |
| `c` | Request Capture tab |
| `d` | Request / Folder Pre Script tab (when visible) |
| `f` | Request / Folder Post Script tab (when visible) |
| `j` | Request / Folder Tests tab (when visible) |
| `w` | Request / Folder Documentation tab (when visible) |
| `t` | Request Settings tab |
| `o` | Request / Folder optional-tab menu (`+`, when visible) |
| `r` | Response Body tab |
| `e` | Response Headers tab |
| `n` | Response Network tab |
| `l` | Response Timeline tab |
| `k` | Response Cookies tab |
| `i` | Response Results tab |
| `z` | Response Console tab (when logs make it visible) |
| `y` | Folder Activity tab |

> the sidebar jump still works even when it is collapsed

When a folder is selected, the folder targets replace the request and response
targets:

| Letter | Folder target |
|--------|---------------|
| `s` | Sidebar pane |
| `m` | General tab |
| `h` | Headers tab |
| `a` | Auth tab |
| `d` | Pre Script tab (when visible) |
| `f` | Post Script tab (when visible) |
| `j` | Tests tab (when visible) |
| `w` | Documentation tab (when visible) |
| `o` | Optional-tab menu (`+`, when visible) |
| `y` | Activity tab |

In the environment editor, only these environment targets are available:

| Letter | Environment target |
|--------|--------------------|
| `s` | Environment sidebar |
| `m` | Environment name |
| `c` | Environment color |
| `v` | Environment variables |

In the cookie jar, only these cookie jar targets are available:

| Letter | Cookie jar target |
|--------|-------------------|
| `s` | Domain sidebar |
| `c` | Cookie list |

### Browse mode (request pane focused, not editing)
| Key | Action |
|-----|--------|
| `↑/↓/←/→` | Navigate fields |
| `Home` / `End` | Jump to first / last field |
| `Return` | Enter edit mode |
| `Escape` | Exit browse mode |
| `Space` | Toggle header/param/assertion/capture enabled/disabled |
| `Ctrl+T` | Toggle form entry text/file (browse context) |
| `Ctrl+D` | Revert current field |
| `Ctrl+R` | Revert all fields |

In a folder's Activity tab, `↑/↓`, `PageUp`/`PageDown`, and `Home`/`End` select a request or failure, `Enter` or a click opens it, `x` exports the activity as CSV, and `←/→` switch tabs.

In the response pane's Timeline tab, `↑/↓`, `PageUp`/`PageDown`, and `Home`/`End` select an entry, and `Enter` or a click opens its details.

### Timeline and Runner details

| Key | Action |
|-----|--------|
| `←/→` | Switch tabs |
| `↑/↓`, `PageUp` / `PageDown`, `Home` / `End` | Scroll the open tab; in Results, select a result |
| `n` / `o` | Newer / older entry (Timeline only; in settled Runner details, `o` opens the source) |
| `Tab` / `Shift+Tab` | Scroll a URL or error that is too long, or the open tab again |
| `f` | Fold or unfold the body |
| `Enter` | Expand or hide large values |
| `h` / `b` / `e` | Copy all headers / copy the body of the Response or Request tab / export the entry |
| `v` | Render a body above the 5 MiB limit |
| `Esc` | Close |

### Edit mode (editing a field value)
| Key | Action |
|-----|--------|
| `Return` | Commit edit |
| `Escape` | Cancel edit |
| `Tab` | Move to next field |

### Code editor (YAML overlay, JSON/XML bodies, and inline JavaScript)
| Key | Action |
|-----|--------|
| `Ctrl+G` | Toggle fold at current line |
| `Ctrl+Space` | Script completion / parameter help |
| `Ctrl+Alt+F` | Format inline JavaScript or JSON request body |
| `Ctrl+Z` / `Ctrl+Shift+Z` | Undo / redo editor changes |
| `Shift+Return` | Insert newline |
| `Home` / `End` | Start / end of the current line (`Shift` selects) |
| `Ctrl+Home` / `Ctrl+End` | Start / end of the buffer (`Shift` selects) |

Use `Ctrl+Alt+X` on an external script to open its validated file in the configured editor. On a request script tab, `Ctrl+Alt+R` shows the active phase's inherited execution order.

Bulk fold and unfold actions are configurable in Settings > Keyboard and unbound by default.

### Help overlay
| Key | Action |
|-----|--------|
| `↑/↓` or `j/k` | Scroll |
| `PageUp` / `PageDown` | Page scroll |
| `Home` / `End` | Jump to top / bottom |

### Env editor mode
| Key | Action |
|-----|--------|
| `Ctrl+S` | Save environment |
| `Ctrl+N` | Create new environment |
| `Ctrl+K` | Clone selected environment |
| `Ctrl+W` | Delete selected environment |
| `s` | Toggle secure storage for the selected variable (browse mode) |
| `r` | Reveal or mask the selected secret (browse mode) |

### Collection Runner mode

| Key | Action |
|-----|--------|
| `Tab` / `Shift+Tab` | Move between options and requests |
| `↑/↓` | Select an option, request, folder, or result row |
| `Space` | Toggle the selected request or folder |
| `Enter` | Activate an option or expand a result row |
| `r` | Start the configured run from options |
| `s` | Stop the active run, including from its detail overlay |
| `o` in settled result details | Open the request or selected result's source; choose an origin when needed |
| `←` | Return from results to configuration |
| `Esc` | Leave the Runner while the active run continues |

Results update per execution, with pending, running, passed, failed, skipped,
and cancelled states keyed by request and dataset iteration. Completed details
remain inspectable during execution. Tab and scrolling stay available; the Run
action becomes Stop, activated by click or focused Enter/Space. Stop remains in
the stopping state until shared cancellation and cookie cleanup settle. F5
resumes live results or the collection's latest settled run. `App.tsx` owns a
session map keyed by collection directory, retaining run configuration, display
metadata, iteration/result selection, redacted diagnostics, and bounded body
previews across view changes, reloads, and collection switches. Configuration
edits do not relabel retained results, and preflight failures preserve the prior
snapshot. A later settled run replaces it; app exit clears it. No disk history
is added. `runnerSession.ts` reserves failure summaries and origins before optional
details within a 5 MiB budget; required metadata can exceed that budget. Text body
previews are limited to 10,000 UTF-8 bytes and binary bodies remain metadata-only.
Omission notices distinguish missing retained details from unevaluated checks.
`runnerSource.ts` resolves current request/folder/collection owners; unavailable
sources warn without discarding the snapshot. Source navigation is available
after cleanup, and F5 returns to the retained selection. Active runs block edits, sends, collection
switch/reload, and environment/cookie/transport configuration changes across
keyboard, palette, and mouse paths; read-only browsing and appearance remain available.

### Cookie jar mode

| Key | Action |
|-----|--------|
| `↑/↓` | Select domain (sidebar) or cookie (list) |
| `Ctrl+N` | Add a cookie (modal form: name, value, domain, path, expires, secure, httpOnly, sameSite) |
| `Ctrl+E` | Edit the selected cookie |
| `Enter` | Expand or collapse the selected cookie |
| `Ctrl+Alt+B` | Copy the selected cookie as `name=value` |
| `/` | Filter the cookie list (`Esc` clears, `Enter` keeps) |
| `Ctrl+W` | Delete all cookies for the selected domain (confirms) |
| `Ctrl+D` | Delete the selected cookie (confirms) |
| `Ctrl+Alt+W` | Clear the entire cookie jar (confirms and backs up unreadable storage) |
| `r` | Retry unavailable cookie storage |
| `Esc` | Close the cookie jar view |

The cookie jar is opened from the command palette (**Cookies**). It captures `Set-Cookie` response headers and re-sends matching cookies on later requests (per redirect hop; user-authored Cookie headers win on name conflicts). The response pane's Cookies tab lists cookies sent on the final request leg and the final response's `Set-Cookie` entries. One jar per collection, stored encrypted at `~/.config/noodle/cookies/<collection_id>.json` with the key in the OS vault; falls back to plaintext `0600` on macOS/Linux when the vault is unavailable. Windows requires vault-backed encryption and rejects plaintext jars; unavailable storage is preserved until an explicit backup-backed reset. Controlled per collection via `cookies.enabled` in `settings.yml` (default on), per request via `sendCookies: false` in request YAML, and honored by `collection run` / `request run`. Per-request suppression prevents sending jar cookies but still captures response cookies.

## Focus model

Pane cycles are controlled by the active view:

- **Main view:** `sidebar → urlbar → request → response` (4 panes). Tab/Shift+Tab wraps. URL bar has method and URL sub-focuses; Tab moves between them while focused.
- **Folder view:** `sidebar → folder` (2 panes, when a folder is the selected item).
- **Env editor:** `env-sidebar → env-header → env-vars` (3 panes).
- **Cookie jar:** `cookie-sidebar → cookie-list` (2 panes).
- **Settings:** `settings-sidebar → settings-content` (2 panes).
- **Collection Runner:** `runner-options → runner-requests` (2 panes).

Active pane gets cyan border + `▸` prefix. Global keys work regardless of focus. Context-dependent bindings (`Ctrl+S`, `Ctrl+N`, `Ctrl+K`, `Ctrl+W`, `Ctrl+T`) dispatch to the appropriate action based on which pane is focused. Skips hidden panes when expanded mode (F2) collapses request or response.

Drag the divider after the sidebar or between the request and response panes to resize the workspace. Stacked and side-by-side layouts keep separate request/response proportions for the current session; double-click a divider to restore its default.

## Testing

- `bun test` runs all tests of noodle, and `cd gui && bun test src` those of the desktop app. No external services needed.
- `gui/e2e/*.e2e.ts` test the desktop interface with Playwright in WebKit, the engine of the window on macOS, against `gui:web` and a real `noodle serve`. `gui/e2e/app.ts` gives each test its own collection and a temporary home folder, with the cookie jar off; `cookies.e2e.ts` turns it on. `gui/e2e/vault.ts`, preloaded into the noodle of these tests, keeps secrets in a file of the temporary home, so that no test uses the user's keychain. Test what a user does there, with the mouse and the keyboard, and pure logic in a `*.test.ts` beside the code.
- Pure helpers in `tests/unit/`, integration tests in `tests/integration/`.
- Tests use real filesystem I/O for filestore, lang, and env modules (write to temp dirs with `mkdtemp`).
- Never use fixed delays (`setTimeout`, `Bun.sleep`, or equivalent) to wait for asynchronous test state. Await the real operation or use a state-based wait such as `waitFor`.
- Tests must finish without unexpected console or runtime warnings. Treat React/OpenTUI `act(...)` diagnostics as failures; expected warnings must be captured and asserted explicitly.
- Before handing off any changed asynchronous test, run its file with `bun test <file> --rerun-each=10` and report the result.

## Subagents

Use project-scoped custom agents only for an independent final review of materially relevant changes; do not spawn them for documentation-only work, trivial mechanical edits, or unrelated areas.

- Delegate to `tui_reviewer` after material changes to `src/ui/`, UI hooks, keymaps, focus, overlays, editors, or OpenTUI rendering. Ask it for a read-only regression review after implementation and focused tests are complete.
- Delegate to `request_security_reviewer` after material changes to request execution, authentication, OAuth, variables, secrets, cookies, TLS, proxy behavior, file/path handling, imports/exports, timeline persistence, HAR/code generation, or redaction. Ask it for a read-only security review after implementation and focused tests are complete.
- If a change materially spans both areas, the two reviews may run in parallel. Wait for both and assess their evidence before changing code; do not accept findings without verifying them against implementation and tests.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

When the user types `/graphify`, use the installed graphify skill or instructions before doing anything else.

Rules:
- For codebase questions, first run `graphify query "<question>"` when graphify-out/graph.json exists. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- Dirty graphify-out/ files are expected after hooks or incremental updates; dirty graph files are not a reason to skip graphify. Only skip graphify if the task is about stale or incorrect graph output, or the user explicitly says not to use it.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
