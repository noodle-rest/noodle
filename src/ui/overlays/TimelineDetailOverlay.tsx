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
import { stringWidth } from "bun"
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

const BASE_TAB_DEFS: TabDef[] = [
  { id: "request", label: "Request" },
  { id: "response", label: "Response" },
]

const MODAL_WIDTH = 70
// Columns inside the padding of the modal.
const CONTENT_WIDTH = MODAL_WIDTH - 10
// Longer URLs, errors, and header lists scroll, so the body keeps its rows.
const SUMMARY_ROWS = 4
const HEADER_ROWS = 5

type Section = "summary" | "headers" | "body"
type DetailTab = "request" | "response" | "results" | "network" | "console"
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

export function formatHeaderEntries(
  headers: { key: string; value: string }[],
): string {
  return headers.map((h) => `${h.key}: ${h.value}`).join("\n")
}

// After a redirect or auth exchange, the sent headers belong to another request.
function detailRequestHeaders(entry: TimelineEntry) {
  return buildDetailRequestHeaders(
    entry.request.auth,
    entry.request.headers,
    entry.response?.timings?.legs ? undefined : entry.response?.sentHeaders,
  )
}

export function TimelineDetailOverlay({
  visible,
  suspended = false,
  onStop,
  stopping = false,
  entry,
  iteration,
  stage,
  onClose,
  initialTab = "request",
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
  onClose: () => void
  initialTab?: Extract<DetailTab, "request" | "response">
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
  const [activeTab, setActiveTab] = useState<DetailTab>(initialTab)
  // The last body read from its file; without `body` it could not be read.
  const [saved, setSaved] = useState<{ ref: TimelineBodyRef; body?: string }>()
  const [showLargeBody, setShowLargeBody] = useState(false)
  const [showLargeValues, setShowLargeValues] = useState(false)
  const [scrolledSection, setScrolledSection] = useState<Section>("body")
  const [summaryScrolls, setSummaryScrolls] = useState(false)
  const terminal = useTerminalDimensions()
  // Small terminals need all rows, and shorter sections above the body.
  const height = Math.max(
    Math.round(terminal.height * 0.8),
    Math.min(terminal.height, 32),
  )
  const compact = height < 30
  const summaryRows = compact ? 2 : SUMMARY_ROWS
  const headerRows = compact ? 2 : HEADER_ROWS
  const summaryRef = useRef<TextRenderable | null>(null)
  const headerScrollRef = useRef<ScrollBoxRenderable | null>(null)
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

  const hasNetwork = (entry?.network?.length ?? 0) > 0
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
  const hasResults = Boolean(
    retention?.resultsOmitted ||
    resultExecution?.tests ||
    request?.tests !== undefined ||
    resultExecution?.scripts ||
    resultExecution?.assertions ||
    resultExecution?.captures ||
    request?.scripts ||
    request?.assertions?.some((assertion) => assertion.enabled !== false) ||
    Object.values(request?.captures ?? {}).some((capture) => capture.enabled),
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
  const tabs: TabDef[] = [
    ...BASE_TAB_DEFS,
    ...(execution && scriptConsoleEntries(execution).length
      ? [{ id: "console", label: "Console" }]
      : []),
    ...(hasResults || unsavedFailure
      ? [
          {
            id: "results",
            label: "Results",
            indicator: resultsStatus
              ? { symbol: EXECUTION_STATUS_SYMBOLS[resultsStatus] }
              : undefined,
          },
        ]
      : []),
    ...(hasNetwork ? [{ id: "network", label: "Network" }] : []),
  ]
  const showsDetails = activeTab === "request" || activeTab === "response"
  const info =
    entry && (activeTab === "request" || activeTab === "response")
      ? bodyInfo(entry, activeTab)
      : null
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
  const guarded = isLarge && !showLargeBody
  const loading =
    info?.ref !== undefined && loadedBody === null && !bodyFailed && !guarded

  const resetView = useCallback(() => {
    setShowLargeBody(false)
    setShowLargeValues(false)
    setScrolledSection("body")
  }, [])

  const selectTab = (tab: DetailTab) => {
    if (tab === activeTab) return
    setActiveTab(tab)
    resetView()
  }

  const headers = useMemo(() => {
    if (!entry || !showsDetails) return []
    return activeTab === "request"
      ? detailRequestHeaders(entry)
      : Object.entries(entry.response?.headers ?? {})
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, value]) => ({ key, value }))
  }, [entry, activeTab, showsDetails])

  const copyHeaders = () => {
    if (headers.length) onCopyHeaders(formatHeaderEntries(headers))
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
    if (entry && showsDetails) onExport(entry)
  }

  useEffect(() => {
    if (!visible) return
    setActiveTab(initialTab)
    setSaved(undefined)
    resetView()
    bodyScrollRef.current?.scrollTo(0)
    bodyEditorRef.current?.scrollTo(0)
  }, [visible, entry, initialTab, resetView])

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
    const text = summaryRef.current
    if (!text) return
    // Text measures its wrapped lines after layout.
    const update = () => {
      // A larger terminal can show text that was scrolled away.
      if (text.scrollY > text.maxScrollY) text.scrollY = text.maxScrollY
      setSummaryScrolls(text.maxScrollY > 0)
    }
    text.on("line-info-change", update)
    return () => {
      text.off("line-info-change", update)
    }
  }, [visible, entry, activeTab])

  // Up and Down scroll one section at a time; Tab picks the next one.
  const sections: Section[] = [
    ...(summaryScrolls && (activeTab === "request" || entry?.error)
      ? (["summary"] as const)
      : []),
    ...(headers.length > headerRows ? (["headers"] as const) : []),
    "body",
  ]
  const section = sections.includes(scrolledSection) ? scrolledSection : "body"
  const nextSection = (step: number, from: Section = section) =>
    sections[
      (sections.indexOf(from) + step + sections.length) % sections.length
    ]!
  const scroll = (key: string) => {
    if (!showsDetails) {
      scrollByKey(bodyScrollRef.current, key)
    } else if (section === "headers") {
      scrollByKey(headerScrollRef.current, key)
    } else if (section === "summary") {
      const text = summaryRef.current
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
    else if (name === "escape") onClose()
    else if (name === "left" || name === "right") {
      const ids = tabs.map((tab) => tab.id as DetailTab)
      const step = name === "left" ? -1 : 1
      selectTab(ids[(ids.indexOf(activeTab) + step + ids.length) % ids.length]!)
    } else if (name === "tab")
      setScrolledSection((from) => nextSection(shift ? -1 : 1, from))
    else if (name === "v" && isLarge) setShowLargeBody(true)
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
  const sentAt = `${envName ? " · " : ""}${localTime(entry.timestamp)}`
  const nameWidth = CONTENT_WIDTH - stringWidth((envName ?? "") + sentAt) - 1
  const scrollbar = {
    trackOptions: {
      backgroundColor: theme.background,
      foregroundColor: theme.borderActive,
    },
  }
  const summaryLabel = activeTab === "request" ? "url" : "error"
  const sectionLabel = (id: Section) => (id === "summary" ? summaryLabel : id)
  const summaryProps = {
    ref: summaryRef,
    wrapMode: "char" as const,
    style: { maxHeight: summaryRows, flexShrink: 0 },
  }
  const heading = (id: "headers" | "body", title: string, hint?: string) => (
    <>
      <box
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          height: 1,
          flexShrink: 0,
        }}
      >
        <text
          fg={
            sections.length > 1 && section === id ? theme.primary : theme.text
          }
        >
          {title}
        </text>
        {hint ? <text fg={theme.textMuted}>{hint}</text> : null}
      </box>
      <box
        border={["bottom"]}
        borderColor={theme.borderSubtle}
        style={{ height: 1, flexShrink: 0 }}
      />
    </>
  )

  return (
    <Overlay
      visible
      hidden={suspended}
      width={MODAL_WIDTH}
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
        {stage ? <text fg={theme.textMuted}>{`Stage: ${stage}`}</text> : null}
        {iteration !== undefined ? (
          <text
            fg={theme.accent}
            flexShrink={0}
          >{`Iteration ${iteration + 1}`}</text>
        ) : null}
        {retention && activeTab !== "results" ? (
          <text fg={theme.warning} flexShrink={0}>
            {RUNNER_RETENTION_NOTICE}
          </text>
        ) : null}
        <Tabs
          tabs={tabs}
          activeId={activeTab}
          onChange={(tab) => selectTab(tab as DetailTab)}
          rightChildren={
            <box flexDirection="row" gap={1}>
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
          }
        >
          {activeTab === "console" ? (
            <ScriptConsole
              key={`${entry.request.id}:${iteration ?? ""}`}
              execution={execution}
              focused={!suspended}
              allowOverlay
            />
          ) : activeTab === "network" ? (
            <NetworkTab
              key="network"
              events={entry.network}
              response={entry.response}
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
                ref={bodyScrollRef}
                scrollY
                verticalScrollbarOptions={scrollbar}
                style={{ flexGrow: 1, minHeight: 0, flexBasis: 0 }}
              >
                <ResponseResults
                  focused={!suspended}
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
              {onOpenSources || onEditAssertions || onEditCaptures ? (
                <box
                  style={{
                    flexDirection: "row",
                    justifyContent: "flex-end",
                    gap: 1,
                    paddingTop: 1,
                    flexShrink: 0,
                  }}
                >
                  {onOpenSources ? (
                    <ActionButton
                      shortcut="o"
                      label="open source"
                      onAction={openSource}
                    />
                  ) : null}
                  {onEditAssertions ? (
                    <ActionButton
                      shortcut="a"
                      label="edit assert"
                      onAction={onEditAssertions}
                    />
                  ) : null}
                  {onEditCaptures ? (
                    <ActionButton
                      shortcut="c"
                      label="edit capture"
                      onAction={onEditCaptures}
                    />
                  ) : null}
                </box>
              ) : null}
            </box>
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
              {activeTab === "request" ? (
                <box
                  key={`request:${entryKey(entry)}`}
                  style={{
                    flexDirection: "column",
                    flexShrink: 0,
                    marginBottom: 1,
                  }}
                >
                  <text
                    {...summaryProps}
                    content={t`${fg(methodColor(method, theme))(shortMethod(method) + " ")}${fg(theme.text)(formatRequestUrl(entry))}`}
                  />
                  <box
                    style={{
                      flexDirection: "row",
                      justifyContent: "space-between",
                    }}
                  >
                    <text fg={theme.textMuted} wrapMode="none">
                      {truncateToWidth(
                        formatRequestDisplayName(entry),
                        nameWidth,
                      )}
                    </text>
                    <text fg={theme.textMuted} wrapMode="none">
                      <span
                        fg={
                          envColor && VALID_COLORS.has(envColor)
                            ? (theme as unknown as Record<string, string>)[
                                envColor
                              ]
                            : theme.textMuted
                        }
                      >
                        {envName ?? ""}
                      </span>
                      {sentAt}
                    </text>
                  </box>
                </box>
              ) : (
                <box
                  key={`response:${entryKey(entry)}`}
                  style={{
                    flexDirection: "column",
                    flexShrink: 0,
                    marginBottom: 1,
                  }}
                >
                  {entry.response
                    ? (() => {
                        const rawText = entry.response.statusText ?? ""
                        const truncatedStatusText =
                          rawText.length > 13
                            ? `${rawText.slice(0, 13)}…`
                            : rawText
                        return (
                          <box style={{ flexDirection: "row", flexShrink: 0 }}>
                            <text
                              wrapMode="none"
                              content={t`${fg(statusColor(status!, theme))(String(status))}${fg(theme.text)(truncatedStatusText !== "" ? ` ${truncatedStatusText}` : "")}${fg(theme.textMuted)(` · ${formatTransferSize(entry.response.size, entry.response.transfer)} in ${entryTiming(entry)}`)}`}
                            />
                          </box>
                        )
                      })()
                    : null}
                  {entry.error ? (
                    <box
                      border={[...LeftBar.border]}
                      customBorderChars={LeftBar.customBorderChars}
                      borderColor={
                        entry.cancelled ? theme.warning : theme.error
                      }
                      style={{ paddingLeft: 1, flexShrink: 0 }}
                    >
                      <text
                        {...summaryProps}
                        wrapMode="word"
                        fg={entry.cancelled ? theme.warning : theme.error}
                      >
                        {entry.error.message}
                      </text>
                    </box>
                  ) : null}
                  {warnings.map((warning, index) => (
                    <text key={index} fg={theme.warning} wrapMode="char">
                      {`Warning: ${warning}`}
                    </text>
                  ))}
                </box>
              )}
              {heading(
                "headers",
                "Headers",
                sections.length > 1
                  ? `↑/↓ ${sectionLabel(section)} · tab ${sectionLabel(nextSection(1))}`
                  : undefined,
              )}
              <scrollbox
                ref={headerScrollRef}
                scrollY
                height={Math.min(Math.max(headers.length, 1), headerRows)}
                verticalScrollbarOptions={scrollbar}
                style={{ flexShrink: 0, marginBottom: 1 }}
              >
                <HeaderTable entries={headers} theme={theme} />
              </scrollbox>
              {heading("body", "Body", canFold ? "f fold" : undefined)}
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
                  <box style={{ flexDirection: "row", gap: 1 }}>
                    <ActionButton
                      shortcut="v"
                      label="view raw"
                      onAction={() => setShowLargeBody(true)}
                    />
                    <ActionButton
                      shortcut="b"
                      label="copy"
                      onAction={copyBody}
                    />
                    <ActionButton
                      shortcut="e"
                      label="export"
                      onAction={exportEntry}
                    />
                  </box>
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
        {(activeTab === "request" || activeTab === "response") && (
          <box
            id="timeline-detail-footer"
            style={{
              flexDirection: "row",
              justifyContent: "flex-end",
              marginTop: 1,
              gap: 1,
            }}
          >
            {onOpenSources ? (
              <ActionButton
                shortcut="o"
                label="open source"
                onAction={openSource}
              />
            ) : null}
            <ActionButton
              shortcut="h"
              label="copy headers"
              disabled={headers.length === 0}
              onAction={copyHeaders}
            />
            <ActionButton
              shortcut="b"
              label="copy body"
              disabled={!canCopyBody}
              onAction={copyBody}
            />
            <ActionButton shortcut="e" label="export" onAction={exportEntry} />
          </box>
        )}
      </box>
    </Overlay>
  )
}
