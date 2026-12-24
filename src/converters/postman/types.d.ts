declare module "postman-collection" {
  interface Url {
    getRaw(): string
    toString(): string
    toJSON(): Record<string, unknown>
    host?: string[]
    path?: string[]
    port?: string
    query: PropertyList<QueryParam>
    variables?: VariableList
  }

  interface QueryParam {
    key: string
    value: string | null
    disabled?: boolean
  }

  interface Header {
    key: string
    value: string | null
    disabled?: boolean
  }

  interface FormParam {
    key: string
    value: string
    src?: string | string[] | null
    type?: "text" | "file"
    contentType?: string
    fileName?: string
    disabled?: boolean
  }

  interface BodyMember {
    mode: string
    raw?: string
    urlencoded?: PropertyList<{
      key: string
      value: string
      disabled?: boolean
    }>
    formdata?: PropertyList<FormParam>
    file?: { src?: string; content?: string }
    disabled?: boolean
    options?: { raw?: { language?: string } }
  }

  interface AuthMember {
    type: string
    members?: () => PropertyList<{ key: string; value: string; type: string }>
    bearer?: VariableList
    basic?: VariableList
    apiKey?: VariableList
    parameters?(): PropertyList<{ key: string; value: string; type: string }>
  }

  interface Request {
    method: string
    url: Url
    headers: PropertyList<Header>
    body?: BodyMember
    auth?: AuthMember
  }

  interface Variable {
    key: string
    value: string | null
    type: string
    disabled?: boolean
  }

  interface PropertyList<T> {
    count(): number
    all(): T[]
    each(fn: (item: T, index: number) => void): void
  }

  interface VariableList {
    all(): Variable[]
    each(fn: (variable: Variable, index: number) => void): void
  }

  interface Item {
    toJSON(): Record<string, unknown>
    name: string
    request?: Request
    response?: unknown[]
    auth?: AuthMember
    protocolProfileBehavior?: {
      followRedirects?: boolean
      maxRedirects?: number
    }
  }

  interface ItemGroup {
    toJSON(): Record<string, unknown>
    name: string
    items: PropertyList<Item | ItemGroup>
    auth?: AuthMember
    description?: string
    protocolProfileBehavior?: Record<string, unknown>
  }

  interface Collection {
    toJSON(): Record<string, unknown>
    name: string
    info: { name: string; schema?: string; description?: string }
    items: PropertyList<Item | ItemGroup>
    variables: VariableList
    auth?: AuthMember
    protocolProfileBehavior?: Record<string, unknown>
  }

  const Collection: {
    new (definition: Record<string, unknown>): Collection
  }

  const Url: {
    new (definition: string | Record<string, unknown>): Url
  }

  export { Collection, Url }
  export type {
    Url,
    QueryParam,
    Header,
    FormParam,
    BodyMember,
    AuthMember,
    Request,
    Variable,
    PropertyList,
    VariableList,
    Item,
    ItemGroup,
  }
}
