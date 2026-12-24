import { describe, expect, it } from "bun:test"
import { isSkippedItem, type ImportResult } from "../../src/converters"
import { insomniaImporter } from "../../src/converters/insomnia"
import { openApiImporter } from "../../src/converters/openapi"
import { postmanImporter } from "../../src/converters/postman"
import { swaggerImporter } from "../../src/converters/swagger"
import type { CollectionItem, Request } from "../../src/schema"

function requests(items: CollectionItem[]): Request[] {
  return items.flatMap((item) =>
    item.type === "request" ? [item.data] : requests(item.data.children),
  )
}

function brief(result: ImportResult) {
  return (result.warnings ?? []).map((warning) => {
    if ("phase" in warning) throw new Error("unexpected script warning")
    const { code, format, itemPath, field, message } = warning
    // Fixtures mark every value that must stay out of messages.
    expect(message).not.toContain("SECRET")
    return `${code} ${format} ${itemPath.join("/")} ${field}`
  })
}

describe("Postman losses", () => {
  const load = (item: object[], root: object = {}) =>
    postmanImporter.import(
      JSON.stringify({
        info: {
          name: "C",
          schema:
            "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
        },
        item,
        ...root,
      }),
    )
  const request = (fields: object, item: object = {}) => ({
    name: "R",
    request: { method: "POST", url: "http://a.test/", ...fields },
    ...item,
  })

  it("skips a request with an unsupported method instead of sending GET", async () => {
    const result = await load([
      { name: "Purge", request: { method: "PURGE", url: "http://a.test/" } },
      { name: "Lower", request: { method: "patch", url: "http://a.test/" } },
      { name: "None", request: { url: "http://a.test/" } },
    ])
    expect(brief(result)).toEqual(["unsupported-method postman C/Purge method"])
    expect(
      requests(result.collection.items).map(({ name, method }) => [
        name,
        method,
      ]),
    ).toEqual([
      ["Lower", "PATCH"],
      ["None", "GET"],
    ])
  })

  it("reports digest auth on requests, folders, and the collection", async () => {
    const auth = {
      type: "digest",
      digest: [{ key: "password", value: "SECRET" }],
    }
    const result = await load(
      [{ name: "F", auth, item: [request({ auth })] }],
      { auth },
    )
    expect(brief(result)).toEqual([
      "unsupported-auth postman C/F auth",
      "unsupported-auth postman C/F/R auth",
      "unsupported-auth postman C auth",
    ])
    expect(requests(result.collection.items)[0]!.auth).toEqual({ type: "none" })
    expect(JSON.stringify(result)).not.toContain("SECRET")
  })

  it("keeps importing when names match built-in object properties", async () => {
    const auth = { type: "constructor", constructor: [] }
    const result = await load([
      request({ auth }),
      { name: "M", request: { method: "constructor", url: "http://a.test/" } },
    ])
    expect(brief(result)).toEqual([
      "unsupported-auth postman C/R auth",
      "unsupported-method postman C/M method",
    ])
  })

  it("finds folder variables after a null item", async () => {
    const result = await load([
      null as never,
      { name: "F", variable: [{ key: "a", value: "b" }], item: [request({})] },
    ])
    expect(brief(result)).toEqual(["unsupported-variable postman C/F variable"])
  })

  it("reports settings lost from supported auth types", async () => {
    const auth = (type: string, ...values: [string, unknown][]) =>
      request({
        auth: { type, [type]: values.map(([key, value]) => ({ key, value })) },
      })
    const result = await load([
      auth("oauth2", ["accessToken", "SECRET"], ["state", ""]),
      auth("oauth2", ["grant_type", "authorization_code_with_pkce"]),
      auth("oauth2", ["grant_type", "device_code"]),
      auth("oauth1", ["signatureMethod", "HMAC-MD5"]),
      auth("oauth2", ["grant_type", "client_credentials"]),
      auth("bearer", ["token", "SECRET"]),
    ])
    expect(result.warnings?.map(({ message }) => message)).toEqual([
      "Auth settings were not imported: accessToken.",
      "PKCE was not turned on. Enable it in the request's Auth tab.",
      "The OAuth 2.0 grant type is unsupported; authorization code was set instead.",
      "The OAuth 1.0 signature method is unsupported; HMAC-SHA1 was set instead.",
    ])
  })

  it("reports GraphQL bodies and imports the request without a body", async () => {
    const result = await load([
      request({ body: { mode: "graphql", graphql: { query: "SECRET" } } }),
    ])
    expect(brief(result)).toEqual(["unsupported-body postman C/R body"])
    const [imported] = requests(result.collection.items)
    expect(imported).toMatchObject({ method: "POST" })
    expect(imported!.body).toBeUndefined()
  })

  it("imports the first of several files and accepts null and empty values", async () => {
    const form = (src: unknown) =>
      request({
        header: [{ key: "X-Null", value: null }],
        url: { raw: "http://a.test/?q", query: [{ key: "q", value: null }] },
        body: { mode: "formdata", formdata: [{ key: "f", type: "file", src }] },
      })
    const result = await load([form(["/one", "/two"]), form([])])
    expect(brief(result)).toEqual(["unsupported-body postman C/R body"])
    const imported = requests(result.collection.items)
    expect(imported.map(({ formData }) => formData![0]!.value)).toEqual([
      "/one",
      "",
    ])
    expect(imported[0]!.headers["X-Null"]!.value).toBe("")
    expect(imported[0]!.params[0]!.value).toBe("")
  })

  it("reports redirect settings that requests would inherit", async () => {
    const result = await load(
      [
        {
          name: "F",
          protocolProfileBehavior: { maxRedirects: 3 },
          item: [
            request(
              {},
              { protocolProfileBehavior: { followRedirects: false } },
            ),
          ],
        },
      ],
      { protocolProfileBehavior: { followRedirects: false } },
    )
    expect(result.warnings?.map(({ message }) => message)).toEqual([
      "Settings were not imported: maxRedirects.",
      "Settings were not imported: followRedirects.",
    ])
    expect(requests(result.collection.items)[0]!.followRedirects).toBe(false)
  })

  it("reports examples, settings, headers, variables, and text bodies", async () => {
    const result = await load(
      [
        {
          name: "F",
          variable: [{ key: "SECRET", value: "SECRET" }],
          protocolProfileBehavior: { strictSSL: false },
          item: [
            request(
              {
                header: [
                  { key: "X", value: "1" },
                  { key: "X", value: "2" },
                ],
                body: {
                  mode: "raw",
                  raw: "SECRET",
                  options: { raw: { language: "text" } },
                },
                certificate: { name: "SECRET" },
              },
              {
                response: [{ name: "SECRET", code: 200 }],
                protocolProfileBehavior: {
                  followRedirects: false,
                  disableBodyPruning: true,
                  SECRET: 1,
                },
              },
            ),
          ],
        },
      ],
      { variable: [{ key: "a", value: "{{b}}/SECRET" }] },
    )
    expect(brief(result)).toEqual([
      "unsupported-variable postman C/F variable",
      "unsupported-setting postman C/F protocolProfileBehavior",
      "unsupported-setting postman C/F/R protocolProfileBehavior",
      "unsupported-setting postman C/F/R certificate",
      "unsupported-example postman C/F/R response",
      "unsupported-header postman C/F/R header",
      "unsupported-body postman C/F/R body",
      "unsupported-variable postman C/a variable",
    ])
  })
})

