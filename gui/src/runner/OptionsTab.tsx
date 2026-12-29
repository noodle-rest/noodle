import { NumberField, Setting, Switch } from "../components/controls"
import { PathInput } from "../editor/PathInput"
import type { Runner } from "./useRunner"

/** How the requests run, for the next run. */
export function OptionsTab({ runner }: { runner: Runner }) {
  const { options, change, data } = runner
  return (
    <div className="settings table">
      <Setting
        label="Data file"
        warn={!!data?.error}
        help={
          data?.error ??
          (data?.rows
            ? `${data.rows} ${data.rows === 1 ? "row" : "rows"}. Everything runs once for each row.`
            : "Everything runs once for each row of a CSV or JSON file")
        }
      >
        {(field) => (
          <div className="field">
            <PathInput
              {...field}
              label="Data file"
              setting="file"
              placeholder="./users.csv"
              value={options.dataPath}
              aria-invalid={!!data?.error}
              onChange={(dataPath) => change({ dataPath })}
            />
          </div>
        )}
      </Setting>
      <Setting label="Delay" help="Between one request and the next">
        {(field) => (
          <NumberField
            {...field}
            unit="ms"
            min={0}
            value={options.delayMs}
            onChange={(delayMs) => change({ delayMs })}
          />
        )}
      </Setting>
      <Setting
        label="Stop on failure"
        help="Skips the rest after the first failed request"
      >
        {(field) => (
          <Switch
            {...field}
            checked={options.failFast}
            onChange={(failFast) => change({ failFast })}
          />
        )}
      </Setting>
    </div>
  )
}
