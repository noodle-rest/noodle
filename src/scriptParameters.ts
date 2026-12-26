/** What a parameter means. A field of an options object is "options.name". */
export type ParameterDoc = Readonly<{ name: string; text: string }>

export const docs = (texts: Record<string, string>): readonly ParameterDoc[] =>
  Object.freeze(
    Object.entries(texts).map(([name, text]) => Object.freeze({ name, text })),
  )

const HEADER = "The name of the header, in upper or lower case."
const PARAM = "The name of the query parameter."
const TEXT = "The new text."
const ENCODING = 'The form of the result: "hex" or "base64".'
const NUMBER = "The number to compare with."
const LOG = "Texts or values to show in the Console."

/** By `global.member`, without the generated `random` and `time`. */
export const SCRIPT_PARAMETERS: Readonly<
  Record<string, readonly ParameterDoc[]>
> = {
  "noodle.runRequest": docs({
    id: 'The path of the request in the collection, such as "auth/login".',
  }),
  "noodle.sendRequest": docs({
    "options.url": "The full URL. Variables such as $host are not replaced.",
    "options.method": "Default GET.",
    "options.headers": 'Such as { "Accept": "application/json" }.',
    "options.body": "A text. Use JSON.stringify() for an object.",
    "options.timeout": "In milliseconds. Default 30000.",
  }),
  "noodle.request.headers.get": docs({ name: HEADER }),
  "noodle.request.headers.has": docs({ name: HEADER }),
  "noodle.request.headers.set": docs({ name: HEADER, value: TEXT }),
  "noodle.request.headers.delete": docs({ name: HEADER }),
  "noodle.request.params.get": docs({ name: PARAM }),
  "noodle.request.params.getAll": docs({ name: PARAM }),
  "noodle.request.params.set": docs({ name: PARAM, value: TEXT }),
  "noodle.request.params.append": docs({ name: PARAM, value: TEXT }),
  "noodle.request.params.delete": docs({ name: PARAM }),
  "noodle.request.body.setText": docs({ value: TEXT }),
  "noodle.request.body.setJson": docs({
    value: "An object, a list, or another JSON value.",
  }),
  "noodle.request.auth.setBearer": docs({
    token: 'The token, without "Bearer".',
  }),
  "noodle.request.auth.setBasic": docs({
    username: "The name of the user.",
    password: "The password of the user.",
  }),
  "noodle.request.auth.setApiKey": docs({
    key: "The name of the header or query parameter.",
    value: "The API key.",
    placement: 'Where the key goes: "header" or "query".',
  }),
  "noodle.env.get": docs({ name: "The name of the variable, without $." }),
  "noodle.run.get": docs({ name: "The name of the value, without $." }),
  "noodle.run.set": docs({
    name: "The name of the value. Later requests of the same run use it as $name.",
    value: "A text or another JSON value.",
    "options.persist":
      'Also saves it, in "environment" or as a "secret". A collection run does not save.',
  }),
  "noodle.run.unset": docs({
    name: "The name of the value, without $.",
    "options.persist":
      'Also deletes the saved value, from "environment" or "secret". A collection run does not.',
  }),
  "noodle.crypto.sha256": docs({
    value: "The text to hash.",
    encoding: ENCODING,
  }),
  "noodle.crypto.hmacSha256": docs({
    secret: "The key of the signature.",
    value: "The text to sign.",
    encoding: ENCODING,
  }),
  "noodle.crypto.randomBytes": docs({
    size: "The number of bytes, 0 to 4096.",
    encoding: ENCODING,
  }),
  "console.log": docs({ values: LOG }),
  "console.info": docs({ values: LOG }),
  "console.warn": docs({ values: LOG }),
  "console.error": docs({ values: LOG }),
  "noodle.response.headers.get": docs({ name: HEADER }),
  "noodle.response.headers.has": docs({ name: HEADER }),
  "noodle.cookies.get": docs({ name: "The name of the cookie." }),
  "noodle.cookies.set": docs({
    "input.name": "The name of the cookie.",
    "input.value": "The text of the cookie.",
    "input.path": "Default: the folder of the URL.",
    "input.expires":
      "An ISO date and time with a timezone. Default: the end of the session.",
    "input.secure": "true sends it only over HTTPS.",
    "input.httpOnly": "true marks it as HttpOnly.",
    "input.sameSite": '"strict", "lax", or "none".',
  }),
  "noodle.cookies.delete": docs({ name: "The name of the cookie." }),
  test: docs({
    name: "What the test checks. The results show it.",
    callback: "A function with the checks. It can be async.",
  }),
  expect: docs({ actual: "The value to check." }),
  "expect.toBe": docs({ expected: "The same text, number, or other value." }),
  "expect.toEqual": docs({ expected: "An object, a list, or another value." }),
  "expect.toContain": docs({
    expected: "A part of the text, or an item of the list.",
  }),
  "expect.toMatch": docs({
    expected: "A regular expression, such as /^user-/, or its text.",
  }),
  "expect.toBeGreaterThan": docs({ expected: NUMBER }),
  "expect.toBeGreaterThanOrEqual": docs({ expected: NUMBER }),
  "expect.toBeLessThan": docs({ expected: NUMBER }),
  "expect.toBeLessThanOrEqual": docs({ expected: NUMBER }),
  "expect.toMatchSchema": docs({
    expected: 'A JSON Schema (draft-07), such as { type: "object" }.',
  }),
  "expect.toHaveProperty": docs({
    key: "The name of the property. It is not a path.",
    expected: "The value of the property. Without it, any value passes.",
  }),
  "expect.toHaveLength": docs({ expected: "A whole number from 0." }),
  "expect.toBeTypeOf": docs({
    expected:
      '"string", "number", "boolean", "object", "undefined", "function", "bigint", or "symbol".',
  }),
  "expect.toMatchObject": docs({
    expected: "The properties to check. Others can also be there.",
  }),
}
