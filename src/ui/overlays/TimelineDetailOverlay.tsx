import type { RunnerSourceTarget } from "../runnerSource"
import {
  RUNNER_RETENTION_NOTICE,
  type RunnerRetention,
} from "../../runnerSession"
import { ScriptConsole, scriptConsoleEntries } from "../ScriptConsole"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useKeymap } from "@opentui/keymap/react"
import { useTerminalDimensions } from "@opentui/react"
import {
  t,
  fg,
  MouseButton,
  type LineNumberRenderable,
  type ScrollBoxRenderable,
  type TextRenderable,
} from "@opentui/core"
import type { TimelineBodyRef, TimelineEntry } from "../../schema"
import {
  executionStatus,
  type ResponseExecutionResults,
  type ResponseResultDeclarations,
} from "../../executionResults"
import { VALID_COLORS } from "../../env/constants"
import { formatJson } from "../../lang/formatJson"
import { ActionButton } from "../ActionButton"
import { useTheme } from "../theme"
import { Overlay } from "./Overlay"
import { EscapeClose } from "./EscapeClose"
import { Tabs, type TabDef } from "../Tabs"
import { LeftBar } from "../borders"
import { showToast } from "../Toast"
import { hideLargeJsonStrings, restoreHiddenValues } from "../largeValue"
import {
  bodyFiletype,
  EXECUTION_STATUS_SYMBOLS,
  formatSize,
  formatTransferSize,
  statusColor,
  truncateToWidth,
} from "../format"
import { localTime, shortMethod } from "../../format"
import { methodColor } from "../formatRequest"
import { CodeEditorRenderable } from "../editor/CodeEditor"
import {
  RESERVED_FOLD_SIGN,
  syncCodeEditorGutter,
  toggleFoldAt,
} from "../editor/codeEditorGutter"
import { HeaderTable } from "../HeaderTable"
import { NetworkTab } from "../NetworkTab"
import { ResponseResults } from "../ResponseResults"
import { scrollByKey } from "./scrollByKey"
import {
  entryKey,
  entryMethod,
  entryResultsStatus,
  entryStatus,
  entryTiming,
  formatRequestDisplayName,
  formatRequestUrl,
  buildDetailRequestHeaders,
  requestBodyNotSaved,
  requestBodyText,
} from "../timeline/formatTimeline"

const AUTO_RENDER_LIMIT = 5 * 1024 * 1024

// Longer URLs and errors scroll, so the tabs keep their rows.
const SUMMARY_ROWS = 3

type SummaryPart = "url" | "error"
type DetailTab =
  | "response"
  | "request"
  | "headers"
  | "results"
  | "console"
  | "network"
type BodyTab = Extract<DetailTab, "request" | "response">

function bodyInfo(
  entry: TimelineEntry,
  tab: BodyTab,
): {
  body?: string
  ref?: TimelineBodyRef
  size: number
  truncated: boolean
} {
  if (tab === "request") {
    const body = requestBodyText(entry.request)
    return {
      body,
      ref: entry.request.bodyRef,
      size: entry.request.bodyRef?.size ?? body?.length ?? 0,
      truncated: entry.request.bodyTruncated === true,
    }
  }
  const body: unknown = entry.response?.body
  return {
    // A hand-edited timeline file can hold a non-string body; it is not shown.
    body: typeof body === "string" ? body : undefined,
    ref: entry.response?.bodyRef,
    size: entry.response?.bodyRef?.size ?? entry.response?.size ?? 0,
    truncated: entry.response?.bodyTruncated === true,
  }
}

interface HeaderGroup {
  title: string
  headers: { key: string; value: string }[]
}

export function formatHeaderGroups(groups: HeaderGroup[]): string {
  return groups
    .map(({ title, headers }) =>
      [title, ...headers.map((h) => `${h.key}: ${h.value}`)].join("\n"),
    )
    .join("\n\n")
}

