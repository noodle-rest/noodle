// Generated from SCRIPT_API_CONTRACT. Run bun scripts/generate-script-api.ts.
// The noodle global includes all phases; external editors cannot infer a file's execution phase.
// Runtime phase checks remain authoritative. For phase-specific member checking, use a typed alias:
// /** @type {NoodleScript.Post} */ const post = noodle;
// Use NoodleScript.Pre or NoodleScript.Tests for other phases; test/expect globals are tests-only.
declare namespace NoodleScript {
type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS";
type Encoding = "hex" | "base64";
interface CookieInput { name: string; value: string; path?: string; expires?: string; secure?: boolean; httpOnly?: boolean; sameSite?: "strict" | "lax" | "none" }
interface DirectRequest { url: string; method?: Method; headers?: Record<string, string>; body?: string; timeout?: number }


interface ScriptResponse {
/** Response metadata. @phases post, tests */
readonly status: number;
/** Response metadata. @phases post, tests */
readonly statusText: string;
/** Response metadata. @phases post, tests */
readonly timeMs: number;
/** Response headers. @phases post, tests */
readonly headers: {
/** Read a case-insensitive header. @phases post, tests */
get(name: string): string | null;
/** Test a case-insensitive header. @phases post, tests */
has(name: string): boolean;
};
/** Read bounded response text. @phases post, tests */
text(): string;
/** Parse and cache response JSON in the sandbox. @phases post, tests */
json(): JsonValue;
readonly execution?: JsonValue;
}
interface Matchers {
/** Negate the matcher. @phases tests */
readonly not: Matchers;
/**
 * Passes when the value is exactly the expected one. @phases tests
 * @param expected The same text, number, or other value.
 */
toBe(expected?: unknown): void;
/**
 * Passes when both values have the same content. @phases tests
 * @param expected An object, a list, or another value.
 */
toEqual(expected: unknown): void;
/** Passes unless the value is false, 0, empty text, or missing. @phases tests */
toBeTruthy(): void;
/** Passes when the value is false, 0, empty text, or missing. @phases tests */
toBeFalsy(): void;
/** Passes when the value is not undefined. @phases tests */
toBeDefined(): void;
/** Passes when the value is null. @phases tests */
toBeNull(): void;
/**
 * Passes when a text or list contains the expected value. @phases tests
 * @param expected A part of the text, or an item of the list.
 */
toContain(expected: unknown): void;
/**
 * Passes when a text matches the pattern. @phases tests
 * @param expected A regular expression, such as /^user-/, or its text.
 */
toMatch(expected: string | RegExp): void;
/**
 * Passes when the number is greater than the expected one. @phases tests
 * @param expected The number to compare with.
 */
toBeGreaterThan(expected: number): void;
/**
 * Passes when the number is the expected one or greater. @phases tests
 * @param expected The number to compare with.
 */
toBeGreaterThanOrEqual(expected: number): void;
/**
 * Passes when the number is less than the expected one. @phases tests
 * @param expected The number to compare with.
 */
toBeLessThan(expected: number): void;
/**
 * Passes when the number is the expected one or less. @phases tests
 * @param expected The number to compare with.
 */
toBeLessThanOrEqual(expected: number): void;
/**
 * Passes when the value is valid for a JSON Schema. @phases tests
 * @param expected A JSON Schema (draft-07), such as { type: "object" }.
 */
toMatchSchema(expected: boolean | Record<string, JsonValue>): void;
/**
 * Passes when an object has the property, with the expected value if given. @phases tests
 * @param key The name of the property. It is not a path.
 * @param expected The value of the property. Without it, any value passes.
 */
toHaveProperty(key: string, expected?: unknown): void;
/**
 * Passes when a text or list has the expected length. @phases tests
 * @param expected A whole number from 0.
 */
toHaveLength(expected: number): void;
/**
 * Passes when typeof the value is the expected name. @phases tests
 * @param expected "string", "number", "boolean", "object", "undefined", "function", "bigint", or "symbol".
 */
toBeTypeOf(expected: "undefined" | "object" | "boolean" | "number" | "bigint" | "string" | "symbol" | "function"): void;
/**
 * Passes when an object contains the expected properties. @phases tests
 * @param expected The properties to check. Others can also be there.
 */
toMatchObject(expected: Record<string, JsonValue>): void;
}
interface Api {
/** Read-only original dataset row and iteration position. @phases pre, post, tests */
readonly iteration: { index: number; count: number; data: object } | null;
/**
 * Run a saved request in the current collection. @phases pre, post
 * @param id The path of the request in the collection, such as "auth/login".
 */
runRequest(id: string): Promise<ScriptResponse>;
/**
 * Send a literal HTTP request. @phases pre, post
 * @param options.url The full URL. Variables such as $host are not replaced.
 * @param options.method Default GET.
 * @param options.headers Such as { "Accept": "application/json" }.
 * @param options.body A text. Use JSON.stringify() for an object.
 * @param options.timeout In milliseconds. Default 30000.
 */
sendRequest(options: DirectRequest): Promise<ScriptResponse>;
/** Bounded English test-data generators. @phases pre, post, tests */
readonly random: {
/** Generate a UUID v4 for test data. @phases pre, post, tests */
uuid(): string;
/**
 * Generate id test data. @phases pre, post, tests
 * @param options.length The number of characters, 1 to 4096. Default 12.
 * @example noodle.random.id({"length":12})
 */
id(options?: { length?: number }): string;
/**
 * Generate nano id test data. @phases pre, post, tests
 * @param options.length The number of characters, 1 to 4096. Default 21.
 * @example noodle.random.nanoId({"length":12})
 */
nanoId(options?: { length?: number }): string;
/**
 * Generate an integer between min and max, inclusive (default 0 to 1000). @phases pre, post, tests
 * @param options.min The smallest value. Default 0.
 * @param options.max The largest value. Default 1000.
 * @example noodle.random.number({"min":18,"max":80})
 */
number(options?: { min?: number; max?: number }): number;
/**
 * Generate float test data. @phases pre, post, tests
 * @param options.min The smallest value. Default 0.
 * @param options.max The largest value. Default 1.
 * @param options.fractionDigits Digits after the point, 0 to 15. Default: not rounded.
 * @example noodle.random.float({"min":0,"max":1,"fractionDigits":2})
 */
float(options?: { min?: number; max?: number; fractionDigits?: number }): number;
/** Generate boolean test data. @phases pre, post, tests */
boolean(): boolean;
/**
 * Generate alpha numeric test data. @phases pre, post, tests
 * @param options.length The number of characters, 1 to 4096. Default 1.
 * @example noodle.random.alphaNumeric({"length":12})
 */
alphaNumeric(options?: { length?: number }): string;
/** Generate abbreviation test data. @phases pre, post, tests */
abbreviation(): string;
/** Generate name test data. @phases pre, post, tests */
name(): string;
/** Generate first name test data. @phases pre, post, tests */
firstName(): string;
/** Generate last name test data. @phases pre, post, tests */
lastName(): string;
/** Generate name prefix test data. @phases pre, post, tests */
namePrefix(): string;
/** Generate name suffix test data. @phases pre, post, tests */
nameSuffix(): string;
/** Generate email test data. @phases pre, post, tests */
email(): string;
/** Generate example email test data. @phases pre, post, tests */
exampleEmail(): string;
/** Generate username test data. @phases pre, post, tests */
username(): string;
/**
 * Generate an alphanumeric test password (default 15 characters). Not cryptographically secure. @phases pre, post, tests
 * @param options.length The number of characters, 1 to 4096. Default 15.
 * @example noodle.random.password({"length":12})
 */
password(options?: { length?: number }): string;
/** Generate phone test data. @phases pre, post, tests */
phone(): string;
/** Generate phone with extension test data. @phases pre, post, tests */
phoneWithExtension(): string;
/** Generate address test data. @phases pre, post, tests */
address(): string;
/** Generate street name test data. @phases pre, post, tests */
streetName(): string;
/** Generate city test data. @phases pre, post, tests */
city(): string;
/** Generate country test data. @phases pre, post, tests */
country(): string;
/** Generate country code test data. @phases pre, post, tests */
countryCode(): string;
/** Generate latitude test data. @phases pre, post, tests */
latitude(): number;
/** Generate longitude test data. @phases pre, post, tests */
longitude(): number;
/** Generate ipv4 test data. @phases pre, post, tests */
ipv4(): string;
/** Generate ipv6 test data. @phases pre, post, tests */
ipv6(): string;
/** Generate mac address test data. @phases pre, post, tests */
macAddress(): string;
/** Generate url test data. @phases pre, post, tests */
url(): string;
/** Generate domain name test data. @phases pre, post, tests */
domainName(): string;
/** Generate domain suffix test data. @phases pre, post, tests */
domainSuffix(): string;
/** Generate domain word test data. @phases pre, post, tests */
domainWord(): string;
/** Generate user agent test data. @phases pre, post, tests */
userAgent(): string;
/** Generate protocol test data. @phases pre, post, tests */
protocol(): string;
/** Generate locale test data. @phases pre, post, tests */
locale(): string;
/** Generate semver test data. @phases pre, post, tests */
semver(): string;
/**
 * Generate date past test data. @phases pre, post, tests
 * @param options.years How many years back at most, 1 to 100. Default 1.
 * @param options.refDate Where to count from, an ISO date and time with a timezone. Default now.
 * @example noodle.random.datePast({"years":1})
 */
datePast(options?: { years?: number; refDate?: string }): string;
/**
 * Generate date future test data. @phases pre, post, tests
 * @param options.years How many years ahead at most, 1 to 100. Default 1.
 * @param options.refDate Where to count from, an ISO date and time with a timezone. Default now.
 * @example noodle.random.dateFuture({"years":1})
 */
dateFuture(options?: { years?: number; refDate?: string }): string;
/**
 * Generate date recent test data. @phases pre, post, tests
 * @param options.days How many days back at most, 1 to 36500. Default 1.
 * @param options.refDate Where to count from, an ISO date and time with a timezone. Default now.
 * @example noodle.random.dateRecent({"days":7})
 */
dateRecent(options?: { days?: number; refDate?: string }): string;
/** Generate weekday test data. @phases pre, post, tests */
weekday(): string;
/** Generate month test data. @phases pre, post, tests */
month(): string;
/** Generate timestamp test data. @phases pre, post, tests */
timestamp(): number;
/** Generate iso timestamp test data. @phases pre, post, tests */
isoTimestamp(): string;
/** Generate color test data. @phases pre, post, tests */
color(): string;
/** Generate hex color test data. @phases pre, post, tests */
hexColor(): string;
/** Generate word test data. @phases pre, post, tests */
word(): string;
/**
 * Generate words test data. @phases pre, post, tests
 * @param options.count The number of words, 1 to 100. Default 1 to 3.
 * @example noodle.random.words({"count":3})
 */
words(options?: { count?: number }): string;
/** Generate noun test data. @phases pre, post, tests */
noun(): string;
/** Generate verb test data. @phases pre, post, tests */
verb(): string;
/** Generate ing verb test data. @phases pre, post, tests */
ingVerb(): string;
/** Generate adjective test data. @phases pre, post, tests */
adjective(): string;
/** Generate phrase test data. @phases pre, post, tests */
phrase(): string;
/** Generate lorem word test data. @phases pre, post, tests */
loremWord(): string;
/**
 * Generate lorem words test data. @phases pre, post, tests
 * @param options.count The number of words, 1 to 100. Default 3.
 * @example noodle.random.loremWords({"count":3})
 */
loremWords(options?: { count?: number }): string;
/**
 * Generate lorem sentence test data. @phases pre, post, tests
 * @param options.count The number of words, 1 to 100. Default 3 to 10.
 * @example noodle.random.loremSentence({"count":3})
 */
loremSentence(options?: { count?: number }): string;
/**
 * Generate lorem sentences test data. @phases pre, post, tests
 * @param options.count The number of sentences, 1 to 100. Default 2 to 6.
 * @example noodle.random.loremSentences({"count":3})
 */
loremSentences(options?: { count?: number }): string;
/**
 * Generate lorem paragraph test data. @phases pre, post, tests
 * @param options.count The number of sentences, 1 to 100. Default 3.
 * @example noodle.random.loremParagraph({"count":3})
 */
loremParagraph(options?: { count?: number }): string;
/**
 * Generate lorem paragraphs test data. @phases pre, post, tests
 * @param options.count The number of paragraphs, 1 to 100. Default 3.
 * @example noodle.random.loremParagraphs({"count":3})
 */
loremParagraphs(options?: { count?: number }): string;
/** Generate lorem text test data. @phases pre, post, tests */
loremText(): string;
/**
 * Generate lorem slug test data. @phases pre, post, tests
 * @param options.count The number of words, 1 to 100. Default 3.
 * @example noodle.random.loremSlug({"count":3})
 */
loremSlug(options?: { count?: number }): string;
/**
 * Generate lorem lines test data. @phases pre, post, tests
 * @param options.count The number of lines, 1 to 100. Default 1 to 5.
 * @example noodle.random.loremLines({"count":3})
 */
loremLines(options?: { count?: number }): string;
/** Generate company name test data. @phases pre, post, tests */
companyName(): string;
/** Generate company suffix test data. @phases pre, post, tests */
companySuffix(): string;
/** Generate business phrase test data. @phases pre, post, tests */
businessPhrase(): string;
/** Generate business adjective test data. @phases pre, post, tests */
businessAdjective(): string;
/** Generate business buzzword test data. @phases pre, post, tests */
businessBuzzword(): string;
/** Generate business noun test data. @phases pre, post, tests */
businessNoun(): string;
/** Generate catch phrase test data. @phases pre, post, tests */
catchPhrase(): string;
/** Generate catch phrase adjective test data. @phases pre, post, tests */
catchPhraseAdjective(): string;
/** Generate catch phrase descriptor test data. @phases pre, post, tests */
catchPhraseDescriptor(): string;
/** Generate catch phrase noun test data. @phases pre, post, tests */
catchPhraseNoun(): string;
/** Generate job title test data. @phases pre, post, tests */
jobTitle(): string;
/** Generate job area test data. @phases pre, post, tests */
jobArea(): string;
/** Generate job descriptor test data. @phases pre, post, tests */
jobDescriptor(): string;
/** Generate job type test data. @phases pre, post, tests */
jobType(): string;
/** Generate product test data. @phases pre, post, tests */
product(): string;
/** Generate product name test data. @phases pre, post, tests */
productName(): string;
/** Generate product adjective test data. @phases pre, post, tests */
productAdjective(): string;
/** Generate product material test data. @phases pre, post, tests */
productMaterial(): string;
/** Generate department test data. @phases pre, post, tests */
department(): string;
/**
 * Generate price test data. @phases pre, post, tests
 * @param options.min The smallest value. Default 0.
 * @param options.max The largest value. Default 1000.
 * @param options.fractionDigits Digits after the point, 0 to 15. Default 2.
 * @example noodle.random.price({"min":1,"max":100,"fractionDigits":2})
 */
price(options?: { min?: number; max?: number; fractionDigits?: number }): string;
/**
 * Generate bank account test data. @phases pre, post, tests
 * @param options.length The number of characters, 1 to 4096. Default 8.
 * @example noodle.random.bankAccount({"length":12})
 */
bankAccount(options?: { length?: number }): string;
/** Generate bank account name test data. @phases pre, post, tests */
bankAccountName(): string;
/** Generate credit card mask test data. @phases pre, post, tests */
creditCardMask(): string;
/** Generate bic test data. @phases pre, post, tests */
bic(): string;
/** Generate iban test data. @phases pre, post, tests */
iban(): string;
/** Generate transaction type test data. @phases pre, post, tests */
transactionType(): string;
/** Generate currency code test data. @phases pre, post, tests */
currencyCode(): string;
/** Generate currency name test data. @phases pre, post, tests */
currencyName(): string;
/** Generate currency symbol test data. @phases pre, post, tests */
currencySymbol(): string;
/** Generate bitcoin address test data. @phases pre, post, tests */
bitcoinAddress(): string;
/** Generate database column test data. @phases pre, post, tests */
databaseColumn(): string;
/** Generate database type test data. @phases pre, post, tests */
databaseType(): string;
/** Generate database collation test data. @phases pre, post, tests */
databaseCollation(): string;
/** Generate database engine test data. @phases pre, post, tests */
databaseEngine(): string;
/** Generate file name test data. @phases pre, post, tests */
fileName(): string;
/** Generate file extension test data. @phases pre, post, tests */
fileExtension(): string;
/** Generate file type test data. @phases pre, post, tests */
fileType(): string;
/** Generate common file name test data. @phases pre, post, tests */
commonFileName(): string;
/** Generate common file extension test data. @phases pre, post, tests */
commonFileExtension(): string;
/** Generate common file type test data. @phases pre, post, tests */
commonFileType(): string;
/** Generate file path test data. @phases pre, post, tests */
filePath(): string;
/** Generate directory path test data. @phases pre, post, tests */
directoryPath(): string;
/** Generate mime type test data. @phases pre, post, tests */
mimeType(): string;
/** Generate avatar url test data. @phases pre, post, tests */
avatarUrl(): string;
/**
 * Generate image url test data. @phases pre, post, tests
 * @param options.width In pixels, 1 to 4096. Default 640.
 * @param options.height In pixels, 1 to 4096. Default 480.
 * @example noodle.random.imageUrl({"width":640,"height":480})
 */
imageUrl(options?: { width?: number; height?: number }): string;
/**
 * Generate image data uri test data. @phases pre, post, tests
 * @param options.width In pixels, 1 to 4096. Default 640.
 * @param options.height In pixels, 1 to 4096. Default 480.
 * @example noodle.random.imageDataUri({"width":640,"height":480})
 */
imageDataUri(options?: { width?: number; height?: number }): string;
/**
 * Reset this script's test-data sequence. @phases pre, post, tests
 * @param value A whole number, 0 to 4294967295. The same number gives the same values again, except dates that depend on the current time.
 * @example noodle.random.seed(42)
 */
seed(value: number): void;
/**
 * Choose a copied JSON value from a non-empty array. @phases pre, post, tests
 * @param values The list to choose from, 1 to 1000 values.
 * @example noodle.random.pick(["admin","user"])
 */
pick(values: JsonValue[]): JsonValue;
};
/** Date and elapsed-time helpers. @phases pre, post, tests */
readonly time: {
/** Current Unix milliseconds. @phases pre, post, tests */
now(): number;
/**
 * Unix seconds, rounded down; defaults to now. @phases pre, post, tests
 * @param value Unix milliseconds, or an ISO date such as "2026-01-01". Default now.
 * @example noodle.time.unix()
 */
unix(value?: number | string): number;
/**
 * Convert Unix seconds to milliseconds. @phases pre, post, tests
 * @param seconds Seconds since 1970.
 * @example noodle.time.fromUnix(1767225600)
 */
fromUnix(seconds: number): number;
/**
 * Parse an ISO date or timezone-bearing timestamp. @phases pre, post, tests
 * @param text Such as "2026-01-01" or "2026-01-01T09:30:00Z".
 * @example noodle.time.parse("2026-01-01")
 */
parse(text: string): number;
/**
 * UTC ISO timestamp; defaults to now. @phases pre, post, tests
 * @param value Unix milliseconds, or an ISO date such as "2026-01-01". Default now.
 * @example noodle.time.iso()
 */
iso(value?: number | string): string;
/**
 * Format a timestamp in UTC or a named IANA timezone. @phases pre, post, tests
 * @param value Unix milliseconds, or an ISO date such as "2026-01-01".
 * @param pattern YYYY, MM, DD, HH, mm, ss, SSS, and Z or ZZ for the offset. Other letters go in brackets: [at].
 * @param options.timeZone Such as "Europe/Madrid". Default UTC.
 * @example noodle.time.format("2026-01-01", "YYYY-MM-DD")
 */
format(value: number | string, pattern: string, options?: { timeZone?: string }): string;
/**
 * Add an elapsed duration, returning milliseconds. @phases pre, post, tests
 * @param value Unix milliseconds, or an ISO date such as "2026-01-01".
 * @param amount How many units. It can be negative.
 * @param unit "milliseconds", "seconds", "minutes", "hours", "days", or "weeks".
 * @example noodle.time.add("2026-01-01", 1, "days")
 */
add(value: number | string, amount: number, unit: string): number;
/**
 * Subtract an elapsed duration, returning milliseconds. @phases pre, post, tests
 * @param value Unix milliseconds, or an ISO date such as "2026-01-01".
 * @param amount How many units. It can be negative.
 * @param unit "milliseconds", "seconds", "minutes", "hours", "days", or "weeks".
 * @example noodle.time.subtract("2026-01-01", 1, "days")
 */
subtract(value: number | string, amount: number, unit: string): number;
/**
 * Signed elapsed difference a - b; defaults to milliseconds. @phases pre, post, tests
 * @param a Unix milliseconds, or an ISO date such as "2026-01-01".
 * @param b The time to subtract from a.
 * @param unit "milliseconds", "seconds", "minutes", "hours", "days", or "weeks". Default milliseconds.
 * @example noodle.time.diff("2026-01-02", "2026-01-01", "days")
 */
diff(a: number | string, b: number | string, unit?: string): number;
};
/** Prepared request. @phases pre, post, tests */
readonly request: {
/** Request URL. @phases pre, post, tests */
url: string;
/** HTTP method. @phases pre, post, tests */
method: Method;
/** Request headers. @phases pre, post, tests */
readonly headers: {
/**
 * Read the first matching header. @phases pre, post, tests
 * @param name The name of the header, in upper or lower case.
 */
get(name: string): string | null;
/**
 * Test for a matching header. @phases pre, post, tests
 * @param name The name of the header, in upper or lower case.
 */
has(name: string): boolean;
/**
 * Set one header. @phases pre
 * @param name The name of the header, in upper or lower case.
 * @param value The new text.
 */
set(name: string, value: string): void;
/**
 * Delete matching headers. @phases pre
 * @param name The name of the header, in upper or lower case.
 */
delete(name: string): void;
};
/** Enabled query parameters. @phases pre, post, tests */
readonly params: {
/**
 * Read the first enabled parameter. @phases pre, post, tests
 * @param name The name of the query parameter.
 */
get(name: string): string | null;
/**
 * Read enabled parameters. @phases pre, post, tests
 * @param name The name of the query parameter.
 */
getAll(name: string): string[];
/**
 * Replace enabled parameters. @phases pre
 * @param name The name of the query parameter.
 * @param value The new text.
 */
set(name: string, value: string): void;
/**
 * Append an enabled parameter. @phases pre
 * @param name The name of the query parameter.
 * @param value The new text.
 */
append(name: string, value: string): void;
/**
 * Delete enabled parameters. @phases pre
 * @param name The name of the query parameter.
 */
delete(name: string): void;
};
/** Request body. @phases pre, post, tests */
readonly body: {
/** Read a textual body. @phases pre, post, tests */
text(): string | null;
/** Parse a textual body as JSON. @phases pre, post, tests */
json(): JsonValue;
/**
 * Replace the body with text. @phases pre
 * @param value The new text.
 */
setText(value: string): void;
/**
 * Replace the body with compact JSON. @phases pre
 * @param value An object, a list, or another JSON value.
 */
setJson(value: JsonValue): void;
/** Clear the body. @phases pre */
clear(): void;
};
/** Request authentication. @phases pre, post, tests */
readonly auth: {
/** Clear authentication. @phases pre */
clear(): void;
/**
 * Set bearer authentication. @phases pre
 * @param token The token, without "Bearer".
 */
setBearer(token: string): void;
/**
 * Set basic authentication. @phases pre
 * @param username The name of the user.
 * @param password The password of the user.
 */
setBasic(username: string, password: string): void;
/**
 * Set API-key authentication. @phases pre
 * @param key The name of the header or query parameter.
 * @param value The API key.
 * @param placement Where the key goes: "header" or "query".
 */
setApiKey(key: string, value: string, placement: "header" | "query"):  void;
};
};
/** Selected environment. @phases pre, post, tests */
readonly env: {
/**
 * Read an environment value. @phases pre, post, tests
 * @param name The name of the variable, without $.
 */
get(name: string): string | undefined;
};
/** Current collection run scope. @phases pre, post, tests */
readonly run: {
/**
 * Read a run value. @phases pre, post, tests
 * @param name The name of the value, without $.
 */
get(name: string): JsonValue | undefined;
/**
 * Set a run value after success, optionally persisting its snapshot. @phases pre, post
 * @param name The name of the value. Later requests of the same run use it as $name.
 * @param value A text or another JSON value.
 * @param options.persist Also saves it, in "environment" or as a "secret". A collection run does not save.
 */
set(name: string, value: JsonValue, options?: { persist: "environment" | "secret" }): void;
/**
 * Remove a run value after success, optionally deleting its stored value. @phases pre, post
 * @param name The name of the value, without $.
 * @param options.persist Also deletes the saved value, from "environment" or "secret". A collection run does not.
 */
unset(name: string, options?: { persist: "environment" | "secret" }): void;
};
/** Bounded cryptographic helpers. @phases pre, post, tests */
readonly crypto: {
/**
 * Hash a UTF-8 string. @phases pre, post, tests
 * @param value The text to hash.
 * @param encoding The form of the result: "hex" or "base64".
 */
sha256(value: string, encoding: Encoding): string;
/**
 * Authenticate a UTF-8 string. @phases pre, post, tests
 * @param secret The key of the signature.
 * @param value The text to sign.
 * @param encoding The form of the result: "hex" or "base64".
 */
hmacSha256(secret: string, value: string, encoding: Encoding): string;
/**
 * Generate bounded random bytes. @phases pre, post, tests
 * @param size The number of bytes, 0 to 4096.
 * @param encoding The form of the result: "hex" or "base64".
 */
randomBytes(size: number, encoding: Encoding): string;
};
/** Completed HTTP response. @phases post, tests */
readonly response: {
/** Response metadata. @phases post, tests */
readonly status: number;
/** Response metadata. @phases post, tests */
readonly statusText: string;
/** Response metadata. @phases post, tests */
readonly timeMs: number;
/** Response headers. @phases post, tests */
readonly headers: {
/**
 * Read a case-insensitive header. @phases post, tests
 * @param name The name of the header, in upper or lower case.
 */
get(name: string): string | null;
/**
 * Test a case-insensitive header. @phases post, tests
 * @param name The name of the header, in upper or lower case.
 */
has(name: string): boolean;
};
/** Read bounded response text. @phases post, tests */
text(): string;
/** Parse and cache response JSON in the sandbox. @phases post, tests */
json(): JsonValue;
};
/** URL-scoped cookie transaction when enabled. @phases post, tests */
readonly cookies: {
/**
 * Read the first applicable cookie. @phases post, tests
 * @param name The name of the cookie.
 */
get(name: string): string | null;
/**
 * Stage a host-only cookie. @phases post
 * @param input.name The name of the cookie.
 * @param input.value The text of the cookie.
 * @param input.path Default: the folder of the URL.
 * @param input.expires An ISO date and time with a timezone. Default: the end of the session.
 * @param input.secure true sends it only over HTTPS.
 * @param input.httpOnly true marks it as HttpOnly.
 * @param input.sameSite "strict", "lax", or "none".
 */
set(input: CookieInput): void;
/**
 * Stage deletion of all applicable same-name cookies. @phases post
 * @param name The name of the cookie.
 */
delete(name: string): void;
};
}
interface Pre {
/** Read-only original dataset row and iteration position. @phases pre, post, tests */
readonly iteration: { index: number; count: number; data: object } | null;
/** Run a saved request in the current collection. @phases pre, post */
runRequest(id: string): Promise<ScriptResponse>;
/** Send a literal HTTP request. @phases pre, post */
sendRequest(options: DirectRequest): Promise<ScriptResponse>;
/** Bounded English test-data generators. @phases pre, post, tests */
readonly random: {
/** Generate a UUID v4 for test data. @phases pre, post, tests */
uuid(): string;
/** Generate id test data. @phases pre, post, tests */
id(options?: { length?: number }): string;
/** Generate nano id test data. @phases pre, post, tests */
nanoId(options?: { length?: number }): string;
/** Generate an integer between min and max, inclusive (default 0 to 1000). @phases pre, post, tests */
number(options?: { min?: number; max?: number }): number;
/** Generate float test data. @phases pre, post, tests */
float(options?: { min?: number; max?: number; fractionDigits?: number }): number;
/** Generate boolean test data. @phases pre, post, tests */
boolean(): boolean;
/** Generate alpha numeric test data. @phases pre, post, tests */
alphaNumeric(options?: { length?: number }): string;
/** Generate abbreviation test data. @phases pre, post, tests */
abbreviation(): string;
/** Generate name test data. @phases pre, post, tests */
name(): string;
/** Generate first name test data. @phases pre, post, tests */
firstName(): string;
/** Generate last name test data. @phases pre, post, tests */
lastName(): string;
/** Generate name prefix test data. @phases pre, post, tests */
namePrefix(): string;
/** Generate name suffix test data. @phases pre, post, tests */
nameSuffix(): string;
/** Generate email test data. @phases pre, post, tests */
email(): string;
/** Generate example email test data. @phases pre, post, tests */
exampleEmail(): string;
/** Generate username test data. @phases pre, post, tests */
username(): string;
/** Generate an alphanumeric test password (default 15 characters). Not cryptographically secure. @phases pre, post, tests */
password(options?: { length?: number }): string;
/** Generate phone test data. @phases pre, post, tests */
phone(): string;
/** Generate phone with extension test data. @phases pre, post, tests */
phoneWithExtension(): string;
/** Generate address test data. @phases pre, post, tests */
address(): string;
/** Generate street name test data. @phases pre, post, tests */
streetName(): string;
/** Generate city test data. @phases pre, post, tests */
city(): string;
/** Generate country test data. @phases pre, post, tests */
country(): string;
/** Generate country code test data. @phases pre, post, tests */
countryCode(): string;
/** Generate latitude test data. @phases pre, post, tests */
latitude(): number;
/** Generate longitude test data. @phases pre, post, tests */
longitude(): number;
/** Generate ipv4 test data. @phases pre, post, tests */
ipv4(): string;
/** Generate ipv6 test data. @phases pre, post, tests */
ipv6(): string;
/** Generate mac address test data. @phases pre, post, tests */
macAddress(): string;
/** Generate url test data. @phases pre, post, tests */
url(): string;
/** Generate domain name test data. @phases pre, post, tests */
domainName(): string;
/** Generate domain suffix test data. @phases pre, post, tests */
domainSuffix(): string;
/** Generate domain word test data. @phases pre, post, tests */
domainWord(): string;
/** Generate user agent test data. @phases pre, post, tests */
userAgent(): string;
/** Generate protocol test data. @phases pre, post, tests */
protocol(): string;
/** Generate locale test data. @phases pre, post, tests */
locale(): string;
/** Generate semver test data. @phases pre, post, tests */
semver(): string;
/** Generate date past test data. @phases pre, post, tests */
datePast(options?: { years?: number; refDate?: string }): string;
/** Generate date future test data. @phases pre, post, tests */
dateFuture(options?: { years?: number; refDate?: string }): string;
/** Generate date recent test data. @phases pre, post, tests */
dateRecent(options?: { days?: number; refDate?: string }): string;
/** Generate weekday test data. @phases pre, post, tests */
weekday(): string;
/** Generate month test data. @phases pre, post, tests */
month(): string;
/** Generate timestamp test data. @phases pre, post, tests */
timestamp(): number;
/** Generate iso timestamp test data. @phases pre, post, tests */
isoTimestamp(): string;
/** Generate color test data. @phases pre, post, tests */
color(): string;
/** Generate hex color test data. @phases pre, post, tests */
hexColor(): string;
/** Generate word test data. @phases pre, post, tests */
word(): string;
/** Generate words test data. @phases pre, post, tests */
words(options?: { count?: number }): string;
/** Generate noun test data. @phases pre, post, tests */
noun(): string;
/** Generate verb test data. @phases pre, post, tests */
verb(): string;
/** Generate ing verb test data. @phases pre, post, tests */
ingVerb(): string;
/** Generate adjective test data. @phases pre, post, tests */
adjective(): string;
/** Generate phrase test data. @phases pre, post, tests */
phrase(): string;
/** Generate lorem word test data. @phases pre, post, tests */
loremWord(): string;
/** Generate lorem words test data. @phases pre, post, tests */
loremWords(options?: { count?: number }): string;
/** Generate lorem sentence test data. @phases pre, post, tests */
loremSentence(options?: { count?: number }): string;
/** Generate lorem sentences test data. @phases pre, post, tests */
loremSentences(options?: { count?: number }): string;
/** Generate lorem paragraph test data. @phases pre, post, tests */
loremParagraph(options?: { count?: number }): string;
/** Generate lorem paragraphs test data. @phases pre, post, tests */
loremParagraphs(options?: { count?: number }): string;
/** Generate lorem text test data. @phases pre, post, tests */
loremText(): string;
/** Generate lorem slug test data. @phases pre, post, tests */
loremSlug(options?: { count?: number }): string;
/** Generate lorem lines test data. @phases pre, post, tests */
loremLines(options?: { count?: number }): string;
/** Generate company name test data. @phases pre, post, tests */
companyName(): string;
/** Generate company suffix test data. @phases pre, post, tests */
companySuffix(): string;
/** Generate business phrase test data. @phases pre, post, tests */
businessPhrase(): string;
/** Generate business adjective test data. @phases pre, post, tests */
businessAdjective(): string;
/** Generate business buzzword test data. @phases pre, post, tests */
businessBuzzword(): string;
/** Generate business noun test data. @phases pre, post, tests */
businessNoun(): string;
/** Generate catch phrase test data. @phases pre, post, tests */
catchPhrase(): string;
/** Generate catch phrase adjective test data. @phases pre, post, tests */
catchPhraseAdjective(): string;
/** Generate catch phrase descriptor test data. @phases pre, post, tests */
catchPhraseDescriptor(): string;
/** Generate catch phrase noun test data. @phases pre, post, tests */
catchPhraseNoun(): string;
/** Generate job title test data. @phases pre, post, tests */
jobTitle(): string;
/** Generate job area test data. @phases pre, post, tests */
jobArea(): string;
/** Generate job descriptor test data. @phases pre, post, tests */
jobDescriptor(): string;
/** Generate job type test data. @phases pre, post, tests */
jobType(): string;
/** Generate product test data. @phases pre, post, tests */
product(): string;
/** Generate product name test data. @phases pre, post, tests */
productName(): string;
/** Generate product adjective test data. @phases pre, post, tests */
productAdjective(): string;
/** Generate product material test data. @phases pre, post, tests */
productMaterial(): string;
/** Generate department test data. @phases pre, post, tests */
department(): string;
/** Generate price test data. @phases pre, post, tests */
price(options?: { min?: number; max?: number; fractionDigits?: number }): string;
/** Generate bank account test data. @phases pre, post, tests */
bankAccount(options?: { length?: number }): string;
/** Generate bank account name test data. @phases pre, post, tests */
bankAccountName(): string;
/** Generate credit card mask test data. @phases pre, post, tests */
creditCardMask(): string;
/** Generate bic test data. @phases pre, post, tests */
bic(): string;
/** Generate iban test data. @phases pre, post, tests */
iban(): string;
/** Generate transaction type test data. @phases pre, post, tests */
transactionType(): string;
/** Generate currency code test data. @phases pre, post, tests */
currencyCode(): string;
/** Generate currency name test data. @phases pre, post, tests */
currencyName(): string;
/** Generate currency symbol test data. @phases pre, post, tests */
currencySymbol(): string;
/** Generate bitcoin address test data. @phases pre, post, tests */
bitcoinAddress(): string;
/** Generate database column test data. @phases pre, post, tests */
databaseColumn(): string;
/** Generate database type test data. @phases pre, post, tests */
databaseType(): string;
/** Generate database collation test data. @phases pre, post, tests */
databaseCollation(): string;
/** Generate database engine test data. @phases pre, post, tests */
databaseEngine(): string;
/** Generate file name test data. @phases pre, post, tests */
fileName(): string;
/** Generate file extension test data. @phases pre, post, tests */
fileExtension(): string;
/** Generate file type test data. @phases pre, post, tests */
fileType(): string;
/** Generate common file name test data. @phases pre, post, tests */
commonFileName(): string;
/** Generate common file extension test data. @phases pre, post, tests */
commonFileExtension(): string;
/** Generate common file type test data. @phases pre, post, tests */
commonFileType(): string;
/** Generate file path test data. @phases pre, post, tests */
filePath(): string;
/** Generate directory path test data. @phases pre, post, tests */
directoryPath(): string;
/** Generate mime type test data. @phases pre, post, tests */
mimeType(): string;
/** Generate avatar url test data. @phases pre, post, tests */
avatarUrl(): string;
/** Generate image url test data. @phases pre, post, tests */
imageUrl(options?: { width?: number; height?: number }): string;
/** Generate image data uri test data. @phases pre, post, tests */
imageDataUri(options?: { width?: number; height?: number }): string;
/** Reset this script's test-data sequence. @phases pre, post, tests */
seed(value: number): void;
/** Choose a copied JSON value from a non-empty array. @phases pre, post, tests */
pick(values: JsonValue[]): JsonValue;
};
/** Date and elapsed-time helpers. @phases pre, post, tests */
readonly time: {
/** Current Unix milliseconds. @phases pre, post, tests */
now(): number;
/** Unix seconds, rounded down; defaults to now. @phases pre, post, tests */
unix(value?: number | string): number;
/** Convert Unix seconds to milliseconds. @phases pre, post, tests */
fromUnix(seconds: number): number;
/** Parse an ISO date or timezone-bearing timestamp. @phases pre, post, tests */
parse(text: string): number;
/** UTC ISO timestamp; defaults to now. @phases pre, post, tests */
iso(value?: number | string): string;
/** Format a timestamp in UTC or a named IANA timezone. @phases pre, post, tests */
format(value: number | string, pattern: string, options?: { timeZone?: string }): string;
/** Add an elapsed duration, returning milliseconds. @phases pre, post, tests */
add(value: number | string, amount: number, unit: string): number;
/** Subtract an elapsed duration, returning milliseconds. @phases pre, post, tests */
subtract(value: number | string, amount: number, unit: string): number;
/** Signed elapsed difference a - b; defaults to milliseconds. @phases pre, post, tests */
diff(a: number | string, b: number | string, unit?: string): number;
};
/** Prepared request. @phases pre, post, tests */
readonly request: {
/** Request URL. @phases pre, post, tests */
url: string;
/** HTTP method. @phases pre, post, tests */
method: Method;
/** Request headers. @phases pre, post, tests */
readonly headers: {
/** Read the first matching header. @phases pre, post, tests */
get(name: string): string | null;
/** Test for a matching header. @phases pre, post, tests */
has(name: string): boolean;
/** Set one header. @phases pre */
set(name: string, value: string): void;
/** Delete matching headers. @phases pre */
delete(name: string): void;
};
/** Enabled query parameters. @phases pre, post, tests */
readonly params: {
/** Read the first enabled parameter. @phases pre, post, tests */
get(name: string): string | null;
/** Read enabled parameters. @phases pre, post, tests */
getAll(name: string): string[];
/** Replace enabled parameters. @phases pre */
set(name: string, value: string): void;
/** Append an enabled parameter. @phases pre */
append(name: string, value: string): void;
/** Delete enabled parameters. @phases pre */
delete(name: string): void;
};
/** Request body. @phases pre, post, tests */
readonly body: {
/** Read a textual body. @phases pre, post, tests */
text(): string | null;
/** Parse a textual body as JSON. @phases pre, post, tests */
json(): JsonValue;
/** Replace the body with text. @phases pre */
setText(value: string): void;
/** Replace the body with compact JSON. @phases pre */
setJson(value: JsonValue): void;
/** Clear the body. @phases pre */
clear(): void;
};
/** Request authentication. @phases pre, post, tests */
readonly auth: {
/** Clear authentication. @phases pre */
clear(): void;
/** Set bearer authentication. @phases pre */
setBearer(token: string): void;
/** Set basic authentication. @phases pre */
setBasic(username: string, password: string): void;
/** Set API-key authentication. @phases pre */
setApiKey(key: string, value: string, placement: "header" | "query"):  void;
};
};
/** Selected environment. @phases pre, post, tests */
readonly env: {
/** Read an environment value. @phases pre, post, tests */
get(name: string): string | undefined;
};
/** Current collection run scope. @phases pre, post, tests */
readonly run: {
/** Read a run value. @phases pre, post, tests */
get(name: string): JsonValue | undefined;
/** Set a run value after success, optionally persisting its snapshot. @phases pre, post */
set(name: string, value: JsonValue, options?: { persist: "environment" | "secret" }): void;
/** Remove a run value after success, optionally deleting its stored value. @phases pre, post */
unset(name: string, options?: { persist: "environment" | "secret" }): void;
};
/** Bounded cryptographic helpers. @phases pre, post, tests */
readonly crypto: {
/** Hash a UTF-8 string. @phases pre, post, tests */
sha256(value: string, encoding: Encoding): string;
/** Authenticate a UTF-8 string. @phases pre, post, tests */
hmacSha256(secret: string, value: string, encoding: Encoding): string;
/** Generate bounded random bytes. @phases pre, post, tests */
randomBytes(size: number, encoding: Encoding): string;
};
}
interface Post {
/** Read-only original dataset row and iteration position. @phases pre, post, tests */
readonly iteration: { index: number; count: number; data: object } | null;
/** Run a saved request in the current collection. @phases pre, post */
runRequest(id: string): Promise<ScriptResponse>;
/** Send a literal HTTP request. @phases pre, post */
sendRequest(options: DirectRequest): Promise<ScriptResponse>;
/** Bounded English test-data generators. @phases pre, post, tests */
readonly random: {
/** Generate a UUID v4 for test data. @phases pre, post, tests */
uuid(): string;
/** Generate id test data. @phases pre, post, tests */
id(options?: { length?: number }): string;
/** Generate nano id test data. @phases pre, post, tests */
nanoId(options?: { length?: number }): string;
/** Generate an integer between min and max, inclusive (default 0 to 1000). @phases pre, post, tests */
number(options?: { min?: number; max?: number }): number;
/** Generate float test data. @phases pre, post, tests */
float(options?: { min?: number; max?: number; fractionDigits?: number }): number;
/** Generate boolean test data. @phases pre, post, tests */
boolean(): boolean;
/** Generate alpha numeric test data. @phases pre, post, tests */
alphaNumeric(options?: { length?: number }): string;
/** Generate abbreviation test data. @phases pre, post, tests */
abbreviation(): string;
/** Generate name test data. @phases pre, post, tests */
name(): string;
/** Generate first name test data. @phases pre, post, tests */
firstName(): string;
/** Generate last name test data. @phases pre, post, tests */
lastName(): string;
/** Generate name prefix test data. @phases pre, post, tests */
namePrefix(): string;
/** Generate name suffix test data. @phases pre, post, tests */
nameSuffix(): string;
/** Generate email test data. @phases pre, post, tests */
email(): string;
/** Generate example email test data. @phases pre, post, tests */
exampleEmail(): string;
/** Generate username test data. @phases pre, post, tests */
username(): string;
/** Generate an alphanumeric test password (default 15 characters). Not cryptographically secure. @phases pre, post, tests */
password(options?: { length?: number }): string;
/** Generate phone test data. @phases pre, post, tests */
phone(): string;
/** Generate phone with extension test data. @phases pre, post, tests */
phoneWithExtension(): string;
/** Generate address test data. @phases pre, post, tests */
address(): string;
/** Generate street name test data. @phases pre, post, tests */
streetName(): string;
/** Generate city test data. @phases pre, post, tests */
city(): string;
/** Generate country test data. @phases pre, post, tests */
country(): string;
/** Generate country code test data. @phases pre, post, tests */
countryCode(): string;
/** Generate latitude test data. @phases pre, post, tests */
latitude(): number;
/** Generate longitude test data. @phases pre, post, tests */
longitude(): number;
/** Generate ipv4 test data. @phases pre, post, tests */
ipv4(): string;
/** Generate ipv6 test data. @phases pre, post, tests */
ipv6(): string;
/** Generate mac address test data. @phases pre, post, tests */
macAddress(): string;
/** Generate url test data. @phases pre, post, tests */
url(): string;
/** Generate domain name test data. @phases pre, post, tests */
domainName(): string;
/** Generate domain suffix test data. @phases pre, post, tests */
domainSuffix(): string;
/** Generate domain word test data. @phases pre, post, tests */
domainWord(): string;
/** Generate user agent test data. @phases pre, post, tests */
userAgent(): string;
/** Generate protocol test data. @phases pre, post, tests */
protocol(): string;
/** Generate locale test data. @phases pre, post, tests */
locale(): string;
/** Generate semver test data. @phases pre, post, tests */
semver(): string;
/** Generate date past test data. @phases pre, post, tests */
datePast(options?: { years?: number; refDate?: string }): string;
/** Generate date future test data. @phases pre, post, tests */
dateFuture(options?: { years?: number; refDate?: string }): string;
/** Generate date recent test data. @phases pre, post, tests */
dateRecent(options?: { days?: number; refDate?: string }): string;
/** Generate weekday test data. @phases pre, post, tests */
weekday(): string;
/** Generate month test data. @phases pre, post, tests */
month(): string;
/** Generate timestamp test data. @phases pre, post, tests */
timestamp(): number;
/** Generate iso timestamp test data. @phases pre, post, tests */
isoTimestamp(): string;
/** Generate color test data. @phases pre, post, tests */
color(): string;
/** Generate hex color test data. @phases pre, post, tests */
hexColor(): string;
/** Generate word test data. @phases pre, post, tests */
word(): string;
/** Generate words test data. @phases pre, post, tests */
words(options?: { count?: number }): string;
/** Generate noun test data. @phases pre, post, tests */
noun(): string;
/** Generate verb test data. @phases pre, post, tests */
verb(): string;
/** Generate ing verb test data. @phases pre, post, tests */
ingVerb(): string;
/** Generate adjective test data. @phases pre, post, tests */
adjective(): string;
/** Generate phrase test data. @phases pre, post, tests */
phrase(): string;
/** Generate lorem word test data. @phases pre, post, tests */
loremWord(): string;
/** Generate lorem words test data. @phases pre, post, tests */
loremWords(options?: { count?: number }): string;
/** Generate lorem sentence test data. @phases pre, post, tests */
loremSentence(options?: { count?: number }): string;
/** Generate lorem sentences test data. @phases pre, post, tests */
loremSentences(options?: { count?: number }): string;
/** Generate lorem paragraph test data. @phases pre, post, tests */
loremParagraph(options?: { count?: number }): string;
/** Generate lorem paragraphs test data. @phases pre, post, tests */
loremParagraphs(options?: { count?: number }): string;
/** Generate lorem text test data. @phases pre, post, tests */
loremText(): string;
/** Generate lorem slug test data. @phases pre, post, tests */
loremSlug(options?: { count?: number }): string;
/** Generate lorem lines test data. @phases pre, post, tests */
loremLines(options?: { count?: number }): string;
/** Generate company name test data. @phases pre, post, tests */
companyName(): string;
/** Generate company suffix test data. @phases pre, post, tests */
companySuffix(): string;
/** Generate business phrase test data. @phases pre, post, tests */
businessPhrase(): string;
/** Generate business adjective test data. @phases pre, post, tests */
businessAdjective(): string;
/** Generate business buzzword test data. @phases pre, post, tests */
businessBuzzword(): string;
/** Generate business noun test data. @phases pre, post, tests */
businessNoun(): string;
/** Generate catch phrase test data. @phases pre, post, tests */
catchPhrase(): string;
/** Generate catch phrase adjective test data. @phases pre, post, tests */
catchPhraseAdjective(): string;
/** Generate catch phrase descriptor test data. @phases pre, post, tests */
catchPhraseDescriptor(): string;
/** Generate catch phrase noun test data. @phases pre, post, tests */
catchPhraseNoun(): string;
/** Generate job title test data. @phases pre, post, tests */
jobTitle(): string;
/** Generate job area test data. @phases pre, post, tests */
jobArea(): string;
/** Generate job descriptor test data. @phases pre, post, tests */
jobDescriptor(): string;
/** Generate job type test data. @phases pre, post, tests */
jobType(): string;
/** Generate product test data. @phases pre, post, tests */
product(): string;
/** Generate product name test data. @phases pre, post, tests */
productName(): string;
/** Generate product adjective test data. @phases pre, post, tests */
productAdjective(): string;
/** Generate product material test data. @phases pre, post, tests */
productMaterial(): string;
/** Generate department test data. @phases pre, post, tests */
department(): string;
/** Generate price test data. @phases pre, post, tests */
price(options?: { min?: number; max?: number; fractionDigits?: number }): string;
/** Generate bank account test data. @phases pre, post, tests */
bankAccount(options?: { length?: number }): string;
/** Generate bank account name test data. @phases pre, post, tests */
bankAccountName(): string;
/** Generate credit card mask test data. @phases pre, post, tests */
creditCardMask(): string;
/** Generate bic test data. @phases pre, post, tests */
bic(): string;
/** Generate iban test data. @phases pre, post, tests */
iban(): string;
/** Generate transaction type test data. @phases pre, post, tests */
transactionType(): string;
/** Generate currency code test data. @phases pre, post, tests */
currencyCode(): string;
/** Generate currency name test data. @phases pre, post, tests */
currencyName(): string;
/** Generate currency symbol test data. @phases pre, post, tests */
currencySymbol(): string;
/** Generate bitcoin address test data. @phases pre, post, tests */
bitcoinAddress(): string;
/** Generate database column test data. @phases pre, post, tests */
databaseColumn(): string;
/** Generate database type test data. @phases pre, post, tests */
databaseType(): string;
/** Generate database collation test data. @phases pre, post, tests */
databaseCollation(): string;
/** Generate database engine test data. @phases pre, post, tests */
databaseEngine(): string;
/** Generate file name test data. @phases pre, post, tests */
fileName(): string;
/** Generate file extension test data. @phases pre, post, tests */
fileExtension(): string;
/** Generate file type test data. @phases pre, post, tests */
fileType(): string;
/** Generate common file name test data. @phases pre, post, tests */
commonFileName(): string;
/** Generate common file extension test data. @phases pre, post, tests */
commonFileExtension(): string;
/** Generate common file type test data. @phases pre, post, tests */
commonFileType(): string;
/** Generate file path test data. @phases pre, post, tests */
filePath(): string;
/** Generate directory path test data. @phases pre, post, tests */
directoryPath(): string;
/** Generate mime type test data. @phases pre, post, tests */
mimeType(): string;
/** Generate avatar url test data. @phases pre, post, tests */
avatarUrl(): string;
/** Generate image url test data. @phases pre, post, tests */
imageUrl(options?: { width?: number; height?: number }): string;
/** Generate image data uri test data. @phases pre, post, tests */
imageDataUri(options?: { width?: number; height?: number }): string;
/** Reset this script's test-data sequence. @phases pre, post, tests */
seed(value: number): void;
/** Choose a copied JSON value from a non-empty array. @phases pre, post, tests */
pick(values: JsonValue[]): JsonValue;
};
/** Date and elapsed-time helpers. @phases pre, post, tests */
readonly time: {
/** Current Unix milliseconds. @phases pre, post, tests */
now(): number;
/** Unix seconds, rounded down; defaults to now. @phases pre, post, tests */
unix(value?: number | string): number;
/** Convert Unix seconds to milliseconds. @phases pre, post, tests */
fromUnix(seconds: number): number;
/** Parse an ISO date or timezone-bearing timestamp. @phases pre, post, tests */
parse(text: string): number;
/** UTC ISO timestamp; defaults to now. @phases pre, post, tests */
iso(value?: number | string): string;
/** Format a timestamp in UTC or a named IANA timezone. @phases pre, post, tests */
format(value: number | string, pattern: string, options?: { timeZone?: string }): string;
/** Add an elapsed duration, returning milliseconds. @phases pre, post, tests */
add(value: number | string, amount: number, unit: string): number;
/** Subtract an elapsed duration, returning milliseconds. @phases pre, post, tests */
subtract(value: number | string, amount: number, unit: string): number;
/** Signed elapsed difference a - b; defaults to milliseconds. @phases pre, post, tests */
diff(a: number | string, b: number | string, unit?: string): number;
};
/** Prepared request. @phases pre, post, tests */
readonly request: {
/** Request URL. @phases pre, post, tests */
readonly url: string;
/** HTTP method. @phases pre, post, tests */
readonly method: Method;
/** Request headers. @phases pre, post, tests */
readonly headers: {
/** Read the first matching header. @phases pre, post, tests */
get(name: string): string | null;
/** Test for a matching header. @phases pre, post, tests */
has(name: string): boolean;
};
/** Enabled query parameters. @phases pre, post, tests */
readonly params: {
/** Read the first enabled parameter. @phases pre, post, tests */
get(name: string): string | null;
/** Read enabled parameters. @phases pre, post, tests */
getAll(name: string): string[];
};
/** Request body. @phases pre, post, tests */
readonly body: {
/** Read a textual body. @phases pre, post, tests */
text(): string | null;
/** Parse a textual body as JSON. @phases pre, post, tests */
json(): JsonValue;
};
/** Request authentication. @phases pre, post, tests */
readonly auth: {

};
};
/** Selected environment. @phases pre, post, tests */
readonly env: {
/** Read an environment value. @phases pre, post, tests */
get(name: string): string | undefined;
};
/** Current collection run scope. @phases pre, post, tests */
readonly run: {
/** Read a run value. @phases pre, post, tests */
get(name: string): JsonValue | undefined;
/** Set a run value after success, optionally persisting its snapshot. @phases pre, post */
set(name: string, value: JsonValue, options?: { persist: "environment" | "secret" }): void;
/** Remove a run value after success, optionally deleting its stored value. @phases pre, post */
unset(name: string, options?: { persist: "environment" | "secret" }): void;
};
/** Bounded cryptographic helpers. @phases pre, post, tests */
readonly crypto: {
/** Hash a UTF-8 string. @phases pre, post, tests */
sha256(value: string, encoding: Encoding): string;
/** Authenticate a UTF-8 string. @phases pre, post, tests */
hmacSha256(secret: string, value: string, encoding: Encoding): string;
/** Generate bounded random bytes. @phases pre, post, tests */
randomBytes(size: number, encoding: Encoding): string;
};
/** Completed HTTP response. @phases post, tests */
readonly response: {
/** Response metadata. @phases post, tests */
readonly status: number;
/** Response metadata. @phases post, tests */
readonly statusText: string;
/** Response metadata. @phases post, tests */
readonly timeMs: number;
/** Response headers. @phases post, tests */
readonly headers: {
/** Read a case-insensitive header. @phases post, tests */
get(name: string): string | null;
/** Test a case-insensitive header. @phases post, tests */
has(name: string): boolean;
};
/** Read bounded response text. @phases post, tests */
text(): string;
/** Parse and cache response JSON in the sandbox. @phases post, tests */
json(): JsonValue;
};
/** URL-scoped cookie transaction when enabled. @phases post, tests */
readonly cookies: {
/** Read the first applicable cookie. @phases post, tests */
get(name: string): string | null;
/** Stage a host-only cookie. @phases post */
set(input: CookieInput): void;
/** Stage deletion of all applicable same-name cookies. @phases post */
delete(name: string): void;
};
}
interface Tests {
/** Read-only original dataset row and iteration position. @phases pre, post, tests */
readonly iteration: { index: number; count: number; data: object } | null;
/** Bounded English test-data generators. @phases pre, post, tests */
readonly random: {
/** Generate a UUID v4 for test data. @phases pre, post, tests */
uuid(): string;
/** Generate id test data. @phases pre, post, tests */
id(options?: { length?: number }): string;
/** Generate nano id test data. @phases pre, post, tests */
nanoId(options?: { length?: number }): string;
/** Generate an integer between min and max, inclusive (default 0 to 1000). @phases pre, post, tests */
number(options?: { min?: number; max?: number }): number;
/** Generate float test data. @phases pre, post, tests */
float(options?: { min?: number; max?: number; fractionDigits?: number }): number;
/** Generate boolean test data. @phases pre, post, tests */
boolean(): boolean;
/** Generate alpha numeric test data. @phases pre, post, tests */
alphaNumeric(options?: { length?: number }): string;
/** Generate abbreviation test data. @phases pre, post, tests */
abbreviation(): string;
/** Generate name test data. @phases pre, post, tests */
name(): string;
/** Generate first name test data. @phases pre, post, tests */
firstName(): string;
/** Generate last name test data. @phases pre, post, tests */
lastName(): string;
/** Generate name prefix test data. @phases pre, post, tests */
namePrefix(): string;
/** Generate name suffix test data. @phases pre, post, tests */
nameSuffix(): string;
/** Generate email test data. @phases pre, post, tests */
email(): string;
/** Generate example email test data. @phases pre, post, tests */
exampleEmail(): string;
/** Generate username test data. @phases pre, post, tests */
username(): string;
/** Generate an alphanumeric test password (default 15 characters). Not cryptographically secure. @phases pre, post, tests */
password(options?: { length?: number }): string;
/** Generate phone test data. @phases pre, post, tests */
phone(): string;
/** Generate phone with extension test data. @phases pre, post, tests */
phoneWithExtension(): string;
/** Generate address test data. @phases pre, post, tests */
address(): string;
/** Generate street name test data. @phases pre, post, tests */
streetName(): string;
/** Generate city test data. @phases pre, post, tests */
city(): string;
/** Generate country test data. @phases pre, post, tests */
country(): string;
/** Generate country code test data. @phases pre, post, tests */
countryCode(): string;
/** Generate latitude test data. @phases pre, post, tests */
latitude(): number;
/** Generate longitude test data. @phases pre, post, tests */
longitude(): number;
/** Generate ipv4 test data. @phases pre, post, tests */
ipv4(): string;
/** Generate ipv6 test data. @phases pre, post, tests */
ipv6(): string;
/** Generate mac address test data. @phases pre, post, tests */
macAddress(): string;
/** Generate url test data. @phases pre, post, tests */
url(): string;
/** Generate domain name test data. @phases pre, post, tests */
domainName(): string;
/** Generate domain suffix test data. @phases pre, post, tests */
domainSuffix(): string;
/** Generate domain word test data. @phases pre, post, tests */
domainWord(): string;
/** Generate user agent test data. @phases pre, post, tests */
userAgent(): string;
/** Generate protocol test data. @phases pre, post, tests */
protocol(): string;
/** Generate locale test data. @phases pre, post, tests */
locale(): string;
/** Generate semver test data. @phases pre, post, tests */
semver(): string;
/** Generate date past test data. @phases pre, post, tests */
datePast(options?: { years?: number; refDate?: string }): string;
/** Generate date future test data. @phases pre, post, tests */
dateFuture(options?: { years?: number; refDate?: string }): string;
/** Generate date recent test data. @phases pre, post, tests */
dateRecent(options?: { days?: number; refDate?: string }): string;
/** Generate weekday test data. @phases pre, post, tests */
weekday(): string;
/** Generate month test data. @phases pre, post, tests */
month(): string;
/** Generate timestamp test data. @phases pre, post, tests */
timestamp(): number;
/** Generate iso timestamp test data. @phases pre, post, tests */
isoTimestamp(): string;
/** Generate color test data. @phases pre, post, tests */
color(): string;
/** Generate hex color test data. @phases pre, post, tests */
hexColor(): string;
/** Generate word test data. @phases pre, post, tests */
word(): string;
/** Generate words test data. @phases pre, post, tests */
words(options?: { count?: number }): string;
/** Generate noun test data. @phases pre, post, tests */
noun(): string;
/** Generate verb test data. @phases pre, post, tests */
verb(): string;
/** Generate ing verb test data. @phases pre, post, tests */
ingVerb(): string;
/** Generate adjective test data. @phases pre, post, tests */
adjective(): string;
/** Generate phrase test data. @phases pre, post, tests */
phrase(): string;
/** Generate lorem word test data. @phases pre, post, tests */
loremWord(): string;
/** Generate lorem words test data. @phases pre, post, tests */
loremWords(options?: { count?: number }): string;
/** Generate lorem sentence test data. @phases pre, post, tests */
loremSentence(options?: { count?: number }): string;
/** Generate lorem sentences test data. @phases pre, post, tests */
loremSentences(options?: { count?: number }): string;
/** Generate lorem paragraph test data. @phases pre, post, tests */
loremParagraph(options?: { count?: number }): string;
/** Generate lorem paragraphs test data. @phases pre, post, tests */
loremParagraphs(options?: { count?: number }): string;
/** Generate lorem text test data. @phases pre, post, tests */
loremText(): string;
/** Generate lorem slug test data. @phases pre, post, tests */
loremSlug(options?: { count?: number }): string;
/** Generate lorem lines test data. @phases pre, post, tests */
loremLines(options?: { count?: number }): string;
/** Generate company name test data. @phases pre, post, tests */
companyName(): string;
/** Generate company suffix test data. @phases pre, post, tests */
companySuffix(): string;
/** Generate business phrase test data. @phases pre, post, tests */
businessPhrase(): string;
/** Generate business adjective test data. @phases pre, post, tests */
businessAdjective(): string;
/** Generate business buzzword test data. @phases pre, post, tests */
businessBuzzword(): string;
/** Generate business noun test data. @phases pre, post, tests */
businessNoun(): string;
/** Generate catch phrase test data. @phases pre, post, tests */
catchPhrase(): string;
/** Generate catch phrase adjective test data. @phases pre, post, tests */
catchPhraseAdjective(): string;
/** Generate catch phrase descriptor test data. @phases pre, post, tests */
catchPhraseDescriptor(): string;
/** Generate catch phrase noun test data. @phases pre, post, tests */
catchPhraseNoun(): string;
/** Generate job title test data. @phases pre, post, tests */
jobTitle(): string;
/** Generate job area test data. @phases pre, post, tests */
jobArea(): string;
/** Generate job descriptor test data. @phases pre, post, tests */
jobDescriptor(): string;
/** Generate job type test data. @phases pre, post, tests */
jobType(): string;
/** Generate product test data. @phases pre, post, tests */
product(): string;
/** Generate product name test data. @phases pre, post, tests */
productName(): string;
/** Generate product adjective test data. @phases pre, post, tests */
productAdjective(): string;
/** Generate product material test data. @phases pre, post, tests */
productMaterial(): string;
/** Generate department test data. @phases pre, post, tests */
department(): string;
/** Generate price test data. @phases pre, post, tests */
price(options?: { min?: number; max?: number; fractionDigits?: number }): string;
/** Generate bank account test data. @phases pre, post, tests */
bankAccount(options?: { length?: number }): string;
/** Generate bank account name test data. @phases pre, post, tests */
bankAccountName(): string;
/** Generate credit card mask test data. @phases pre, post, tests */
creditCardMask(): string;
/** Generate bic test data. @phases pre, post, tests */
bic(): string;
/** Generate iban test data. @phases pre, post, tests */
iban(): string;
/** Generate transaction type test data. @phases pre, post, tests */
transactionType(): string;
/** Generate currency code test data. @phases pre, post, tests */
currencyCode(): string;
/** Generate currency name test data. @phases pre, post, tests */
currencyName(): string;
/** Generate currency symbol test data. @phases pre, post, tests */
currencySymbol(): string;
/** Generate bitcoin address test data. @phases pre, post, tests */
bitcoinAddress(): string;
/** Generate database column test data. @phases pre, post, tests */
databaseColumn(): string;
/** Generate database type test data. @phases pre, post, tests */
databaseType(): string;
/** Generate database collation test data. @phases pre, post, tests */
databaseCollation(): string;
/** Generate database engine test data. @phases pre, post, tests */
databaseEngine(): string;
/** Generate file name test data. @phases pre, post, tests */
fileName(): string;
/** Generate file extension test data. @phases pre, post, tests */
fileExtension(): string;
/** Generate file type test data. @phases pre, post, tests */
fileType(): string;
/** Generate common file name test data. @phases pre, post, tests */
commonFileName(): string;
/** Generate common file extension test data. @phases pre, post, tests */
commonFileExtension(): string;
/** Generate common file type test data. @phases pre, post, tests */
commonFileType(): string;
/** Generate file path test data. @phases pre, post, tests */
filePath(): string;
/** Generate directory path test data. @phases pre, post, tests */
directoryPath(): string;
/** Generate mime type test data. @phases pre, post, tests */
mimeType(): string;
/** Generate avatar url test data. @phases pre, post, tests */
avatarUrl(): string;
/** Generate image url test data. @phases pre, post, tests */
imageUrl(options?: { width?: number; height?: number }): string;
/** Generate image data uri test data. @phases pre, post, tests */
imageDataUri(options?: { width?: number; height?: number }): string;
/** Reset this script's test-data sequence. @phases pre, post, tests */
seed(value: number): void;
/** Choose a copied JSON value from a non-empty array. @phases pre, post, tests */
pick(values: JsonValue[]): JsonValue;
};
/** Date and elapsed-time helpers. @phases pre, post, tests */
readonly time: {
/** Current Unix milliseconds. @phases pre, post, tests */
now(): number;
/** Unix seconds, rounded down; defaults to now. @phases pre, post, tests */
unix(value?: number | string): number;
/** Convert Unix seconds to milliseconds. @phases pre, post, tests */
fromUnix(seconds: number): number;
/** Parse an ISO date or timezone-bearing timestamp. @phases pre, post, tests */
parse(text: string): number;
/** UTC ISO timestamp; defaults to now. @phases pre, post, tests */
iso(value?: number | string): string;
/** Format a timestamp in UTC or a named IANA timezone. @phases pre, post, tests */
format(value: number | string, pattern: string, options?: { timeZone?: string }): string;
/** Add an elapsed duration, returning milliseconds. @phases pre, post, tests */
add(value: number | string, amount: number, unit: string): number;
/** Subtract an elapsed duration, returning milliseconds. @phases pre, post, tests */
subtract(value: number | string, amount: number, unit: string): number;
/** Signed elapsed difference a - b; defaults to milliseconds. @phases pre, post, tests */
diff(a: number | string, b: number | string, unit?: string): number;
};
/** Prepared request. @phases pre, post, tests */
readonly request: {
/** Request URL. @phases pre, post, tests */
readonly url: string;
/** HTTP method. @phases pre, post, tests */
readonly method: Method;
/** Request headers. @phases pre, post, tests */
readonly headers: {
/** Read the first matching header. @phases pre, post, tests */
get(name: string): string | null;
/** Test for a matching header. @phases pre, post, tests */
has(name: string): boolean;
};
/** Enabled query parameters. @phases pre, post, tests */
readonly params: {
/** Read the first enabled parameter. @phases pre, post, tests */
get(name: string): string | null;
/** Read enabled parameters. @phases pre, post, tests */
getAll(name: string): string[];
};
/** Request body. @phases pre, post, tests */
readonly body: {
/** Read a textual body. @phases pre, post, tests */
text(): string | null;
/** Parse a textual body as JSON. @phases pre, post, tests */
json(): JsonValue;
};
/** Request authentication. @phases pre, post, tests */
readonly auth: {

};
};
/** Selected environment. @phases pre, post, tests */
readonly env: {
/** Read an environment value. @phases pre, post, tests */
get(name: string): string | undefined;
};
/** Current collection run scope. @phases pre, post, tests */
readonly run: {
/** Read a run value. @phases pre, post, tests */
get(name: string): JsonValue | undefined;
};
/** Bounded cryptographic helpers. @phases pre, post, tests */
readonly crypto: {
/** Hash a UTF-8 string. @phases pre, post, tests */
sha256(value: string, encoding: Encoding): string;
/** Authenticate a UTF-8 string. @phases pre, post, tests */
hmacSha256(secret: string, value: string, encoding: Encoding): string;
/** Generate bounded random bytes. @phases pre, post, tests */
randomBytes(size: number, encoding: Encoding): string;
};
/** Completed HTTP response. @phases post, tests */
readonly response: {
/** Response metadata. @phases post, tests */
readonly status: number;
/** Response metadata. @phases post, tests */
readonly statusText: string;
/** Response metadata. @phases post, tests */
readonly timeMs: number;
/** Response headers. @phases post, tests */
readonly headers: {
/** Read a case-insensitive header. @phases post, tests */
get(name: string): string | null;
/** Test a case-insensitive header. @phases post, tests */
has(name: string): boolean;
};
/** Read bounded response text. @phases post, tests */
text(): string;
/** Parse and cache response JSON in the sandbox. @phases post, tests */
json(): JsonValue;
};
/** URL-scoped cookie transaction when enabled. @phases post, tests */
readonly cookies: {
/** Read the first applicable cookie. @phases post, tests */
get(name: string): string | null;
};
}
}
/** Noodle scripting APIs. */
declare const noodle: NoodleScript.Api;
interface Console {
/**
 * Capture a log message. @phases pre, post, tests
 * @param values Texts or values to show in the Console.
 */
log(...values: unknown[]): void;
/**
 * Capture an info message. @phases pre, post, tests
 * @param values Texts or values to show in the Console.
 */
info(...values: unknown[]): void;
/**
 * Capture a warning message. @phases pre, post, tests
 * @param values Texts or values to show in the Console.
 */
warn(...values: unknown[]): void;
/**
 * Capture an error message. @phases pre, post, tests
 * @param values Texts or values to show in the Console.
 */
error(...values: unknown[]): void;
}
/** Bounded captured logging. */
declare var console: Console;
/**
 * Run a named test and await its returned Promise. Tests phase only.
 * @param name What the test checks. The results show it.
 * @param callback A function with the checks. It can be async.
 */
declare function test(name: string, callback: () => unknown): void | Promise<void>;
/**
 * Assert against a sandbox value. Tests phase only.
 * @param actual The value to check.
 */
declare function expect(actual: unknown): NoodleScript.Matchers;
