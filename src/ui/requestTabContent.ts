import type { Request } from "../schema"
import type { FieldKind } from "./editMode"

/** Which tabs of a request hold something, so that both apps mark the same ones. */
export function requestTabContent(
  request: Request,
): Record<Exclude<FieldKind, "meta" | "activity">, boolean> {
  return {
    headers: Object.values(request.headers).some((entry) => entry.enabled),
    params: request.params.some((entry) => entry.enabled),
    pathParams: !!request.pathParams?.some((entry) => entry.enabled),
    body:
      request.bodyType !== "none" &&
      (!!request.body || !!request.formData?.length || !!request.filePath),
    auth: !["inherit", "none"].includes(request.auth?.type ?? "inherit"),
    assertions: !!request.assertions?.length,
    captures: Object.keys(request.captures ?? {}).length > 0,
    preScript: !!request.scripts?.pre?.trim(),
    postScript: !!request.scripts?.post?.trim(),
    tests: !!request.tests?.trim(),
    settings:
      request.timeout > 0 || !!request.tags?.length || !!request.description,
  }
}
