import { Component, type ReactNode } from 'react'

/**
 * Catches a renderer that fails to start (no context, driver refused, shader error) so the
 * rest of the dashboard keeps running; the app then falls back to the map.
 */
export class GlBoundary extends Component<{ onFail: (e: unknown) => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(e: unknown) {
    this.props.onFail(e)
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}