/** What came back and what was sent, without an empty group. */
function headerGroups({ request, response }: TimelineEntry): HeaderGroup[] {
  return [
    {
      title: "Received",
      headers: Object.entries(response?.headers ?? {})
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, value]) => ({ key, value })),
    },
    {
      title: "Sent",
      headers: buildDetailRequestHeaders(
        request.auth,
        request.headers,
        // After a redirect or auth exchange, they belong to another request.
        response?.timings?.legs ? undefined : response?.sentHeaders,
      ),
    },
  ].filter(({ headers }) => headers.length)
}

export function TimelineDetailOverlay({
  visible,
  suspended = false,
  onStop,
  stopping = false,
  entry,
  iteration,
  stage,
  turn,
  onClose,
  execution,
  retention,
  request,
  showCaptures = false,
  captureLifetimeNote,
  warnings = [],
  onEditAssertions,
  onEditCaptures,
  onOpenSources,
  envColors,
  onLoadBody = async () => {
    throw new Error("No timeline body loader configured")
  },
  onCopyHeaders = () => {},
  onCopyBody = () => {},
  onExport = () => {},
}: {
  visible: boolean
  suspended?: boolean
  onStop?: () => void
  stopping?: boolean
  iteration?: number
  stage?: "setup" | "main" | "teardown"
  entry: TimelineEntry | null
  /**
   * Opens the entry beside this one: -1 is newer, 1 is older. The booleans are
   * for the buttons; a key can arrive before they are up to date.
   */
  turn?: { by: (step: -1 | 1) => void; newer: boolean; older: boolean }
  onClose: () => void
  execution?: ResponseExecutionResults
  retention?: RunnerRetention
  request?: ResponseResultDeclarations
  showCaptures?: boolean
  captureLifetimeNote?: string
  warnings?: string[]
  onEditAssertions?: () => void
  onEditCaptures?: () => void
  onOpenSources?: (targets: RunnerSourceTarget[]) => void
  envColors?: Record<string, string | undefined>
  onLoadBody?: (ref: TimelineBodyRef) => Promise<string>
  onCopyHeaders?: (headersText: string) => void
  onCopyBody?: (body: string) => void
  onExport?: (entry: TimelineEntry) => void
}) {
  const theme = useTheme()
  const keymap = useKeymap()
  const [sourceTargets, setSourceTargets] = useState<RunnerSourceTarget[]>([])
  const [activeTab, setActiveTab] = useState<DetailTab>("response")
  // The last body read from its file; without `body` it could not be read.
  const [saved, setSaved] = useState<{ ref: TimelineBodyRef; body?: string }>()
  // An entry, not a boolean, so that the next entry never reads its large body.
  const [largeShownFor, setLargeShownFor] = useState<TimelineEntry | null>(null)
  const [showLargeValues, setShowLargeValues] = useState(false)
  // What the scroll keys move in place of the open tab.
  const [scrolledPart, setScrolledPart] = useState<SummaryPart | null>(null)
  const [overflows, setOverflows] = useState({ url: false, error: false })
  const terminal = useTerminalDimensions()
  const width = Math.min(120, Math.max(70, terminal.width - 20))
  // Small terminals keep only two rows free above and below, and a shorter summary.
  const height = Math.max(
    Math.round(terminal.height * 0.8),
    Math.min(terminal.height - 4, 32),
  )
  const summaryRows = height < 30 ? 2 : SUMMARY_ROWS
  const urlRef = useRef<TextRenderable | null>(null)
  const errorRef = useRef<TextRenderable | null>(null)
  const lineNumberRef = useRef<LineNumberRenderable | null>(null)
  const foldedRef = useRef(false)
  const bodyScrollRef = useRef<ScrollBoxRenderable | null>(null)
  const bodyEditorRef = useRef<CodeEditorRenderable | null>(null)
  const [bodyEditor, setBodyEditor] = useState<CodeEditorRenderable | null>(
    null,
  )
  const syncFoldSigns = useCallback(() => {
    if (lineNumberRef.current && bodyEditorRef.current)
      syncCodeEditorGutter(lineNumberRef.current, bodyEditorRef.current)
  }, [])
  const setBodyEditorRef = useCallback(
    (editor: CodeEditorRenderable | null) => {
      bodyEditorRef.current = editor
      setBodyEditor(editor)
      syncFoldSigns()
    },
    [syncFoldSigns],
  )
  const setLineNumberRef = useCallback(
    (lineNumber: LineNumberRenderable | null) => {
      lineNumberRef.current = lineNumber
      syncFoldSigns()
    },
    [syncFoldSigns],
  )

  const resultExecution = useMemo(
    () =>
      execution ??
      (entry?.scripts || entry?.assertions || entry?.tests
        ? {
            scripts: entry.scripts,
            assertions: entry.assertions,
            tests: entry.tests,
          }
        : undefined),
    [execution, entry],
  )
  const savedStatus = executionStatus(resultExecution)
  const resultsStatus =
    retention?.failure && retention.resultsOmitted
      ? "error"
      : execution || !entry
        ? savedStatus
        : entryResultsStatus(entry)
  const unsavedFailure =
    !execution &&
    !retention &&
    resultsStatus === "error" &&
    savedStatus !== "error"
  const received = Object.keys(entry?.response?.headers ?? {}).length
  // Always the same ones, so that a tab stays open from one entry to the next.
  const tabs: TabDef[] = [
    { id: "response", label: "Response" },
    { id: "request", label: "Request" },
    {
      id: "headers",
      label: "Headers",
      indicator: received ? { symbol: String(received) } : undefined,
    },
    {
      id: "results",
      label: "Results",
      indicator: resultsStatus
        ? { symbol: EXECUTION_STATUS_SYMBOLS[resultsStatus] }
        : undefined,
    },
    ...(execution && scriptConsoleEntries(execution).length
      ? [{ id: "console", label: "Console" }]
      : []),
    { id: "network", label: "Network" },
  ]
  const bodyTab: BodyTab | null =
    activeTab === "request" || activeTab === "response" ? activeTab : null
  const info = entry && bodyTab ? bodyInfo(entry, bodyTab) : null
  // An inline body is judged by its own UTF-8 size: legacy truncated previews
  // are small, while live Runner entries can hold a large complete or truncated body.
  // A sidecar's size decides when one exists.
  const inlineBody = info?.body
  const inlineBytes = useMemo(
    () =>
      inlineBody === undefined
        ? undefined
        : Buffer.byteLength(inlineBody, "utf8"),
    [inlineBody],
  )
  const isLarge =
    (info?.ref ? info.size : (inlineBytes ?? info?.size ?? 0)) >
    AUTO_RENDER_LIMIT
  const binaryResponse =
    activeTab === "response" && entry?.response?.bodyKind === "binary"

  const loadedBody =
    info?.ref && saved?.ref === info.ref ? (saved.body ?? null) : null
  const bodyFailed =
    info?.ref !== undefined && saved?.ref === info.ref && loadedBody === null
  const guarded = isLarge && largeShownFor !== entry
  const loading =
    info?.ref !== undefined && loadedBody === null && !bodyFailed && !guarded

  const resetView = useCallback(() => {
    setLargeShownFor(null)
    setShowLargeValues(false)
    setScrolledPart(null)
  }, [])

  const selectTab = (tab: DetailTab) => {
    if (tab === activeTab) return
    setActiveTab(tab)
    resetView()
  }

  const headers = useMemo(() => (entry ? headerGroups(entry) : []), [entry])
  const copyHeaders = () => {
    if (headers.length) onCopyHeaders(formatHeaderGroups(headers))
  }

  const canCopyBody =
    !binaryResponse &&
    Boolean(loadedBody ?? info?.body ?? (info?.ref && !bodyFailed))
  const copyBody = () => {
    if (!canCopyBody || !info) return
    const body = loadedBody ?? info.body
    if (body !== undefined) onCopyBody(body)
    else if (info.ref)
      onLoadBody(info.ref).then(onCopyBody, () =>
        showToast("Failed to load the saved body", "error"),
      )
  }

  const exportEntry = () => {
    if (entry) onExport(entry)
  }

  useEffect(() => {
    if (visible) setActiveTab("response")
  }, [visible])

  useEffect(() => {
    if (!visible) return
    setSaved(undefined)
    resetView()
    bodyScrollRef.current?.scrollTo(0)
    bodyEditorRef.current?.scrollTo(0)
  }, [visible, entry, resetView])

  const savedRef = info?.ref
  // A new callback on each render must not read the file again.
  const onLoadBodyRef = useRef(onLoadBody)
  onLoadBodyRef.current = onLoadBody
  useEffect(() => {
    if (!visible || !savedRef || guarded) return
    let active = true
    onLoadBodyRef.current(savedRef).then(
      (body) => active && setSaved({ ref: savedRef, body }),
      // A failed second read keeps the body of the first one.
      () =>
        active &&
        setSaved((last) => (last?.ref === savedRef ? last : { ref: savedRef })),
    )
    return () => {
      active = false
    }
  }, [visible, entry, savedRef, guarded])

  const renderedBody = useMemo(() => {
    const body = guarded ? "" : (loadedBody ?? info?.body ?? "")
    if (body === "" || isLarge) return body
    return formatJson(body)
  }, [loadedBody, info?.body, isLarge, guarded])

  const isJson = /^\s*[[{]/.test(renderedBody)
  const canFold = isJson || /^\s*</.test(renderedBody)
  const largeValues = useMemo(
    () =>
      isJson
        ? hideLargeJsonStrings(renderedBody)
        : { text: renderedBody, values: [] },
    [isJson, renderedBody],
  )
  const shownBody = showLargeValues ? renderedBody : largeValues.text
  // Copied selections hold the original values, not their placeholders.
  useEffect(() => {
    if (!bodyEditor) return
    bodyEditor.selectedTextTransform =
      largeValues.values.length && !showLargeValues
        ? (text, start) => restoreHiddenValues(largeValues.values, text, start)
        : undefined
  }, [bodyEditor, largeValues, showLargeValues])

  useEffect(() => {
    foldedRef.current = false
    bodyScrollRef.current?.scrollTo(0)
    bodyEditorRef.current?.scrollTo(0)
  }, [shownBody])

  const toggleFolds = () => {
    const root = bodyEditorRef.current?.getFoldSigns().keys().next().value
    if (!canFold || !bodyEditorRef.current || root === undefined) return
    foldedRef.current = !foldedRef.current
    if (foldedRef.current) {
      bodyEditorRef.current.foldAll()
      // The open root shows its folded children.
      bodyEditorRef.current.toggleFold(root)
    } else bodyEditorRef.current.unfoldAll()
  }

  useEffect(() => {
    const watch = (part: SummaryPart, text: TextRenderable | null) => {
      if (!text) return
      // Text measures its wrapped lines after layout.
      const update = () => {
        // A larger terminal can show text that was scrolled away.
        if (text.scrollY > text.maxScrollY) text.scrollY = text.maxScrollY
        const scrolls = text.maxScrollY > 0
        setOverflows((last) =>
          last[part] === scrolls ? last : { ...last, [part]: scrolls },
        )
      }
      text.on("line-info-change", update)
      return () => {
        text.off("line-info-change", update)
      }
    }
    const stops = [
      watch("url", urlRef.current),
      watch("error", errorRef.current),
    ]
    return () => stops.forEach((stop) => stop?.())
  }, [visible, entry])

  // Tab picks what the scroll keys move: the open tab, or a long URL or error.
  const scrollable: (SummaryPart | null)[] = [
    null,
    ...(overflows.url ? (["url"] as const) : []),
    ...(overflows.error && entry?.error ? (["error"] as const) : []),
  ]
  const part = scrollable.includes(scrolledPart) ? scrolledPart : null
  const nextPart = (step: number, from = part) =>
    scrollable[
      (scrollable.indexOf(from) + step + scrollable.length) % scrollable.length
    ]!
  const scroll = (key: string) => {
    if (part) {
      const text = (part === "url" ? urlRef : errorRef).current
      const step = {
        up: -1,
        down: 1,
        pageup: -summaryRows,
        pagedown: summaryRows,
      }[key]
      if (!text) return
      if (step) text.scrollY += step
      else if (key === "home") text.scrollY = 0
      else if (key === "end") text.scrollY = text.maxScrollY
    } else if (!bodyTab) {
      scrollByKey(bodyScrollRef.current, key)
    } else {
      const editor = bodyEditorRef.current
      if (key === "up") editor?.scrollBy(-1)
      else if (key === "down") editor?.scrollBy(1)
      else if (key === "pageup") editor?.scrollByViewport(-1)
      else if (key === "pagedown") editor?.scrollByViewport(1)
      else if (key === "home") editor?.scrollTo(0)
      else if (key === "end") editor?.scrollTo(Number.MAX_SAFE_INTEGER)
    }
  }

  const openSource = () =>
    onOpenSources?.(activeTab === "results" ? sourceTargets : [])

  const handleKey = (name: string, shift: boolean) => {
    if (name === "s" && onStop && !stopping) onStop()
    else if (name === "o" && onOpenSources) openSource()
    else if (name === "n") turn?.by(-1)
    else if (name === "o") turn?.by(1)
    else if (name === "escape") onClose()
    else if (name === "left" || name === "right") {
      const ids = tabs.map((tab) => tab.id as DetailTab)
      const step = name === "left" ? -1 : 1
      selectTab(ids[(ids.indexOf(activeTab) + step + ids.length) % ids.length]!)
    } else if (name === "tab")
      setScrolledPart((from) => nextPart(shift ? -1 : 1, from))
    else if (name === "v" && isLarge) setLargeShownFor(entry)
    else if (name === "return" && largeValues.values.length)
      setShowLargeValues((shown) => !shown)
    else if (name === "f") toggleFolds()
    else if (name === "h") copyHeaders()
    else if (name === "b") copyBody()
    else if (name === "e") exportEntry()
    else if (name === "a" && activeTab === "results") onEditAssertions?.()
    else if (name === "c" && activeTab === "results") onEditCaptures?.()
    else scroll(name)
  }
  // Keys can arrive before React commits, so they always use the last render.
  const handleKeyRef = useRef(handleKey)
  handleKeyRef.current = handleKey

  const active = visible && !suspended && entry !== null
  useEffect(() => {
    if (!active) return
    return keymap.intercept(
      "key",
      ({ event }) => {
        event.preventDefault()
        event.stopPropagation()
        // Ctrl+C or Ctrl+S must not act as the plain letters.
        if (event.ctrl || event.meta || event.option || event.super) return
        handleKeyRef.current(event.name, event.shift)
      },
      { priority: 100 },
    )
  }, [active, keymap])

  if (!visible || !entry) return null

  const method = entryMethod(entry)
  const status = entryStatus(entry)
  const renderedBodyFiletype =
    activeTab === "request"
      ? bodyFiletype(entry.request.headers, entry.request.bodyType)
      : bodyFiletype(entry.response?.headers ?? {})
  const { envName } = entry
  const envColor = envName && envColors?.[envName]
  const sentAt = ` · ${localTime(entry.timestamp)}`
  // Without the padding, the time, and the buttons on the right.
  const nameWidth = width - 10 - sentAt.length - (onStop ? 18 : 6)
  const scrollbar = {
    trackOptions: {
      backgroundColor: theme.background,
      foregroundColor: theme.borderActive,
    },
  }
  const summaryText = { maxHeight: summaryRows, flexShrink: 0 }
  const statusText = entry.response?.statusText ?? ""
  // The parts of the line below the URL.
  const facts: { text: string; color: string }[] = [
    {
      text: `${status || (status === 0 ? "ERR" : "---")} ${truncateToWidth(statusText, 30)}`.trim(),
      color: status === 0 ? theme.error : statusColor(status ?? 0, theme),
    },
    ...(entry.response
      ? [
          {
            text: `${formatTransferSize(entry.response.size, entry.response.transfer)} in ${entryTiming(entry)}`,
            color: theme.textMuted,
          },
        ]
      : []),
    ...(envName
      ? [
          {
            text: truncateToWidth(envName, 30),
            color:
              envColor && VALID_COLORS.has(envColor)
                ? (theme as unknown as Record<string, string>)[envColor]!
                : theme.textMuted,
          },
        ]
      : []),
    ...(stage ? [{ text: `Stage: ${stage}`, color: theme.textMuted }] : []),
    ...(iteration !== undefined
      ? [{ text: `Iteration ${iteration + 1}`, color: theme.accent }]
      : []),
  ]

  return (
    <Overlay
      visible
      hidden={suspended}
      width={width}
      height={height}
      gap={1}
      padding={1}
      onClose={onClose}
    >
      <box
        style={{
          paddingLeft: 4,
          paddingRight: 4,
          flexDirection: "column",
          flexGrow: 1,
          minHeight: 0,
        }}
      >
        <box
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            flexShrink: 0,
            marginBottom: 1,
          }}
        >
          <text fg={theme.text} wrapMode="none">
            {truncateToWidth(formatRequestDisplayName(entry), nameWidth)}
            <span fg={theme.textMuted}>{sentAt}</span>
          </text>
          <box flexDirection="row" flexShrink={0} gap={1}>
            {onStop && (
              <ActionButton
                id="runner-detail-stop"
                shortcut="s"
                label={stopping ? "stopping" : "stop"}
                disabled={stopping}
                onAction={onStop}
              />
            )}
            <EscapeClose onClose={onClose} />
          </box>
        </box>
        <box
          key={entryKey(entry)}
          style={{ flexDirection: "column", flexShrink: 0, marginBottom: 1 }}
        >
          <text
            ref={urlRef}
            wrapMode="char"
            style={summaryText}
            content={t`${fg(methodColor(method, theme))(shortMethod(method) + " ")}${fg(theme.text)(formatRequestUrl(entry))}`}
          />
          <text wrapMode="word" fg={theme.textMuted} style={summaryText}>
            {facts.map(({ text, color }, index) => (
              <span key={index} fg={color}>
                {index ? <span fg={theme.textMuted}> · </span> : null}
                {text}
              </span>
            ))}
          </text>
          {entry.error ? (
            <box
              border={[...LeftBar.border]}
              customBorderChars={LeftBar.customBorderChars}
              borderColor={entry.cancelled ? theme.warning : theme.error}
              style={{ paddingLeft: 1, flexShrink: 0 }}
            >
              <text
                ref={errorRef}
                wrapMode="word"
                style={summaryText}
                fg={entry.cancelled ? theme.warning : theme.error}
              >
                {entry.error.message}
              </text>
            </box>
          ) : null}
        </box>
        {retention && activeTab !== "results" ? (
          <text fg={theme.warning} flexShrink={0}>
            {RUNNER_RETENTION_NOTICE}
          </text>
        ) : null}
        <Tabs
          tabs={tabs}
          activeId={activeTab}
          onChange={(tab) => selectTab(tab as DetailTab)}
        >
          {activeTab === "console" ? (
            <ScriptConsole
              key={`${entry.request.id}:${iteration ?? ""}`}
              execution={execution}
              focused={!suspended && !part}
              allowOverlay
            />
          ) : activeTab === "network" ? (
            <NetworkTab
              key={`network:${entryKey(entry)}`}
              events={entry.network}
              response={entry.response}
              emptyMessage="The network details of this request were not saved."
              scrollRef={bodyScrollRef}
            />
          ) : activeTab === "results" ? (
            <box style={{ flexDirection: "column", flexGrow: 1, minHeight: 0 }}>
              {unsavedFailure ? (
                <text fg={theme.warning} style={{ flexShrink: 0 }}>
                  A check failed that history does not save, such as a capture.
                </text>
              ) : null}
              <scrollbox
                key={entryKey(entry)}
                ref={bodyScrollRef}
                scrollY
                verticalScrollbarOptions={scrollbar}
                style={{ flexGrow: 1, minHeight: 0, flexBasis: 0 }}
              >
                <ResponseResults
                  focused={!suspended && !part}
                  showLogs={!execution}
                  execution={resultExecution}
                  retention={retention}
                  onSourceSelection={
                    onOpenSources ? setSourceTargets : undefined
                  }
                  request={request}
                  showCaptures={showCaptures}
                  captureLifetimeNote={captureLifetimeNote}
                  scrollRef={bodyScrollRef}
                  allowOverlayNavigation
                />
              </scrollbox>
            </box>
          ) : activeTab === "headers" ? (
            <scrollbox
              key={`headers:${entryKey(entry)}`}
              ref={bodyScrollRef}
              scrollY
              verticalScrollbarOptions={scrollbar}
              style={{ flexGrow: 1, minHeight: 0, flexBasis: 0 }}
            >
              {headers.length ? (
                headers.map(({ title, headers }, index) => (
                  <box
                    key={title}
                    style={{ flexDirection: "column", marginTop: index }}
                  >
                    <text fg={theme.text}>{title}</text>
                    <HeaderTable entries={headers} theme={theme} />
                  </box>
                ))
              ) : (
                <text fg={theme.textMuted}>No headers were saved.</text>
              )}
            </scrollbox>
          ) : (
            <box
              key="details"
              style={{
                flexDirection: "column",
                flexGrow: 1,
                minHeight: 0,
                overflow: "hidden",
              }}
            >
              {activeTab === "response"
                ? warnings.map((warning, index) => (
                    <text key={index} fg={theme.warning} wrapMode="char">
                      {`Warning: ${warning}`}
                    </text>
                  ))
                : null}
              {info?.truncated ? (
                <text fg={theme.warning}>
                  {`Body preview truncated: showing ${(inlineBytes ?? info.size) < info.size ? `${formatSize(inlineBytes!)} of ${formatSize(info.size)}` : `the first ${formatSize(inlineBytes ?? info.size)}`}. The rest was not retained; send the request again to see all of it.`}
                </text>
              ) : null}
              {largeValues.values.length ? (
                <text fg={theme.warning} style={{ flexShrink: 0 }}>
                  {showLargeValues
                    ? "Enter hides large values."
                    : `${largeValues.values.length} large value${largeValues.values.length === 1 ? "" : "s"} shown as placeholder${largeValues.values.length === 1 ? "" : "s"}. Enter expands.`}
                </text>
              ) : null}
              {binaryResponse ? (
                <text fg={theme.textMuted}>Binary body was not retained</text>
              ) : loading ? (
                <text fg={theme.textMuted}>Loading body…</text>
              ) : bodyFailed ? (
                <text fg={theme.error}>Unable to load the saved body</text>
              ) : guarded ? (
                <box style={{ flexDirection: "column" }}>
                  <text
                    fg={theme.warning}
                  >{`Body is ${formatSize(info!.size)}, over the ${formatSize(AUTO_RENDER_LIMIT)} render limit, so none of it is shown.`}</text>
                  <ActionButton
                    shortcut="v"
                    label="view raw"
                    onAction={() => setLargeShownFor(entry)}
                  />
                </box>
              ) : renderedBody ? (
                <box
                  style={{
                    flexDirection: "row",
                    flexGrow: 1,
                    flexShrink: 1,
                    flexBasis: 0,
                    minHeight: 0,
                    overflow: "hidden",
                  }}
                >
                  <line-number
                    ref={setLineNumberRef}
                    minWidth={4}
                    paddingRight={1}
                    fg={theme.textMuted}
                    bg={theme.backgroundPanel}
                    lineSigns={RESERVED_FOLD_SIGN}
                    onMouseDown={(event) => {
                      const editor = bodyEditorRef.current
                      if (
                        event.button !== MouseButton.LEFT ||
                        !editor ||
                        event.x >= editor.x ||
                        !toggleFoldAt(editor, event.y)
                      )
                        return
                      event.preventDefault()
                      event.stopPropagation()
                    }}
                    onMouseScroll={(event) => {
                      const editor = bodyEditorRef.current
                      if (!editor || !event.scroll) return
                      if (event.scroll.direction === "up") {
                        editor.scrollBy(-event.scroll.delta)
                      } else if (event.scroll.direction === "down") {
                        editor.scrollBy(event.scroll.delta)
                      } else {
                        return
                      }
                      event.preventDefault()
                      event.stopPropagation()
                    }}
                    style={{
                      flexGrow: 1,
                      flexShrink: 1,
                      flexBasis: 0,
                      minHeight: 0,
                      minWidth: 0,
                    }}
                  >
                    <code-editor
                      id="timeline-body-editor"
                      ref={setBodyEditorRef}
                      filetype={renderedBodyFiletype}
                      theme={theme}
                      value={shownBody}
                      readOnly
                      foldable
                      onFoldsChange={syncFoldSigns}
                      backgroundColor={theme.backgroundPanel}
                      focusedBackgroundColor={theme.backgroundPanel}
                      textColor={theme.text}
                      focusedTextColor={theme.text}
                      cursorColor={theme.primary}
                      scrollMargin={0}
                      style={{
                        flexGrow: 1,
                        flexShrink: 1,
                        flexBasis: 0,
                        minHeight: 0,
                      }}
                    />
                  </line-number>
                  <code-editor-scrollbar
                    target={bodyEditor}
                    trackOptions={{
                      backgroundColor: theme.background,
                      foregroundColor: theme.borderActive,
                    }}
                    style={{ width: 1, flexShrink: 0, zIndex: 1 }}
                  />
                </box>
              ) : (
                <text fg={theme.textMuted}>
                  {activeTab === "response" && !entry.response
                    ? "No response"
                    : activeTab === "request" &&
                        requestBodyNotSaved(entry.request)
                      ? "Not saved in this history entry"
                      : "(no body)"}
                </text>
              )}
            </box>
          )}
        </Tabs>
        <box
          id="timeline-detail-footer"
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            flexShrink: 0,
            marginTop: 1,
            columnGap: 1,
          }}
        >
          {turn ? (
            <>
              <ActionButton
                shortcut="n"
                label="newer"
                disabled={!turn.newer}
                onAction={() => turn.by(-1)}
              />
              <ActionButton
                shortcut="o"
                label="older"
                disabled={!turn.older}
                onAction={() => turn.by(1)}
              />
            </>
          ) : null}
          {scrollable.length > 1 ? (
            <ActionButton
              shortcut="tab"
              label={nextPart(1) ?? (bodyTab ? "body" : activeTab)}
              onAction={() => setScrolledPart(nextPart(1))}
            />
          ) : null}
          <box style={{ flexGrow: 1 }} />
          {onOpenSources ? (
            <ActionButton
              shortcut="o"
              label="open source"
              onAction={openSource}
            />
          ) : null}
          {activeTab === "results" && onEditAssertions ? (
            <ActionButton
              shortcut="a"
              label="edit assert"
              onAction={onEditAssertions}
            />
          ) : null}
          {activeTab === "results" && onEditCaptures ? (
            <ActionButton
              shortcut="c"
              label="edit capture"
              onAction={onEditCaptures}
            />
          ) : null}
          {canFold ? (
            <ActionButton shortcut="f" label="fold" onAction={toggleFolds} />
          ) : null}
          {bodyTab ? (
            <ActionButton
              shortcut="b"
              label="copy"
              disabled={!canCopyBody}
              onAction={copyBody}
            />
          ) : activeTab === "headers" ? (
            <ActionButton
              shortcut="h"
              label="copy"
              disabled={!headers.length}
              onAction={copyHeaders}
            />
          ) : null}
          <ActionButton shortcut="e" label="export" onAction={exportEntry} />
        </box>
      </box>
    </Overlay>
  )
}
