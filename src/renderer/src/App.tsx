import { useEffect, useState } from 'react'
import { cardFor } from '../../shared/layout'
import type { BuddyState, MusicState, UsageSnapshot, WidgetPrefs } from '../../shared/types'
import { Buddy, Prop } from './components/Buddy'
import { beachChair, cooler } from './sprites/idle'
import { DebugPanel } from './components/DebugPanel'
import { UsageCard } from './components/UsageCard'

const LOADING: UsageSnapshot = { status: 'loading', fiveHour: null, sevenDay: null, updatedAt: null }
const DEFAULT_PREFS: WidgetPrefs = { locked: false, forceMotion: false, hideBuddy: false, compact: false }
const PLAYING: MusicState = { playing: true, headphones: true }

export function App() {
  const [prefs, setPrefs] = useState(DEFAULT_PREFS)
  const [usage, setUsage] = useState(LOADING)
  const [state, setState] = useState<BuddyState>('idle')
  const [forced, setForced] = useState<BuddyState | null>(null)
  /** `null` até o main mandar o primeiro estado (para não animar o fone ao abrir). */
  const [music, setMusic] = useState<MusicState | null>(null)
  const [forcedMusic, setForcedMusic] = useState(false)
  const [debug, setDebug] = useState(false)
  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    const offs = [window.buddy.onPrefs(setPrefs), window.buddy.onUsage(setUsage), window.buddy.onState(setState), window.buddy.onMusic(setMusic)]
    window.buddy.ready()
    return () => offs.forEach((off) => off())
  }, [])

  // "Reseta às…" e a marquinha de "agora" andam sozinhos.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (!e.ctrlKey || !e.shiftKey || e.code !== 'KeyD') return
      setDebug((open) => !open)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const card = cardFor(prefs.compact)

  return (
    <>
      <UsageCard usage={usage} locked={prefs.locked} now={now} card={card} compact={prefs.compact} />
      {prefs.hideBuddy ? null : (
        <>
          <Prop anim={beachChair} card={card} />
          <Prop anim={cooler} card={card} />
          <Buddy
            state={forced ?? state}
            forceMotion={prefs.forceMotion}
            music={forcedMusic ? PLAYING : music}
            card={card}
          />
        </>
      )}
      {debug ? (
        <DebugPanel forced={forced} onForce={setForced} music={forcedMusic} onMusic={setForcedMusic} />
      ) : null}
    </>
  )
}
