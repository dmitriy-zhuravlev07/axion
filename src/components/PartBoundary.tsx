import { Component, type CSSProperties, type ReactNode } from 'react'
import { Empty } from './Empty'

/** Where each part sits in the app grid, so a failed one keeps its place. */
const AREA: Record<string, CSSProperties> = {
  fleet: { gridColumn: '1', gridRow: '2 / 4' },
  sat: { gridColumn: '3', gridRow: '2 / 4' },
  fleetTable: { gridColumn: '1 / 3', gridRow: '2' },
  coverage: { gridColumn: '1 / 3', gridRow: '2' },
  telemetry: { gridColumn: '2 / 4', gridRow: '2' },
  control: { gridColumn: '2 / 4', gridRow: '2' },
}

/**
 * One panel failing must not take the dashboard down: it is replaced by a calm card in the
 * same place, with a way to try again, while the clock, the globe and the rest keep running.
 */
export class PartBoundary extends Component<{ part: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(e: unknown) {
    console.error(`Panel "${this.props.part}" failed`, e)
  }
  render() {
    if (!this.state.failed) return this.props.children
    const area = AREA[this.props.part]
    // a floating part has no place of its own to hold
    if (!area) return null
    return (
      <section className="panel" data-part={this.props.part} style={{ ...area, display: 'grid', placeItems: 'center', minHeight: 0 }}>
        <Empty
          tone="fail"
          icon="alert"
          title="This panel stopped working"
          body="The rest of the dashboard keeps running. The details are in the browser console."
          action={{ label: 'Try again', run: () => this.setState({ failed: false }) }}
        />
      </section>
    )
  }
}
