import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import gsap from 'gsap'
import * as THREE from 'three'
import { CLASS_ORDER, FLEET, FLEET_BY_ID, type Status } from '../data/fleet'
import { STATIONS } from '../data/stations'
import { clock } from '../sim/clock'
import { useSim } from '../sim/store'
import { RE, eciAt, footprintAngle, gmstAt, orbitPath, sunDir } from '../sim/model'
import { buildLandDots, latLonToVec } from './landDots'
import { atmoFrag, atmoVert, dotsFrag, dotsVert, earthFrag, earthVert } from './shaders'
import { markerFrag, markerPhase, markerVert, stationFrag, stationVert } from './markers'
import { overlay } from './overlay'
import { capFrag, capVert, linkFrag, linkVert, orbitFrag, orbitVert } from './fx'
import { frame } from '../lib/frame'
import { PHONE_MAX } from '../lib/media'

const ACCENT = new THREE.Color('#ddf5e8')
const WARN = new THREE.Color('#f0a35e')
const LINE = new THREE.Color('#dfe5e9')

/** ECI (km) → scene units: Earth radius 1, +Y north. Keeps the frame right-handed. */
const toScene = (p: { x: number; y: number; z: number }, out: THREE.Vector3) => out.set(p.x / RE, p.z / RE, -p.y / RE)

const KIND: Record<Status, number> = { nominal: 0, attention: 1, standby: 2 }

export interface GlobeProps {
  statuses: Record<string, Status>
  contactStation: string | null
}

// ── Earth ─────────────────────────────────────────────────────────────────────

/**
 * One uniforms object for every shader of the scene. It is created once: three.js keeps the
 * object it compiled a program with, so a replacement would be ignored. The pixel ratio
 * (browser zoom, a move to another monitor) is written into it instead.
 */
