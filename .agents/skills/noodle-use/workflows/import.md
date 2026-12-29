# Import workflow (CLI)

Import OpenAPI 3.0 or 3.1, Swagger 2.0, Postman, and Insomnia collections into noodle format, or export a Noodle collection as OpenAPI 3.0.3 or Postman Collection v2.1.

## Prerequisites

`noodle` must be installed as a binary. The import subcommand is built into the noodle binary. Verify:

```bash
noodle import --help
```

If `noodle` is not found, guide the user to [installation instructions](https://noodlerest.dev/docs/getting-started/installation/): use `brew install noodle` from Homebrew core or the checksum-verified install script. Existing `wilfredinni/noodle` users should follow the tap migration instructions on that page.

## Import workflow

### Step 1: Identify the source

Get the file path or the `http://`/`https://` URL from the user. Common extensions:
- `.yaml` / `.yml` / `.json` → OpenAPI 3.0 or 3.1, or Swagger 2.0
- `.postman_collection.json` → Postman
- Insomnia v4/v5 JSON export → Insomnia

### Step 2: Detect the format

If the user doesn't specify a format:
- Check file extension
- Check file content for signatures:
  - OpenAPI: contains `openapi:`, `paths:`, `info:` at top level
  - Swagger: contains `swagger: "2.0"`
  - Postman: contains `info.schema` with `postman.com` URL
  - Insomnia: has `_type: "export"` and `__export_format` 4 or 5
- If ambiguous, ask the user

### Step 3: Preview, then run the import

Preview first. A dry run writes nothing, not even the output directory:

```bash
noodle import <source-path-or-url> --output <target-dir> --dry-run --json
```

Read `data.counts` (`requests`, `folders`, `environments`, `warnings`, `skipped`),
`data.paths` (planned files), `data.replaces` (existing files that the CLI import
would overwrite), `data.updates` (existing files that get new settings or an auth
upgrade), and `data.warnings`. A nonzero exit with `errors` means the import
could not be written; `data.conflicts` lists the files in the way, or the
`folder.yml` files that would change the auth or headers of existing requests. Warnings alone
exit 0. Ask the user before importing over the files in `data.replaces`. Then run it:

```bash
noodle import <source-path-or-url> --format <openapi|swagger|postman|insomnia> --output <target-dir> --json
```

The `--output` flag specifies the parent directory. Defaults to `./collections` if omitted. Read `data.path` from the JSON result; it is the created collection directory.
After writing the collection, import automatically canonicalizes its request YAML
and pretty-prints valid JSON bodies. The JSON result reports the number of
formatted bodies in `data.formattedJsonBodies`, the detected `data.format`, and the
same `data.counts` as the dry run.

Report every warning to the user. Each one has `code`, `format`, `itemPath`,
`message`, and `docsUrl`, the guide section that explains how to redo it by hand:

| `code` | Meaning |
| --- | --- |
| `unsupported-method`, `unsupported-item` | The item was skipped; no request was created |
| `unsupported-auth` | Auth is `none` or uses a fallback; set it again |
| `unsupported-body` | The body was omitted or is incomplete |
| `unsupported-header`, `unsupported-variable`, `unsupported-setting` | The named values were not carried over |
| `unsupported-example` | Saved responses were not imported |
| `unsupported-description` | Descriptions of parameters, headers, or body fields were not imported; one warning per request |
| `openapi-field-not-converted` | An OpenAPI or Swagger field was omitted or needs review |
| `foreign-script-not-converted` | See [Script compatibility](#script-compatibility) |
| `import-cleanup-failed` | The import succeeded, but temporary files remain |

Messages contain no values from the source, so read the source file when you
recreate a skipped part. Response definitions are not reported.

Request, folder, and collection descriptions are imported as written: OpenAPI and
Swagger operation, tag, and `info` descriptions, and the matching Postman and
Insomnia fields. An OpenAPI `summary` stays the request name. An import into an
existing collection never changes that collection's own description. For OpenAPI
and Swagger, dropped field descriptions use `openapi-field-not-converted` with
`field: "description"`; each parameter
and body is checked with its schema and top-level fields, not nested schemas.
An OpenAPI path item `description` is not imported or reported.

A running API can be imported without saving its document first:

```bash
noodle import http://localhost:8000/openapi.json --output ./collections --json
```

Noodle downloads that one document with a GET request: 30 seconds and 20 MiB at
most, up to five redirects, no HTTPS to HTTP redirect, through the global proxy
settings, with TLS verification. A failed download writes nothing. Custom
headers are not supported; when the document needs them, download it another way
and import the file. Quote URLs that contain `?` or `&`. Errors leave out URL
credentials and the query string, but the command line itself does not, so avoid
putting tokens there.

### Step 4: Verify the output

Inspect the created collection with the automation CLI:

```bash
noodle collection inspect <data.path> --json
```

Its on-disk layout should resemble:

```bash
ls -R <data.path>/
```

Expected structure:
```
<data.path>/
├── settings.yml
├── <resource>/                (one folder per tag/path group)
│   ├── folder.yml
│   ├── <operation>.yml
│   └── ...
├── .environments/
│   └── <env-name>.env
└── ...
```

### Step 5: Review and organize

After import, the collection may need cleanup:
- **Check auth**: Source auth is converted when supported; verify correctness,
  especially after an Insomnia or Swagger import. Root-level `folder.yml` is
  never an effective auth source.
- **Check environments**: Base URL and variables from the spec are extracted to env files. Verify values.
- **Rename folders**: Imported folder names may be tag names or path segments. Adjust `meta.name` for readability.
- **Remove unused requests**: The importer may generate endpoints you don't need. Delete `.yml` files manually.
- **Add `_color` to envs**: Imported environments may not have `_color`. Add it.

### Step 6: Run the evaluate workflow

After import, run the evaluate checks (see [evaluate.md](evaluate.md)) on the imported collection to catch common issues.

## Format-specific notes

OpenAPI 3.0 and 3.1 imports map:
- `info.title` → collection root name
- `servers[].url` → `$base_url` in environment
- `paths` → request `.yml` files, one per operation
- `parameters` → `params` field on requests
- `requestBody` → `body` + `body_type`, including literal JSON and XML examples
- `components.securitySchemes` → `folder.yml` auth override or inline `auth` on requests
- Tags → folder grouping

HTTP `bearer`, `basic`, and `ntlm` security schemes map to their matching Noodle
auth types. NTLM credentials use generated environment-variable placeholders;
declare the password as a secret before running the imported request.
OpenAPI OAuth 2.0 authorization code, client credentials, implicit, and password
flows map to Noodle OAuth 2.0 auth with endpoint URLs, required scopes, and
generated credential placeholders. `openIdConnect` schemes map to exact
discovery-document URLs; Noodle's grant and issuer semantics survive round-trips
through `x-noodle-oauth2-grant-type` and
`x-noodle-oauth2-discovery-url-kind`.
OAuth 1.0a has no OpenAPI 3.0 security-scheme representation and is not imported
from OpenAPI.

Multiple servers in the spec create multiple environments. When importing from a
URL, relative servers such as `/v1` become absolute, and a document without
servers gets its own origin as `base_url` in the default environment. Local
files keep servers as written: a 3.1 file without servers gets a default
environment with an empty `base_url`. Set it before sending a request, for
example:

```bash
noodle environment set base_url http://127.0.0.1:8000 --env default --collection ./collections/inventory
```

For 3.1 JSON bodies, the importer uses a media example, the first usable named
example, a schema example, or an editable template derived from the schema.
Local JSON Pointers resolve within the document. External references require
manual configuration. Inspect `data.warnings` for the operation, field, and
reason, including unsupported security requirements, callbacks, and webhooks.
OpenAPI 3.0 and Swagger 2.0 imports report the same fields.
At least one supported outgoing path operation is required.

Swagger 2.0 imports convert the specification to the same request model,
including JSON and XML request bodies, paths, supported parameters, and
security definitions. Swagger's `host`, `basePath`, and schemes become server
environments. When importing from a URL, a missing `host` or `schemes` comes
from that URL.

## Postman-specific notes

Postman imports map:
- Collection name → collection root name
- Folder hierarchy → noodle folder structure
- Folder auth → the matching nested `folder.yml` override
- Request auth → inline `auth` on requests (omitted when it inherits)
- Collection auth → collection `settings.yml` `auth` (new collections)
- Compatible pre-request events → collection, folder, or request `scripts.pre`
- Compatible request test events → request `tests`; collection/folder test events
  stay unconverted
- Collection variables → environment file
- Raw XML bodies → `body_type: xml` (from the raw language or XML Content-Type)

Only `{{WORD}}` Postman variables are supported. Dynamic generators such as
`{{$randomUUID}}` and dotted or hyphenated placeholders are rejected before
any collection files are written.

Postman collection-level auth becomes collection `settings.yml` `auth` in a new
collection. When importing into an existing collection, Noodle instead copies
the source collection auth, or `type: none` when the source has none, to the
imported top-level folders and requests that would inherit, so imported
requests never send the destination's credentials. Review imported auth before
execution and never copy literal credentials from the export into request YAML;
move them into secret environment variables.

Postman `ntlm`, `awsv4`, `oauth1`, and `oauth2` auth map to Noodle NTLMv2, AWS
SigV4, OAuth 1.0a, and OAuth 2.0. Review signing methods, grant types, endpoint
URLs, token placement, region, service, and optional session tokens. Move every
credential and private key to a secret environment declaration before sending.

Insomnia v4/v5 JSON imports preserve supported workspaces, request groups,
requests, environments, headers, params, JSON and XML body types, and auth,
including NTLM, OAuth 1.0a, and OAuth 2.0. gRPC, WebSocket, and other non-HTTP
requests, unsupported methods, and items in cyclic groups are skipped with a
warning. Only JSON exports with `_type: "export"` are detected. YAML exports with
`type: collection.insomnia.rest/5.0`, the default of recent Insomnia versions, are
not supported; ask the user for a JSON export.

## Export a collection

Use `noodle export` for a collection you want to share in a standard format:

```bash
noodle export <collection-path> --format openapi --output ./openapi.yml --json
noodle export <collection-path> --format postman --output ./postman-bundle --json
```

OpenAPI exports write a 3.0.3 document. Enabled parameters and headers,
request-body examples, folders as tags, supported auth, and enabled nonempty
`base_url` values as servers are included. NTLM and AWS SigV4 are represented
as HTTP security schemes; validate compatibility with the target OpenAPI
consumer. OAuth 2.0 exports as standard flows when its selected grant has explicit
endpoints. Discovery-only auth exports as `openIdConnect` with a normalized
discovery URL and Noodle extensions for the grant and issuer URL kind; partial
endpoint overrides are rejected because OpenAPI cannot represent both sources
faithfully. Client credentials and cached tokens are never exported. OAuth 1.0a
auth is omitted because OpenAPI 3.0 has no matching security-scheme type. Other
environment values and response timeline data are not exported.

Both formats include request, folder, and collection descriptions. Noodle does not
redact them. OpenAPI tags are folder names, so when two folders share a name, the
first description is used.

XML bodies export as literal string examples and preserve explicit XML MIME
types such as `application/soap+xml`.

Postman exports require a new or empty output directory. They create
`collection.postman_collection.json` and one redacted environment file per
Noodle environment. NTLM, AWS SigV4, OAuth 1.0a, and OAuth 2.0 use Postman's
matching auth representations. OAuth configuration is retained, but cached
OAuth 2 tokens and generated OAuth 1 signatures are not exported. Discovery-backed
OAuth 2 auth must provide every endpoint required by its selected grant because
Postman has no discovery field. Literal
request values are retained except that `@/` file paths expand to absolute home
paths, so inspect the bundle for secrets and local path disclosure before
sharing it. Keep the shorthand in source collection files; both formats
require an output path outside the collection. Noodle-specific TLS settings are
not translated to either export format. XML bodies export as Postman raw XML.

## After import

Always suggest the user:
1. Open the collection in noodle TUI to verify visually: `noodle -c <target-dir>`
2. Run a few requests to verify auth and URL substitution work
3. Adjust folder ordering with `seq`
4. Add descriptive display names to folders

## Script compatibility

Source must already use supported Noodle APIs or the supported subset of
ECMAScript globals. The importer uses the existing JavaScript parser, resolves
lexical identifiers, checks direct API members against `SCRIPT_API_CONTRACT`, and
copies accepted source literally. Import never executes scripts or loads their
referenced files/packages. It does not translate `pm.*`, `postman.*`,
`insomnia.*`, plugin `context`, `require()`, or package/module imports.

Insomnia JSON v4/v5 request `preRequestScript` and `afterResponseScript` map to
Noodle pre and post. Workspace/group hooks and standalone test resources are
reported without inventing inheritance. Postman collection/folder test events
are also reported without adding inherited tests. A collection pre script is
saved in the new collection's `settings.yml`. Any import retaining scripts or
tests at collection, folder, or request scope requires a new collection. Current
collection imports and CLI targets that already exist are rejected before writes;
choose a new destination to preserve the imported execution context.

Compatibility is deliberately conservative: syntax errors, unsupported free
globals, indirect/dynamic access, API namespace aliases, reflection, async
source, duplicate Postman phases, disabled events, non-JavaScript event types,
and external/package sources stay unconverted. Some valid Noodle scripts need
manual review. Supported Noodle runtime capabilities are unchanged by this
import policy. A mixed import still preserves script-free requests and other
compatible hooks.

Warnings retain traversal order (Postman collection then depth-first items;
Insomnia export resource order, pre then post), with this safe shape:

```json
{
  "code": "foreign-script-not-converted",
  "format": "postman",
  "itemPath": ["Example", "Folder", "Request"],
  "phase": "prerequest",
  "unsupportedGlobals": ["pm", "require"],
  "reason": "unsupported-globals",
  "message": "Unsupported script globals: pm, require. Script was not converted."
}
```

`reason` is `syntax`, `unsupported-globals`, `unverifiable`, or
`unsupported-placement`. The CLI's JSON envelope carries `data.warnings` when
warnings exist. Human output lists them with links to the migration guide; the TUI
shows them in the import preview and again in a scrollable notification before the
new-collection open confirmation. Warnings contain
no script text or literal argument values. Review locations and rewrite omitted
hooks explicitly before relying on an imported workflow.
