import { ASSERTION_OPERATORS } from "../../assertions"
import { defaultOAuth1Auth, defaultOAuth2Auth } from "../../auth/defaults"
import { OAUTH1_FIELDS, OAUTH2_FIELDS, OAUTH2_GRANTS } from "../../lang/auth"
import { FOLDER_FIELDS } from "../../lang/folder"
import {
  ASSERT_FIELDS,
  BODY_TYPES,
  CAPTURE_FIELDS,
  METHODS,
  REQUEST_FIELDS,
} from "../../lang/parse"
import type { Auth } from "../../schema"
import { getAuthRows, type AuthFieldDef } from "../authRows"
import type { YamlFileKind } from "./yamlValidation"

/** What a field of a request or folder file can hold, for completion. */
export interface YamlField {
  text?: string
  /** The only values that it accepts. */
  values?: readonly string[]
  /** What its text stands for. A path can depend on another field, which must be "file". */
  is?: "path" | "script" | "expression"
  isFileWhen?: string
  /** The fields inside. */
  fields?: YamlFields
  /** The same, for auth: they depend on its `type`. */
  byType?: Record<string, YamlFields>
  /** A list, and the fields of each item. */
  list?: true | YamlFields
  /** The fields inside each name, when the names are free. */
  entries?: YamlFields
  /** Whether it accepts $variables, and also $random and $time. */
  variables?: "names" | "generated"
}
export type YamlFields = Record<string, YamlField>

const BOOLEAN = ["true", "false"]
const enabled: YamlField = {
  text: "Whether it is used. Without it, it is.",
  values: BOOLEAN,
}
const name: YamlField = { text: "The name." }
const value: YamlField = { text: "The value." }

const fromRow = ({ description, items, kind }: AuthFieldDef): YamlField => ({
  text: description,
  values: kind === "boolean" ? BOOLEAN : items?.map(({ id }) => id),
})

/** The rows of the auth editors explain the fields. Some show only for some settings, so there can be several `auths`. */
function authFields(auths: Auth[], names?: readonly string[]): YamlFields {
  const rows = new Map<string, YamlField>()
  for (const row of auths.flatMap(getAuthRows))
    if (!rows.has(row.field)) rows.set(row.field, fromRow(row))
  return Object.fromEntries(
    (names ?? ["type", ...rows.keys()]).map((name) => [
      name,
      rows.get(name) ?? {},
    ]),
  )
}

const parameters = (placement: string[]): YamlField => ({
  list: {
    name,
    value,
    enabled,
    placement: { text: "Where the parameter goes.", values: placement },
  },
})

const AUTH: Record<Auth["type"], YamlFields> = {
  inherit: { type: {} },
  none: { type: {} },
  bearer: authFields([{ type: "bearer", token: "" }]),
  basic: authFields([{ type: "basic", user: "", pass: "" }]),
  api_key: authFields([
    { type: "api_key", key: "", value: "", placement: "header" },
  ]),
  ntlm: authFields([
    { type: "ntlm", username: "", password: "", domain: "", workstation: "" },
  ]),
  aws_sigv4: authFields([
    {
      type: "aws_sigv4",
      access_key: "",
      secret_key: "",
      region: "",
      service: "",
    },
  ]),
  oauth1: authFields(
    [{ ...defaultOAuth1Auth(), signature_method: "RSA-SHA256" }],
    OAUTH1_FIELDS,
  ),
  oauth2: {
    ...authFields(
      OAUTH2_GRANTS.flatMap((grant_type) =>
        (["client_secret", "client_assertion"] as const).map(
          (client_authentication): Auth => ({
            ...defaultOAuth2Auth(),
            grant_type,
            client_authentication,
            pkce: true,
          }),
        ),
      ),
      OAUTH2_FIELDS,
    ),
    additional_parameters: {
      text: "More parameters for the requests to the provider.",
      fields: {
        authorization: parameters(["query"]),
        token: parameters(["body", "header", "query"]),
        refresh: parameters(["body", "header", "query"]),
      },
    },
  },
}
const AUTH_TYPE: YamlField = {
  text: "How the request authenticates.",
  values: Object.keys(AUTH),
}
for (const fields of Object.values(AUTH)) fields.type = AUTH_TYPE
AUTH.oauth1.private_key!.isFileWhen = "private_key_type"
AUTH.oauth2.client_assertion_key!.isFileWhen = "client_assertion_key_type"