describe("Insomnia losses", () => {
  const load = (...resources: object[]) =>
    insomniaImporter.import(
      JSON.stringify({
        _type: "export",
        __export_format: 4,
        resources: [
          { _id: "w", _type: "workspace", name: "W" },
          { _id: "jar", _type: "cookie_jar", parentId: "w", cookies: [] },
          { _id: "spec", _type: "api_spec", parentId: "w", contents: "" },
          ...resources,
        ],
      }),
    )
  const request = (fields: object = {}) => ({
    _id: "ok",
    _type: "request",
    parentId: "w",
    name: "Ok",
    url: "http://a.test/",
    ...fields,
  })

  it("skips gRPC, WebSocket, and unsupported-method requests with a warning", async () => {
    const result = await load(
      { _id: "g", _type: "grpc_request", parentId: "w", name: "Rpc" },
      { _id: "s", _type: "websocket_request", parentId: "w", name: "Socket" },
      { _id: "x", _type: "SECRET", parentId: "w", name: "Unknown" },
      request({ _id: "p", name: "Purge", method: "PURGE" }),
      request(),
    )
    expect(brief(result)).toEqual([
      "unsupported-method insomnia W/Purge method",
      "unsupported-item insomnia W/Rpc type",
      "unsupported-item insomnia W/Socket type",
      "unsupported-item insomnia W/Unknown type",
    ])
    expect(requests(result.collection.items).map(({ name }) => name)).toEqual([
      "Ok",
    ])
  })

  it("reports digest auth and imports it as none", async () => {
    const result = await load(
      request({ authentication: { type: "digest", password: "SECRET" } }),
      request({ _id: "n", name: "None", authentication: { type: "none" } }),
    )
    expect(brief(result)).toEqual([
      "unsupported-auth insomnia W/Ok authentication",
    ])
    expect(requests(result.collection.items)[0]!.auth).toEqual({ type: "none" })
    expect(JSON.stringify(result)).not.toContain("SECRET")
  })

  it("reports text bodies that lose their content type", async () => {
    const body = { mimeType: "application/graphql", text: '{"query":"SECRET"}' }
    const headers = [{ name: "content-type", value: "application/json" }]
    const result = await load(
      request({ body }),
      request({ _id: "typed", name: "Typed", body, headers }),
    )
    expect(brief(result)).toEqual(["unsupported-body insomnia W/Ok body"])
    expect(requests(result.collection.items)[0]!.body).toBe(body.text)
  })

  it("keeps importing when names match built-in object properties", async () => {
    const result = await load(
      request({ authentication: { type: "constructor" } }),
      request({ _id: "m", name: "M", method: "constructor" }),
    )
    expect(brief(result)).toEqual([
      "unsupported-auth insomnia W/Ok authentication",
      "unsupported-method insomnia W/M method",
    ])
  })

  it("reports items in cyclic and missing folders", async () => {
    const result = await load(
      { _id: "a", _type: "request_group", parentId: "b", name: "A" },
      { _id: "b", _type: "request_group", parentId: "a", name: "B" },
      request({ _id: "in", name: "Inside", parentId: "a" }),
      request({ _id: "lost", name: "Lost", parentId: "gone" }),
      request(),
    )
    expect(brief(result)).toEqual([
      "unsupported-item insomnia B/A type",
      "unsupported-item insomnia A/B type",
      "unsupported-item insomnia B/A/Inside type",
      "unsupported-item insomnia Lost type",
    ])
    expect(result.collection.items).toHaveLength(1)
  })

  it("reports folder settings, templates, request settings, and stored content", async () => {
    const result = await load(
      {
        _id: "f",
        _type: "request_group",
        parentId: "w",
        name: "F",
        authentication: { type: "bearer", token: "SECRET" },
        headers: [{ name: "X", value: "SECRET" }],
        environment: { SECRET: "SECRET" },
      },
      request({
        parentId: "f",
        url: "http://a.test/{% uuid 'v4' %}/{{ _.a.b }}",
        settingSendCookies: false,
        settingEncodeUrl: true,
        headers: [{ name: "X" }, { name: "X" }],
      }),
      {
        _id: "e",
        _type: "environment",
        parentId: "w",
        name: "E",
        data: { a: "{{ SECRET }}" },
      },
      { _id: "j2", _type: "cookie_jar", parentId: "w", cookies: ["SECRET"] },
    )
    expect(brief(result)).toEqual([
      "unsupported-auth insomnia W/F authentication",
      "unsupported-header insomnia W/F headers",
      "unsupported-variable insomnia W/F environment",
      "unsupported-setting insomnia W/F/Ok settings",
      "unsupported-header insomnia W/F/Ok headers",
      "unsupported-variable insomnia W/F/Ok template",
      "unsupported-item insomnia W/j2 type",
      "unsupported-variable insomnia W/E environment",
    ])
  })
})

