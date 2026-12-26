import type { ReactNode } from "react"
import {
  formatPhase,
  networkEventColor,
  responseMetricRows,
  timingWaterfall,
} from "../../../src/ui/format"
import type { SendResult } from "../backend/noodle"
import { HeaderTable } from "./HeaderTable"

const TRACK = 1000

export function Network({
  result,
  empty,
}: {
  result?: SendResult
  empty: ReactNode
}) {
  if (!result?.network?.length) return empty
  const { response, network } = result
  const phases = response
    ? timingWaterfall(response, TRACK).filter(({ ms }) => ms !== undefined)
    : []
  return (
    <div className="scroll network" tabIndex={-1}>
      {response && (
        <HeaderTable
          title="Summary"
          titleHidden
          headers={responseMetricRows(response).map(({ label, value }) => ({
            key: label,
            value,
          }))}
        />
      )}
      {phases.length > 0 && (
        <div className="waterfall">
          {phases.map(({ label, ms, offset, width }) => (
            <div key={label}>
              <span>{label}</span>
              <span className="mono">{formatPhase(ms)}</span>
              <div>
                <i
                  style={{
                    marginLeft: `${(offset / TRACK) * 100}%`,
                    width: `${(width / TRACK) * 100}%`,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
      <table className="events" aria-label="Events">
        <tbody>
          {network.map((event, index) => (
            <tr key={index} className={networkEventColor(event)}>
              <th scope="row">{Math.round(event.timeMs)} ms</th>
              <td>{event.message}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