const SHARED = {
  description: { text: "The documentation, in Markdown." },
  tags: {
    text: "Names that select requests for a run of the collection.",
    list: true,
  },
  headers: {
    text: "The headers by name, as a text or with value and enabled.",
    entries: { value, enabled },
    variables: "names",
  },
  auth: {
    text: "Without it, the auth of the folder or collection applies.",
    byType: AUTH,
    variables: "names",
  },
  scripts: {
    text: "JavaScript that runs around the request.",
    fields: {
      pre: {
        text: "Runs before the request: code, or a file like ./scripts/pre.js.",
        is: "script",
      },
      post: {
        text: "Runs after the response: code, or a file like ./scripts/post.js.",
        is: "script",
      },
    },
  },
  tests: {
    text: "Tests of the response: code, or a file like ./scripts/tests.js.",
    is: "script",
  },
} satisfies YamlFields

const REQUEST: Record<(typeof REQUEST_FIELDS)[number], YamlField> = {
  name: { text: "The name in the sidebar." },
  seq: { text: "The place among the requests of its folder." },
  method: { text: "The HTTP method.", values: METHODS },
  url: {
    text: "The address, without its query parameters.",
    variables: "names",
  },
  params: {
    text: "The query parameters.",
    list: { name, value, enabled },
    entries: { value, enabled },
    variables: "names",
  },
  path_params: {
    text: "The values for the parts of the URL like :id.",
    list: { name, value },
    entries: { value },
    variables: "names",
  },
  headers: SHARED.headers,
  body_type: { text: "What the body contains.", values: BODY_TYPES },
  body: { text: "The text of the body.", variables: "generated" },
  form_data: {
    text: "The fields of a multipart or urlencoded body.",
    list: {
      name,
      value: {
        text: "The text, or the path of a file.",
        isFileWhen: "type",
      },
      enabled,
      type: { text: "What the value is.", values: ["text", "file"] },
    },
    variables: "generated",
  },
  file_path: {
    text: "The file of a binary body. @/ is the home folder.",
    is: "path",
    variables: "names",
  },
  auth: SHARED.auth,
  assert: {
    text: "Checks of the response.",
    list: {
      expression: {
        text: "The part of the response, like status or body.id.",
        is: "expression",
      },
      operator: { text: "How to compare it.", values: ASSERTION_OPERATORS },
      value: { text: "What to compare it with." },
      enabled,
    } satisfies Record<(typeof ASSERT_FIELDS)[number], YamlField>,
    variables: "names",
  },
  capture: {
    text: "Variables that take a part of the response, by name.",
    entries: {
      value: {
        text: "The part of the response, like body.token.",
        is: "expression",
      },
      persist: {
        text: "Where to keep it after the run.",
        values: ["secret", "environment"],
      },
      enabled,
    } satisfies Record<(typeof CAPTURE_FIELDS)[number], YamlField>,
  },
  scripts: SHARED.scripts,
  tests: SHARED.tests,
  description: SHARED.description,
  tags: SHARED.tags,
  timeout: { text: "Milliseconds to wait for the response; 0 has no limit." },
  followRedirects: { text: "Whether to follow redirects.", values: BOOLEAN },
  maxRedirects: { text: "How many redirects to follow." },
  sendCookies: {
    text: "Whether to send the cookies of the collection.",
    values: BOOLEAN,
  },
  tls: {
    text: "The security of the connection.",
    fields: {
      verify: {
        text: "Whether to check the certificate of the server.",
        values: BOOLEAN,
      },
    },
  },
}

const FOLDER: Record<(typeof FOLDER_FIELDS)[number], YamlField> = {
  meta: {
    text: "The name and the place of the folder.",
    fields: {
      name: { text: "The name in the sidebar." },
      seq: { text: "The place among its neighbors." },
    },
  },
  ...SHARED,
}

export const YAML_FIELDS: Record<YamlFileKind, YamlFields> = {
  request: REQUEST,
  folder: FOLDER,
}
