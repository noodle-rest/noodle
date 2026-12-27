import type { ActionName } from "../keyboard/keys"
import { failureOf } from "./failureReason"

/** Why there is no response, with what solves it first. */
export function Failure({
  error,
  cancelled,
  environment,
  isActive,
  keyFor,
  onSend,
  onEnvironment,
  onVariable,
}: {
  error: string
  cancelled: boolean
  /** The environment of the send, and whether it is still the active one. */
  environment?: string
  isActive: boolean
  keyFor: (name: ActionName) => string | undefined
  onSend: () => void
  onEnvironment: () => void
  /** Opens the variable in the active environment, which gets it if needed. */
  onVariable: (name: string) => void
}) {
  const { title, code, missing } = failureOf(error)
  const button = (
    label: string,
    action: ActionName,
    run: () => void,
    main = false,
  ) => (
    <button
      className={main ? "btn main" : "btn"}
      data-action={action}
      aria-label={label}
      onClick={run}
    >
      {label}
      {keyFor(action) && <kbd>{keyFor(action)}</kbd>}
    </button>
  )
  const send = (label: string) => button(label, "request_send", onSend, true)
  const switchTo = (main = false) =>
    button("Switch environment", "env_picker", onEnvironment, main)

  return (
    <div className="empty failure" role="alert">
      {cancelled ? (
        <strong>Request cancelled</strong>
      ) : missing ? (
        <>
          <strong>
            <code>{missing.name}</code> has no value
          </strong>
          <span className="reason">
            {missing.place} uses it
            {!environment ? (
              ", but no environment is active. Nothing was sent."
            ) : (
              <>
                , but the environment <b>{environment}</b> does not have it.
                Nothing was sent.
              </>
            )}
          </span>
        </>
      ) : (
        <>
          <strong className="reason">{title}</strong>
          {code && <span className="reason">{code}</span>}
        </>
      )}
      <div className="actions">
        {cancelled ? (
          send("Send again")
        ) : !missing || !isActive ? (
          <>
            {send("Try again")}
            {switchTo()}
          </>
        ) : !environment ? (
          switchTo(true)
        ) : (
          <>
            {button(
              `Add it to ${environment}`,
              "env_editor",
              () => onVariable(missing.name),
              true,
            )}
            {switchTo()}
          </>
        )}
      </div>
    </div>
  )
}