function useSharedUniforms() {
  const dpr = useThree((s) => s.viewport.dpr)
  const uniforms = useMemo(
    () => ({
      uSun: { value: new THREE.Vector3(1, 0, 0) },
      uAccent: { value: ACCENT },
      uWarn: { value: WARN },
      uSize: { value: 7.5 },
      uTime: { value: 0 },
      uPixelRatio: { value: dpr },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  uniforms.uPixelRatio.value = dpr
  return uniforms
}

/** Frees GPU buffers of objects built by hand: R3F disposes only what it creates from JSX. */
function useDispose(...items: { dispose(): void }[]) {
  useEffect(
    () => () => items.forEach((x) => x.dispose()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    items,
  )
}
type Uniforms = ReturnType<typeof useSharedUniforms>

function Earth({ uniforms, stationRef }: { uniforms: Uniforms; stationRef: React.RefObject<THREE.Group | null> }) {
  const dots = useMemo(() => {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(buildLandDots(), 3))
    return geo
  }, [])
  const stations = useMemo(() => {
    const pos = STATIONS.flatMap((s) => latLonToVec(s.latDeg, s.lonDeg, 1.004))
    return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  }, [])
  useDispose(dots, stations)

  // Earth turns with Greenwich sidereal time; the Sun direction follows the date.
  useFrame(() => {
    if (stationRef.current) stationRef.current.rotation.y = gmstAt(clock.t)
    const s = sunDir(clock.t)
    uniforms.uSun.value.set(s.x, s.z, -s.y)
  })

  return (
    <group ref={stationRef}>
      <mesh>
        <sphereGeometry args={[1, 96, 96]} />
        <shaderMaterial vertexShader={earthVert} fragmentShader={earthFrag} uniforms={uniforms} />
      </mesh>
      <points geometry={dots}>
        <shaderMaterial vertexShader={dotsVert} fragmentShader={dotsFrag} uniforms={uniforms} transparent depthWrite={false} />
      </points>
      <points geometry={stations} renderOrder={2}>
        <shaderMaterial vertexShader={stationVert} fragmentShader={stationFrag} uniforms={uniforms} transparent depthWrite={false} />
      </points>
    </group>
  )
}

// ── Orbits ────────────────────────────────────────────────────────────────────

const ORBIT_N = 240

/** One dotted path per orbital plane (spacecraft of a class share it). The selected one is lit and trails its craft. */
function Orbits({ selectedId }: { selectedId: string }) {
  const selectedCls = FLEET_BY_ID[selectedId].cls
  const lines = useMemo(
    () =>
      CLASS_ORDER.map((cls) => {
        const geo = new THREE.BufferGeometry()
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((ORBIT_N + 1) * 3), 3))
        geo.setAttribute('aU', new THREE.BufferAttribute(Float32Array.from({ length: ORBIT_N + 1 }, (_, i) => i / ORBIT_N), 1))
        const mat = new THREE.ShaderMaterial({
          vertexShader: orbitVert,
          fragmentShader: orbitFrag,
          uniforms: { uColor: { value: LINE.clone() }, uOpacity: { value: 0.16 }, uHead: { value: 0.5 }, uTrail: { value: 0 } },
          transparent: true,
          depthWrite: false,
        })
        return { cls, rep: FLEET.find((d) => d.cls === cls)!.id, line: new THREE.Line(geo, mat) }
      }),
    [],
  )
  useEffect(
    () => () =>
      lines.forEach(({ line }) => {
        line.geometry.dispose()
        ;(line.material as THREE.Material).dispose()
      }),
    [lines],
  )
  const lastT = useRef(-Infinity)
  const v = useMemo(() => new THREE.Vector3(), [])
  const sel = useRef(selectedId)
  sel.current = selectedId

  useFrame(() => {
    // Planes drift slowly (J2): refresh when simulated time has moved a few minutes.
    if (Math.abs(clock.t - lastT.current) >= 3 * 60e3) {
      lastT.current = clock.t
      for (const { rep, line } of lines) {
        const attr = line.geometry.getAttribute('position') as THREE.BufferAttribute
        orbitPath(rep, clock.t, ORBIT_N).forEach((p, i) => {
          toScene(p, v)
          attr.setXYZ(i, v.x, v.y, v.z)
        })
        attr.needsUpdate = true
        line.geometry.computeBoundingSphere()
      }
    }
    // Where along its path the selected craft is: the trail ends there.
    const cls = FLEET_BY_ID[sel.current].cls
    const l = lines.find((x) => x.cls === cls)
    const e = eciAt(sel.current, clock.t)
    if (!l || !e) return
    toScene(e.pos, v)
    const attr = l.line.geometry.getAttribute('position') as THREE.BufferAttribute
    let best = 0
    let bestD = Infinity
    for (let i = 0; i <= ORBIT_N; i++) {
      const d = (attr.getX(i) - v.x) ** 2 + (attr.getY(i) - v.y) ** 2 + (attr.getZ(i) - v.z) ** 2
      if (d < bestD) {
        bestD = d
        best = i
      }
    }
    ;(l.line.material as THREE.ShaderMaterial).uniforms.uHead.value = best / ORBIT_N
  })

  useEffect(() => {
    for (const { cls, line } of lines) {
      const u = (line.material as THREE.ShaderMaterial).uniforms
      const on = cls === selectedCls
      const c = on ? ACCENT : LINE
      gsap.to(u.uOpacity, { value: on ? 0.42 : 0.14, duration: 0.6 })
      gsap.to(u.uTrail, { value: on ? 1 : 0, duration: 0.8 })
      gsap.to(u.uColor.value, { r: c.r, g: c.g, b: c.b, duration: 0.6 })
    }
  }, [selectedCls, lines])

  return (
    <>
      {lines.map(({ cls, line }) => (
        <primitive key={cls} object={line} />
      ))}
    </>
  )
}

// ── Footprint ──────────────────────────────────────────────────

/** Ground area that sees the selected craft, plus a thin nadir line. Amber when the craft needs attention. */
function Footprint({ uniforms, selectedId, warn }: { uniforms: Uniforms; selectedId: string; warn: boolean }) {
  const group = useRef<THREE.Group>(null)
  const { geo, mat, nadir } = useMemo(() => {
    const RINGS = 28
    const SEG = 128
    const t: number[] = []
    const ph: number[] = []
    const idx: number[] = []
    for (let r = 0; r <= RINGS; r++)
      for (let s = 0; s <= SEG; s++) {
        t.push(r / RINGS)
        ph.push((s / SEG) * Math.PI * 2)
      }
    for (let r = 0; r < RINGS; r++)
      for (let s = 0; s < SEG; s++) {
        const a = r * (SEG + 1) + s
        const b = a + SEG + 1
        idx.push(a, b, a + 1, b, b + 1, a + 1)
      }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(t.length * 3), 3))
    geo.setAttribute('aT', new THREE.Float32BufferAttribute(t, 1))
    geo.setAttribute('aPhi', new THREE.Float32BufferAttribute(ph, 1))
    geo.setIndex(idx)
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.1)
    const mat = new THREE.ShaderMaterial({
      vertexShader: capVert,
      fragmentShader: capFrag,
      uniforms: { uColor: { value: ACCENT.clone() }, uOpacity: { value: 0 }, uLambda: { value: 0.3 }, uTime: uniforms.uTime },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    const nadir = new THREE.Line(
      new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3)),
      new THREE.LineBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.22, depthWrite: false }),
    )
    return { geo, mat, nadir }
  }, [uniforms])
  useDispose(geo, mat, nadir.geometry, nadir.material)
  const tmp = useMemo(() => ({ p: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0) }), [])
  const id = useRef(selectedId)
  id.current = selectedId

  // Fade in on each new selection; colour follows the craft's state.
  useEffect(() => {
    gsap.fromTo(mat.uniforms.uOpacity, { value: 0 }, { value: 1, duration: 1, delay: 0.3, ease: 'power2.out' })
  }, [selectedId, mat])
  useEffect(() => {
    const c = warn ? WARN : ACCENT
    gsap.to(mat.uniforms.uColor.value, { r: c.r, g: c.g, b: c.b, duration: 0.6 })
    gsap.to(nadir.material.color, { r: c.r, g: c.g, b: c.b, duration: 0.6 })
  }, [warn, mat, nadir])

  useFrame(() => {
    const e = eciAt(id.current, clock.t)
    if (!e || !group.current) return
    toScene(e.pos, tmp.p)
    const r = tmp.p.length()
    mat.uniforms.uLambda.value = footprintAngle(r)
    const n = tmp.p.normalize()
    group.current.quaternion.setFromUnitVectors(tmp.up, n)
    const a = nadir.geometry.getAttribute('position') as THREE.BufferAttribute
    a.setXYZ(0, n.x * r, n.y * r, n.z * r)
    a.setXYZ(1, n.x * 1.004, n.y * 1.004, n.z * 1.004)
    a.needsUpdate = true
  })

  return (
    <>
      <group ref={group}>
        <mesh geometry={geo} material={mat} renderOrder={1} />
      </group>
      <primitive object={nadir} />
    </>
  )
}

