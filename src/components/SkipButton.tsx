import { act, skipBusy } from '../sim/actions'

/**
 * Skip to the pass that carries a queued command. Once pressed it stays, disabled, as
 * "Skipping…" while the clock travels and counts down the last seconds to the uplink;
 * close to the pass with nothing pressed there is nothing to skip, so it is not shown.
 */
export function SkipButton({ at, now, className }: { at: number; now: number; className: string }) {
  const busy = skipBusy(at, now)
  if (!busy && at - now <= 30e3) return null
  return (
    <button
      className={`${className} skip-button`}
      disabled={busy}
      aria-busy={busy}
      onClick={() => act.skipToUplink(at)}
      title={busy ? 'Moving the clock to the pass' : 'Move the clock to just before the uplink'}
    >
      {busy && <span className="spinner" aria-hidden />}
      {busy ? 'Skipping…' : 'Skip to pass'}
    </button>
  )
}
