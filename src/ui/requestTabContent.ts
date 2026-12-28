import type { Request, ScriptFields } from "../schema"
import { scriptPhase, scriptText } from "../scriptAuthoring"
import {
  FIELD_ORDER,
  FOLDER_FIELD_ORDER,
  type FieldKind,
  type FolderFieldKind,
} from "./editMode"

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
    documentation: !!request.description?.trim(),
    settings: request.timeout > 0 || !!request.tags?.length,
  }
}

/** The tabs in view: the optional ones only when they hold something or were opened. */
export function getVisibleRequestTabs(
  request: Request | null,
  activeTab: FieldKind = "headers",
  revealedOptionalTabs: readonly FieldKind[] = [],
): FieldKind[] {
  return FIELD_ORDER.filter((field) => {
    if (field === activeTab || revealedOptionalTabs.includes(field)) return true
    if (field === "assertions") return !!request?.assertions?.length
    if (field === "captures")
      return !!Object.keys(request?.captures ?? {}).length
    if (field === "documentation") return !!request?.description
    const phase = scriptPhase(field)
    return !phase || !!scriptText(request ?? {}, phase)
  })
}

/** The tabs of a folder in view, by the same rule. */
export function getVisibleFolderTabs(
  folder: (ScriptFields & { description?: string }) | null,
  activeTab: FieldKind = "meta",
  revealedOptionalTabs: readonly FieldKind[] = [],
): FolderFieldKind[] {
  return FOLDER_FIELD_ORDER.filter((field) => {
    if (field === activeTab || revealedOptionalTabs.includes(field)) return true
    if (field === "documentation") return !!folder?.description
    const phase = scriptPhase(field)
    return !phase || !!scriptText(folder ?? {}, phase)
  })
}