// ── Spacecraft ────────────────────────────────────────────────────────────────

/** Places a DOM label over a scene point; hides it while the point is behind the Earth. */
function placeLabel(el: HTMLElement, p: THREE.Vector3, camera: THREE.Camera, size: { width: number; height: number }, ray: THREE.Ray, hit: THREE.Vector3) {
  ray.origin.copy(camera.position)
  ray.direction.copy(p).sub(camera.position).normalize()
  const h = ray.intersectSphere(UNIT_SPHERE, hit)
  const hidden = !!h && h.distanceTo(camera.position) < p.distanceTo(camera.position) - 1e-3
  const sp = SCRATCH.copy(p).project(camera)
  el.style.transform = `translate(${((sp.x + 1) / 2) * size.width}px, ${((1 - sp.y) / 2) * size.height}px)`
  el.style.opacity = hidden ? '0' : '1'
}
const UNIT_SPHERE = new THREE.Sphere(new THREE.Vector3(), 1)
const SCRATCH = new THREE.Vector3()

function Spacecraft({ uniforms, statuses, selectedId, earth, contactStation }: { uniforms: Uniforms; statuses: Record<string, Status>; selectedId: string; earth: React.RefObject<THREE.Group | null>; contactStation: string | null }) {
  const select = useSim((s) => s.select)
  const camera = useThree((s) => s.camera)
  const size = useThree((s) => s.size)
  const gl = useThree((s) => s.gl)
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(FLEET.length * 3), 3))
    g.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(FLEET.length), 1))
    g.setAttribute('aPhase', new THREE.BufferAttribute(Float32Array.from(FLEET, (_, i) => markerPhase(i)), 1))
    return g
  }, [])
  const link = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3))
    g.setAttribute('aU', new THREE.BufferAttribute(new Float32Array([0, 1]), 1)) // 0 at the station, 1 at the craft
    return new THREE.Line(
      g,
      new THREE.ShaderMaterial({ vertexShader: linkVert, fragmentShader: linkFrag, uniforms: { uColor: { value: ACCENT }, uTime: uniforms.uTime }, transparent: true, depthWrite: false }),
    )
  }, [uniforms])
  useDispose(geo, link.geometry, link.material)
  const tmp = useMemo(() => ({ v: new THREE.Vector3(), s: new THREE.Vector3(), ray: new THREE.Ray(), all: FLEET.map(() => new THREE.Vector3()) }), [])
  const hover = useRef(-1)
  const props = useRef({ statuses, selectedId, contactStation })
  props.current = { statuses, selectedId, contactStation }

  useFrame((state) => {
    uniforms.uTime.value = state.clock.elapsedTime
    const { statuses, selectedId, contactStation } = props.current
    const pos = geo.getAttribute('position') as THREE.BufferAttribute
    const kind = geo.getAttribute('aKind') as THREE.BufferAttribute
    let sel = -1
    FLEET.forEach((d, i) => {
      const e = eciAt(d.id, clock.t)
      if (!e) return
      toScene(e.pos, tmp.all[i])
      pos.setXYZ(i, tmp.all[i].x, tmp.all[i].y, tmp.all[i].z)
      kind.setX(i, d.id === selectedId ? 3 : KIND[statuses[d.id] ?? 'nominal'])
      if (d.id === selectedId) sel = i
    })
    pos.needsUpdate = true
    kind.needsUpdate = true
    geo.computeBoundingSphere()
    const selPos = sel >= 0 ? tmp.all[sel] : null

    // Line from the ground station currently in contact with the selected spacecraft.
    const st = STATIONS.find((s) => s.name === contactStation)
    link.visible = !!(st && selPos && earth.current)
    if (st && selPos && earth.current) {
      // the link shares the Earth's parent, so only the Earth's own turn applies (not the intro scale)
      tmp.s.set(...latLonToVec(st.latDeg, st.lonDeg, 1.004)).applyEuler(earth.current.rotation)
      const a = link.geometry.getAttribute('position') as THREE.BufferAttribute
      a.setXYZ(0, tmp.s.x, tmp.s.y, tmp.s.z)
      a.setXYZ(1, selPos.x, selPos.y, selPos.z)
      a.needsUpdate = true
    }

    // Labels: the selected craft always, any other one while hovered.
    if (overlay.label && selPos) placeLabel(overlay.label, selPos, camera, size, tmp.ray, tmp.s)
    const h = hover.current
    if (overlay.hover) {
      if (h >= 0 && h !== sel) {
        placeLabel(overlay.hover, tmp.all[h], camera, size, tmp.ray, tmp.s)
        const span = overlay.hover.firstElementChild as HTMLElement
        if (span.textContent !== FLEET[h].name) span.textContent = FLEET[h].name
      } else overlay.hover.style.opacity = '0'
    }
  })

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 4 || e.index == null) return
    e.stopPropagation()
    select(FLEET[e.index].id)
  }
  const onMove = (e: ThreeEvent<PointerEvent>) => {
    if (e.index == null) return
    hover.current = e.index
    gl.domElement.style.cursor = 'pointer'
  }
  const onOut = () => {
    hover.current = -1
    gl.domElement.style.cursor = ''
  }

  return (
    <>
      <primitive object={link} />
      <points geometry={geo} renderOrder={3} onClick={onClick} onPointerMove={onMove} onPointerOut={onOut}>
        <shaderMaterial vertexShader={markerVert} fragmentShader={markerFrag} uniforms={uniforms} transparent depthWrite={false} />
      </points>
    </>
  )
}

