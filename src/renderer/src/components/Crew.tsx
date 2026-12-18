import { useCallback, useEffect, useRef, useState } from 'react'
import type { Rect } from '../../../shared/layout'
import { beerTime } from '../../../shared/life'
import type { CrewMember, MeetingState, MusicState } from '../../../shared/types'
import { useNaps, type CelebrateRequest, type CrewVibe, type SlotRequest } from '../life'
import { beachChair, cooler } from '../sprites/idle'
import { Stage, type Play } from '../stage'
import { flippedRest } from '../world'
import { artUnit, Buddy, Prop } from './Buddy'
import { Webcam } from './Webcam'

/** Pedido do painel de debug: `n` muda a cada clique, para repetir a mesma cena. */
export interface PlayRequest {
  what: Play
  n: number
}

/** De quanto em quanto tempo o palco olha o relógio (fim de cena, troca de lugar, cena nova). */
const TICK_MS = 500

interface CrewProps {
  crew: CrewMember[]
  card: Rect
  forceMotion: boolean
  music: MusicState | null
  meeting: MeetingState | null
  play: PlayRequest | null
  /** Quantos bonecos podem aparecer: mais que 3 abre lugares à direita. */
  maxBuddies: number
  vibe: CrewVibe
  /** Comemoração pedida (marco do expediente, reset da sessão, debug). */
  party: CelebrateRequest | null
  /** Debug: dormir ou alongar agora. */
  napNow: SlotRequest | null
  stretchNow: SlotRequest | null
  /** O boneco jogado pela tela. */
  away: ReadonlySet<number>
}

/**
 * Os bonequinhos e o cenário (cadeiras, cooler e a webcam da reunião). O palco decide onde cada um fica; cada `Buddy` só
 * anda até lá.
 */
export function Crew(props: Readonly<CrewProps>) {
  const { crew, card, forceMotion, music, meeting, play, maxBuddies, vibe, party, napNow, stretchNow, away } = props
  const stageRef = useRef<Stage | null>(null)
  stageRef.current ??= new Stage({ unit: artUnit() })
  const stage = stageRef.current
  const [, setVersion] = useState(0)
  const refresh = useCallback(() => setVersion(stage.version), [stage])
  // No próprio render (não num efeito): com o card novo, os bonecos já recebem os lugares novos e não andam no ar.
  stage.setCard(card, performance.now(), maxBuddies)

  useEffect(() => {
    stage.setCrew(crew, performance.now())
    refresh()
  }, [stage, crew, refresh])

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
    const apply = (): void => {
      stage.setMotion(!reduce.matches || forceMotion, performance.now())
      refresh()
    }
    apply()
    reduce.addEventListener('change', apply)
    return () => reduce.removeEventListener('change', apply)
  }, [stage, forceMotion, refresh])

  useEffect(() => {
    const id = setInterval(() => {
      if (stage.tick(performance.now())) refresh()
    }, TICK_MS)
    return () => clearInterval(id)
  }, [stage, refresh])

  useEffect(() => {
    if (!play) return
    stage.play(play.what, performance.now())
    refresh()
  }, [stage, play, refresh])

  const beer = beerTime(vibe.minute, vibe.life)
  useEffect(() => {
    stage.setLife({ stretch: vibe.life.stretch, beerTime: beer })
  }, [stage, vibe.life.stretch, beer])

  useEffect(() => {
    if (!party) return
    if (stage.celebrate(party.level, performance.now(), party.ms)) refresh()
  }, [stage, party, refresh])

  useEffect(() => {
    if (stretchNow && stage.stretchNow(stretchNow.slot, performance.now())) refresh()
  }, [stage, stretchNow, refresh])

  const { asleep, startles, wake } = useNaps(crew, vibe.life.nap, napNow, party)

  const arrive = useCallback(
    (slot: number, key: string) => {
      stage.arrived(slot, key, performance.now())
      refresh()
    },
    [stage, refresh]
  )

  const { rest, exit } = stage.where
  const chairs = stage.chairs()
  return (
    <>
      {chairs.map((id) => (
        <Prop key={id} anim={beachChair} spot={rest[id]} card={card} flip={flippedRest(id)} />
      ))}
      <Prop anim={cooler} spot={rest.chair} card={card} />
      {/* O segundo par de cadeiras ganha o próprio cooler. */}
      {chairs.includes('chair4') ? <Prop anim={cooler} spot={rest.chair3} card={card} /> : null}
      <Webcam card={card} meeting={meeting} forceMotion={forceMotion} />
      {stage.cast().map(({ slot, goal, enter, leaving }) => (
        <Buddy
          key={slot}
          goal={goal}
          from={enter ? exit : null}
          tint={slot}
          forceMotion={forceMotion}
          music={music}
          meeting={meeting}
          card={card}
          onArrive={(key) => arrive(slot, key)}
          vibe={vibe}
          asleep={asleep.has(slot)}
          startle={startles[slot] ?? 0}
          onWake={() => wake(slot)}
          away={away.has(slot)}
          leaving={leaving}
        />
      ))}
    </>
  )
}
