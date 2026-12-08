import { useSim } from '../sim/store'
import { Segmented } from './Segmented'

export function ViewSwitch() {
  const view = useSim((s) => s.view)
  const setView = useSim((s) => s.setView)
  const gl = useSim((s) => s.gl)
  return (
    <Segmented
      ariaLabel="View"
      variant="tabs"
      value={view}
      onChange={setView}
      options={[
        { value: 'globe', label: 'Globe', disabled: !gl, title: gl ? undefined : 'The globe needs WebGL, which this browser could not start' },
        { value: 'map', label: 'Map' },
      ]}
    />
  )
}