// ── Decor ─────────────────────────────────────────────────────────────────────

function Stars() {
  const geo = useMemo(() => {
    const n = 700
    const pos = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 2 - 1
      const t = Math.random() * Math.PI * 2
      const s = Math.sqrt(1 - u * u)
      pos.set([s * Math.cos(t) * 60, u * 60, s * Math.sin(t) * 60], i * 3)
    }
    return new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3))
  }, [])
  useDispose(geo)
  return (
    <points geometry={geo}>
      <pointsMaterial color="#9aa4ad" size={1.1} sizeAttenuation={false} transparent opacity={0.45} depthWrite={false} />
    </points>
  )
}

// ── Camera ────────────────────────────────────────────────────────────────────

/** The camera's vertical field of view, as set on the Canvas */
const BASE_FOV = 35

type Rig = { theta: number; phi: number; dist: number; vT: number; vP: number; drag: boolean }

/**
 * Drag to orbit the view, wheel to zoom, with a little inertia. Starts on the day side, terminator in view.
 * Selecting a craft that is out of view flies the camera round to it.
 */
function CameraRig() {
  const camera = useThree((s) => s.camera)
  const gl = useThree((s) => s.gl)
  const size = useThree((s) => s.size)
  const st = useRef<Rig | null>(null)
  if (!st.current) {
    const s = sunDir(clock.t)
    const v = new THREE.Vector3(s.x, 0, -s.y).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.85)
    v.y = 0.38
    v.normalize()
    st.current = { theta: Math.atan2(v.x, v.z), phi: Math.acos(v.y), dist: 6, vT: 0, vP: 0, drag: false }
  }

  useEffect(
    () =>
      useSim.subscribe((state, prev) => {
        if (state.selectedId === prev.selectedId) return
        const e = eciAt(state.selectedId, clock.t)
        if (!e) return
        const s = st.current!
        const p = toScene(e.pos, new THREE.Vector3()).normalize()
        const view = new THREE.Vector3().setFromSphericalCoords(1, s.phi, s.theta)
        if (view.dot(p) > Math.cos(0.7)) return // already well in view
        // aim a little short of the craft, so it sits off-centre with the Earth beside it
        const aim = view.clone().lerp(p, 0.85).normalize()
        let theta = Math.atan2(aim.x, aim.z)
        while (theta - s.theta > Math.PI) theta -= Math.PI * 2
        while (theta - s.theta < -Math.PI) theta += Math.PI * 2
        const phi = Math.min(Math.PI - 0.35, Math.max(0.35, Math.acos(aim.y)))
        s.vT = 0
        s.vP = 0
        gsap.to(s, { theta, phi, duration: 1.6, ease: 'power3.inOut', overwrite: 'auto' })
      }),
    [],
  )

  useEffect(() => {
    const el = gl.domElement
    const s = st.current!
    let lx = 0
    let ly = 0
    const down = (e: PointerEvent) => {
      gsap.killTweensOf(s, 'theta,phi') // the hand wins over a flight in progress
      s.drag = true
      lx = e.clientX
      ly = e.clientY
      el.setPointerCapture(e.pointerId)
    }
    const move = (e: PointerEvent) => {
      if (!s.drag) return
      const k = 0.0042 * (s.dist / 6)
      s.vT = -(e.clientX - lx) * k
      s.vP = -(e.clientY - ly) * k
      s.theta += s.vT
      s.phi = Math.min(Math.PI - 0.15, Math.max(0.15, s.phi + s.vP))
      lx = e.clientX
      ly = e.clientY
    }
    const up = () => (s.drag = false)
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      gsap.to(s, { dist: Math.min(9, Math.max(3.4, s.dist * (1 + Math.sign(e.deltaY) * 0.12))), duration: 0.5, ease: 'power2.out' })
    }
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    el.addEventListener('wheel', wheel, { passive: false })
    return () => {
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      el.removeEventListener('wheel', wheel)
    }
  }, [gl])

  useFrame(() => {
    const s = st.current!
    if (!s.drag) {
      s.theta += s.vT
      s.phi = Math.min(Math.PI - 0.15, Math.max(0.15, s.phi + s.vP))
      s.vT *= 0.92
      s.vP *= 0.92
    }
    // On a phone's Overview the canvas fills the screen but the globe sits in the clear part
    // between header and bottom stack: widen the view so that part keeps the base field of
    // view, and shift the image so the globe is centred in it.
    const cam = camera as THREE.PerspectiveCamera
    const { width: W, height: H } = size
    const clearH = frame.active ? Math.max(160, H - frame.top - frame.bottom) : H
    const k = Math.tan((BASE_FOV * Math.PI) / 360)
    const fov = (2 * Math.atan((k * H) / clearH) * 180) / Math.PI
    const shift = frame.active ? Math.round(H / 2 - (frame.top + clearH / 2)) : 0
    const clearW = frame.active ? Math.max(160, W - frame.right) : W
    const shiftX = frame.active ? Math.round(frame.right / 2) : 0
    if (Math.abs(cam.fov - fov) > 1e-3) {
      cam.fov = fov
      cam.updateProjectionMatrix()
    }
    const v = cam.view
    if ((shift || shiftX) && (!v || !v.enabled || v.offsetX !== shiftX || v.offsetY !== shift || v.fullWidth !== W || v.fullHeight !== H)) cam.setViewOffset(W, H, shiftX, shift, W, H)
    else if (!shift && !shiftX && v?.enabled) cam.clearViewOffset()
    // phones frame the orbits edge to edge: closer than on desktop where the frame is wide,
    // further back if the frame is narrower than tall
    const across = (k * clearW) / clearH
    const need = 1.3 / across / 6
    const fit = size.width <= PHONE_MAX ? Math.max(0.74, need) : Math.max(1, need)
    camera.position.setFromSphericalCoords(s.dist * fit, s.phi, s.theta)
    camera.lookAt(0, 0, 0)
  })
  return null
}

