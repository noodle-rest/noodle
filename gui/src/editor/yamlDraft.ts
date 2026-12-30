import { withSeq } from "../../../src/collectionOrder"
import {
  formatYamlValidationNotice,
  type YamlFileKind,
} from "../../../src/ui/editor/yamlValidation"

/** The YAML side of an open request or folder, whose draft it shares with the form. */
export interface WithYaml {
  /** The YAML of the file. */
  text: string
  /** Whether the editor of the YAML is in the place of the form. */
  inYaml?: boolean
  /**
   * The YAML as it was typed, to save it with its comments. A change in the form
   * drops it. With a problem, the draft is the last one that was valid.
   */
  yaml?: { text: string; problem?: string }
}

/** How the YAML of requests, or of folders, belongs to their drafts. */
export function yamlDraft<
  Draft extends { seq?: number },
  File extends { text: string; version: string },
  Open extends File & WithYaml & { draft: Draft },
>({
  kind,
  saved,
  parse,
  serialize,
}: {
  kind: YamlFileKind
  saved: (file: File) => Draft
  /** The draft gives what is not in the text, such as the ID. */
  parse: (text: string, draft: Draft) => Draft
  serialize: (draft: Draft) => string
}) {
  const isDirty = (open: Open) =>
    open.yaml
      ? open.yaml.text !== open.text
      : saved(open) !== open.draft &&
        JSON.stringify(saved(open)) !== JSON.stringify(open.draft)
  const text = (open: Open) =>
    open.yaml?.text ?? (isDirty(open) ? serialize(open.draft) : open.text)
  const type = ({ draft }: Open, text: string) => {
    try {
      return { draft: parse(text, draft), yaml: { text } }
    } catch (error) {
      const { detail } = formatYamlValidationNotice({
        kind,
        fileName: "",
        source: text,
        error,
      })
      return { draft, yaml: { text, problem: detail } }
    }
  }
  return {
    isDirty,
    /** What the editor shows. */
    text,
    /** What changes with the typed text. */
    type,
    /**
     * What changes when noodle gave the file another `seq`, which leaves the
     * other changes unsaved. `was` is the version that noodle changed.
     */
    placed: (open: Open, was: string, file: File): Open => {
      // Another app changed it before, which its next save has to find.
      if (open.version !== was) return open
      const draft = saved(file)
      if (!isDirty(open)) return { ...open, ...file, draft, yaml: undefined }
      const { seq } = draft
      const next = { ...open, ...file, draft: { ...open.draft, seq } }
      if (!open.yaml) return next
      const typed = type(next, withSeq(kind, open.yaml.text, seq))
      // With an unusual layout it can come back wrong. Then what was typed stays,
      // and saving it gives up the new place, which is easier to get back.
      const isWrong =
        !open.yaml.problem &&
        (!!typed.yaml.problem ||
          JSON.stringify(typed.draft) !== JSON.stringify(next.draft))
      return isWrong ? { ...open, ...file } : { ...next, ...typed }
    },
    /** What changes when the editor opens or closes. Fails for a draft that has no YAML. */
    show: (open: Open, inYaml: boolean): Pick<WithYaml, "inYaml" | "yaml"> => {
      // The form can have what the file cannot, such as an unfinished check.
      const { yaml } = inYaml ? type(open, text(open)) : open
      if (yaml?.problem) return { inYaml, yaml: inYaml ? yaml : undefined }
      return { inYaml, yaml: open.yaml }
    },
  }
}

export const problemNotice = (problem: string) =>
  `Fix the YAML first. ${problem}`