describe("OpenAPI 3.0 and Swagger losses", () => {
  const securitySchemes = {
    cookie: { type: "apiKey", in: "cookie", name: "SECRET" },
    bearer: { type: "http", scheme: "bearer" },
    basic: { type: "http", scheme: "basic" },
  }
  const json = (media: object) => ({
    requestBody: { content: { "application/json": media } },
  })
  const openapi = (operation: object, item: object = {}) =>
    openApiImporter.import(
      JSON.stringify({
        openapi: "3.0.3",
        info: { title: "T" },
        servers: [{ url: "http://a.test" }],
        paths: { "/p": { post: operation, ...item } },
        components: { securitySchemes },
      }),
    )

  it("reports callbacks, cookie API keys, and TRACE without changing the request", () => {
    const plain = openapi({ security: [] })
    const lossy = openapi(
      {
        security: [{ cookie: [] }],
        callbacks: { done: { SECRET: {} } },
      },
      { trace: {} },
    )
    expect(brief(plain)).toEqual([])
    expect(brief(lossy)).toEqual([
      "openapi-field-not-converted openapi TRACE /p method",
      "openapi-field-not-converted openapi POST /p callbacks",
      "openapi-field-not-converted openapi POST /p security",
    ])
    expect(lossy.collection).toEqual(plain.collection)
    expect(lossy.environments).toEqual(plain.environments)
  })

  it("keeps the 3.0 choice of auth when several schemes are required", () => {
    const result = openapi({ security: [{ bearer: [], basic: [] }] })
    expect(brief(result)).toEqual([
      "openapi-field-not-converted openapi POST /p security",
    ])
    expect(requests(result.collection.items)[0]!.auth).toEqual({
      type: "bearer",
      token: "$token",
    })
  })

  it("reports unused body examples, external references, and object parameters", () => {
    const example = openapi(
      json({
        example: { a: "SECRET" },
        schema: { properties: { a: { type: "string" } } },
      }),
    )
    expect(brief(example)).toHaveLength(1)
    expect(requests(example.collection.items)[0]!.body).toBe('{"a":"$a"}')
    for (const operation of [
      json({ schema: { $ref: "./SECRET" } }),
      json({ schema: { allOf: [{ type: "object" }] } }),
      { requestBody: { $ref: "./SECRET" } },
      {
        parameters: [{ name: "l", in: "query", schema: { $ref: "./SECRET" } }],
      },
      { parameters: [{ $ref: "./SECRET" }] },
      { parameters: [{ name: "o", in: "query", example: { a: 1 } }] },
      { parameters: [{ name: "o", in: "query", example: [{ a: 1 }] }] },
    ])
      expect(brief(openapi(operation))).toHaveLength(1)
  })

  it("does not warn about an XML example that was imported", () => {
    const result = openapi(
      json({ "x-noodle-body-type": "xml", example: "<root/>" }),
    )
    expect(brief(result)).toEqual([])
    expect(requests(result.collection.items)[0]!.body).toBe("<root/>")
  })

  it("counts a path as skipped only when no operation was imported", () => {
    const skipped = (item: object) =>
      openApiImporter
        .import(
          JSON.stringify({
            openapi: "3.0.3",
            info: { title: "T" },
            paths: { "/ok": { get: {} }, "/p": { $ref: "./SECRET", ...item } },
          }),
        )
        .warnings?.map(isSkippedItem)
    expect(skipped({})).toEqual([true])
    expect(skipped({ get: {} })).toEqual([false])
  })

  it("keeps usable fields beside an unresolved 3.0 reference", () => {
    const result = openapi({
      parameters: [{ $ref: "./SECRET", name: "f", in: "query" }],
    })
    expect(brief(result)).toHaveLength(1)
    expect(requests(result.collection.items)[0]!.params).toMatchObject([
      { name: "f" },
    ])
  })

  it("labels Swagger warnings and reports bodies and schemes it cannot map", () => {
    const load = (operation: object) =>
      swaggerImporter.import(
        JSON.stringify({
          swagger: "2.0",
          info: { title: "S" },
          host: "a.test",
          paths: { "/p": { post: operation } },
          securityDefinitions: { oauth: { type: "oauth2", flow: "implicit" } },
        }),
      )
    const plain = load({ security: [] })
    const lossy = load({
      security: [{ oauth: [] }],
      schemes: ["ws"],
      parameters: [{ in: "body", name: "b", schema: { type: "object" } }],
    })
    expect(brief(plain)).toEqual([])
    expect(brief(lossy)).toEqual([
      "openapi-field-not-converted swagger POST /p servers",
      "openapi-field-not-converted swagger POST /p requestBody",
      "openapi-field-not-converted swagger POST /p security",
    ])
    expect(lossy.collection).toEqual(plain.collection)
  })
})