// ── Scene ─────────────────────────────────────────────────────────────────────

export function Globe({ statuses, contactStation }: GlobeProps) {
  const selectedId = useSim((s) => s.selectedId)
  const uniforms = useSharedUniforms()
  const earth = useRef<THREE.Group>(null)
  const intro = useRef<THREE.Group>(null)

  useEffect(() => {
    if (!intro.current) return
    const t = gsap.from(intro.current.scale, { x: 0.9, y: 0.9, z: 0.9, duration: 2.6, ease: 'power3.out' })
    return () => {
      t.revert()
    }
  }, [])

  return (
    <>
      <Stars />
      <CameraRig />
      <group ref={intro}>
        <Earth uniforms={uniforms} stationRef={earth} />
        <Orbits selectedId={selectedId} />
        <Footprint uniforms={uniforms} selectedId={selectedId} warn={statuses[selectedId] === 'attention'} />
        <Spacecraft uniforms={uniforms} statuses={statuses} selectedId={selectedId} earth={earth} contactStation={contactStation} />
        <mesh>
          <sphereGeometry args={[1.12, 96, 96]} />
          <shaderMaterial
            vertexShader={atmoVert}
            fragmentShader={atmoFrag}
            uniforms={uniforms}
            side={THREE.BackSide}
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      </group>
    </>
  )
}
