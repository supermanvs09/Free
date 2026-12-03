// "Waiting? Play" — quick games on the order page while the kitchen cooks:
// a café quiz, a sliding-tile puzzle, Spin & Win (once per order) and a stamp card.
// Content and prizes live in src/data/perks.ts.
import { useEffect, useMemo, useRef, useState } from 'react'
import { IconArrowLeft, IconCheck, IconGame, IconStar } from '../../components/icons'
import { Button } from '../../components/ui'
import { PUZZLE_IMAGE, QUIZ, REWARDS, SPIN_PRIZES } from '../../data/perks'
import { useT } from '../../i18n'
import { prefersReducedMotion } from '../../lib/motion'
import { readJson, writeJson } from '../../lib/storage'
import type { CustomerOrder } from '../../lib/types'

type Game = 'quiz' | 'puzzle' | 'spin' | 'rewards'
const SPINS_KEY = 'neelaryan-spins-v1'

function buzz(ms: number | number[] = 12) {
  try {
    if (!prefersReducedMotion()) navigator.vibrate?.(ms)
  } catch {
    /* not supported */
  }
}

// ---- spin result per order ------------------------------------------------------
function spinFor(orderId: string): number | null {
  const all = readJson<Record<string, number>>(SPINS_KEY, {})
  const v = all?.[orderId]
  return typeof v === 'number' && v >= 0 && v < SPIN_PRIZES.length ? v : null
}
function saveSpin(orderId: string, index: number) {
  const all = readJson<Record<string, number>>(SPINS_KEY, {})
  const entries = Object.entries(all ?? {}).slice(-49)
  writeJson(SPINS_KEY, Object.fromEntries([...entries, [orderId, index]]))
}

/** A won prize stays visible on the order until it's paid, so the guest can claim it. */
export function SpinPrizeNote({ order }: { order: CustomerOrder }) {
  const { t, lang } = useT()
  const won = spinFor(order.id)
  if (won === null || !SPIN_PRIZES[won].win || order.status === 'cancelled' || order.payment_status === 'paid') return null
  return (
    <div className="card flex items-center gap-3 border-brand bg-brand-soft p-4">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ink text-brand"><IconStar size={18} /></span>
      <div>
        <p className="font-extrabold">{t('spin.won', { prize: SPIN_PRIZES[won].label[lang] })}</p>
        <p className="text-sm text-ink-2">{t('spin.claim')}</p>
      </div>
    </div>
  )
}

export function PlayCard({ order, stampCount }: { order: CustomerOrder; stampCount: number }) {
  const { t } = useT()
  const [game, setGame] = useState<Game | null>(null)
  const inCycle = stampCount % REWARDS.goal === 0 && stampCount > 0 ? REWARDS.goal : stampCount % REWARDS.goal

  const tiles: { id: Game; title: string; body: string; art: string }[] = [
    { id: 'quiz', title: t('play.quiz'), body: t('play.quizBody'), art: '?' },
    { id: 'puzzle', title: t('play.puzzle'), body: t('play.puzzleBody'), art: '⊞' },
    { id: 'spin', title: t('play.spin'), body: t('play.spinBody'), art: '✺' },
    { id: 'rewards', title: t('play.rewards'), body: t('play.rewardsBody', { count: inCycle, goal: REWARDS.goal }), art: '★' },
  ]

  return (
    <section className="card overflow-hidden" aria-labelledby="play-h">
      <div className="flex items-center gap-3 bg-ink px-4 py-3 text-white">
        <span className="grid size-9 place-items-center rounded-full bg-brand text-ink"><IconGame size={18} /></span>
        <div className="min-w-0 flex-1">
          <h2 id="play-h" className="font-display text-xl leading-tight font-bold">{t('play.title')}</h2>
          <p className="text-xs text-white/70">{t('play.subtitle')}</p>
        </div>
        {game && (
          <button type="button" onClick={() => setGame(null)} className="inline-flex min-h-9 items-center gap-1 rounded-full px-3 text-sm font-bold text-brand hover:bg-white/10">
            <IconArrowLeft size={15} /> {t('play.back')}
          </button>
        )}
      </div>
      {!game && (
        <ul className="grid grid-cols-2 gap-2.5 p-3">
          {tiles.map((g) => (
            <li key={g.id}>
              <button
                type="button"
                onClick={() => {
                  buzz()
                  setGame(g.id)
                }}
                className="group flex min-h-24 w-full flex-col items-start justify-between rounded-2xl border-2 border-line bg-surface p-3 text-left transition-[border-color,transform] duration-150 hover:border-ink active:scale-[0.97]"
              >
                <span className="font-display text-2xl leading-none font-bold text-brand-strong transition-transform duration-300 group-hover:-rotate-6" aria-hidden="true">{g.art}</span>
                <span>
                  <span className="block font-extrabold">{g.title}</span>
                  <span className="block text-xs text-muted">{g.body}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {game === 'quiz' && <Quiz />}
      {game === 'puzzle' && <Puzzle />}
      {game === 'spin' && <Spin orderId={order.id} />}
      {game === 'rewards' && <Rewards count={stampCount} />}
    </section>
  )
}

// ---- Quiz -------------------------------------------------------------------------
function Quiz() {
  const { t, lang } = useT()
  const [i, setI] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)
  const [score, setScore] = useState(0)
  const done = i >= QUIZ.length
  if (done) {
    return (
      <div className="p-5 text-center" aria-live="polite">
        <p className="font-display text-5xl font-bold text-brand-strong">{score}/{QUIZ.length}</p>
        <p className="mt-1 font-extrabold">{t('quiz.score', { score, total: QUIZ.length })}</p>
        <Button className="mt-4" variant="secondary" onClick={() => { setI(0); setScore(0); setPicked(null) }}>{t('quiz.again')}</Button>
      </div>
    )
  }
  const q = QUIZ[i]
  return (
    <div className="p-4">
      <p className="text-xs font-bold tracking-wider text-muted uppercase">{t('quiz.progress', { n: i + 1, total: QUIZ.length })}</p>
      <div className="mt-1 h-1 overflow-hidden rounded-full bg-sunken" aria-hidden="true">
        <div className="h-full bg-brand transition-[width] duration-500" style={{ width: `${((i + (picked !== null ? 1 : 0)) / QUIZ.length) * 100}%` }} />
      </div>
      <p className="mt-3 text-lg font-extrabold">{q.question[lang]}</p>
      <div className="mt-3 grid gap-2">
        {q.options.map((o, k) => {
          const right = picked !== null && k === q.answer
          const wrong = picked === k && k !== q.answer
          return (
            <button
              key={k}
              type="button"
              disabled={picked !== null}
              onClick={() => {
                setPicked(k)
                if (k === q.answer) setScore((s) => s + 1)
                buzz(k === q.answer ? 15 : [30, 40, 30])
              }}
              className={`flex min-h-12 items-center justify-between rounded-2xl border-2 px-4 text-left font-bold transition-colors ${
                right ? 'border-ready bg-ready-soft text-ready' : wrong ? 'border-danger bg-danger/10 text-danger' : 'border-line bg-surface hover:border-ink disabled:opacity-60'
              }`}
            >
              {o[lang]}
              {right && <IconCheck size={18} strokeWidth={3} />}
            </button>
          )
        })}
      </div>
      {picked !== null && (
        <div className="mt-3 flex items-center justify-between gap-3" aria-live="polite">
          <p className={`text-sm font-bold ${picked === q.answer ? 'text-ready' : 'text-danger'}`}>
            {picked === q.answer ? t('quiz.correct') : t('quiz.wrong', { answer: q.options[q.answer][lang] })}
          </p>
          <Button size="sm" onClick={() => { setI((n) => n + 1); setPicked(null) }}>{t('quiz.next')}</Button>
        </div>
      )}
    </div>
  )
}

// ---- Sliding puzzle (3×3) ---------------------------------------------------------
const N = 3
const SOLVED = Array.from({ length: N * N }, (_, k) => k) // 8 = the gap
const neighbours = (p: number) => [p - N, p + N, p % N ? p - 1 : -1, p % N < N - 1 ? p + 1 : -1].filter((x) => x >= 0 && x < N * N)

function shuffled(): number[] {
  // Random walk from the solved board, so every shuffle can be solved.
  const b = [...SOLVED]
  let gap = b.indexOf(N * N - 1)
  let prev = -1
  for (let k = 0; k < 80; k++) {
    const opts = neighbours(gap).filter((x) => x !== prev)
    const next = opts[Math.floor(Math.random() * opts.length)]
    ;[b[gap], b[next]] = [b[next], b[gap]]
    prev = gap
    gap = next
  }
  return b.every((v, k) => v === k) ? shuffled() : b
}

function Puzzle() {
  const { t } = useT()
  const [board, setBoard] = useState(shuffled)
  const [moves, setMoves] = useState(0)
  const solved = board.every((v, k) => v === k)
  const gap = board.indexOf(N * N - 1)
  const src = `${import.meta.env.BASE_URL}${PUZZLE_IMAGE}`

  function slide(pos: number) {
    if (solved || !neighbours(gap).includes(pos)) return
    const b = [...board]
    ;[b[gap], b[pos]] = [b[pos], b[gap]]
    setBoard(b)
    setMoves((m) => m + 1)
    buzz(b.every((v, k) => v === k) ? [20, 60, 40] : 8)
  }

  return (
    <div className="p-4">
      <p className="text-sm text-muted">{t('puzzle.hint')}</p>
      <div className="mx-auto mt-3 grid aspect-square w-full max-w-72 grid-cols-3 grid-rows-3 gap-1 rounded-2xl bg-ink p-1">
        {board.map((tile, pos) => {
          const isGap = tile === N * N - 1 && !solved
          const x = (tile % N) * 50
          const y = Math.floor(tile / N) * 50
          return (
            <button
              key={pos}
              type="button"
              aria-label={isGap ? undefined : t('puzzle.tile', { n: tile + 1 })}
              aria-hidden={isGap || undefined}
              tabIndex={isGap ? -1 : 0}
              disabled={solved || isGap}
              onClick={() => slide(pos)}
              className={`relative overflow-hidden rounded-lg transition-opacity ${isGap ? 'bg-transparent' : 'bg-cover'} ${
                !isGap && neighbours(gap).includes(pos) && !solved ? 'ring-2 ring-brand' : ''
              }`}
              style={isGap ? undefined : { backgroundImage: `url(${src})`, backgroundSize: '300% 300%', backgroundPosition: `${x}% ${y}%` }}
            >
              {!isGap && !solved && (
                <span className="absolute top-1 left-1.5 text-[11px] font-extrabold text-white [text-shadow:0_1px_2px_rgb(0_0_0/.7)]">{tile + 1}</span>
              )}
            </button>
          )
        })}
      </div>
      <div className="mt-3 flex items-center justify-between" aria-live="polite">
        <p className={`text-sm font-bold ${solved ? 'text-ready' : 'text-ink-2'}`}>
          {solved ? t('puzzle.solved', { count: moves }) : t('puzzle.moves', { count: moves })}
        </p>
        <Button size="sm" variant="secondary" onClick={() => { setBoard(shuffled()); setMoves(0) }}>{t('puzzle.shuffle')}</Button>
      </div>
    </div>
  )
}

// ---- Spin & Win -------------------------------------------------------------------
function pickPrize() {
  const total = SPIN_PRIZES.reduce((s, p) => s + Math.max(0, p.weight), 0)
  let r = Math.random() * total
  for (let k = 0; k < SPIN_PRIZES.length; k++) {
    r -= Math.max(0, SPIN_PRIZES[k].weight)
    if (r < 0) return k
  }
  return 0
}

function Spin({ orderId }: { orderId: string }) {
  const { t, lang } = useT()
  const [result, setResult] = useState<number | null>(() => spinFor(orderId))
  const [spinning, setSpinning] = useState(false)
  const slice = 360 / SPIN_PRIZES.length
  // Land a result under the pointer at the top. A finished spin shows its slice there.
  const restAngle = (k: number) => 360 - (k * slice + slice / 2)
  const [angle, setAngle] = useState(() => (result === null ? 0 : restAngle(result)))
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  function spin() {
    if (result !== null || spinning) return
    const k = pickPrize()
    saveSpin(orderId, k) // saved first, so a refresh mid-spin can't spin again
    const reduce = prefersReducedMotion()
    const jitter = (Math.random() - 0.5) * slice * 0.6
    setSpinning(true)
    setAngle(angle + (reduce ? 0 : 360 * 5) + ((restAngle(k) - (angle % 360) + 360) % 360) + jitter)
    buzz(10)
    timer.current = window.setTimeout(() => {
      setSpinning(false)
      setResult(k)
      buzz(SPIN_PRIZES[k].win ? [30, 50, 30, 50, 60] : 20)
    }, reduce ? 50 : 3600)
  }

  const wheel = useMemo(() => {
    const r = 100
    return SPIN_PRIZES.map((p, k) => {
      const a0 = ((k * slice - 90) * Math.PI) / 180
      const a1 = (((k + 1) * slice - 90) * Math.PI) / 180
      const mid = ((k + 0.5) * slice - 90) * (Math.PI / 180)
      const dark = /^#(0b1d4a|1d2b55|c09440)$/i.test(p.color)
      return (
        <g key={k}>
          <path d={`M0 0 L${r * Math.cos(a0)} ${r * Math.sin(a0)} A${r} ${r} 0 0 1 ${r * Math.cos(a1)} ${r * Math.sin(a1)} Z`} fill={p.color} stroke="#fbf7ee" strokeWidth="1.5" />
          <text
            x={62 * Math.cos(mid)}
            y={62 * Math.sin(mid)}
            transform={`rotate(${(k + 0.5) * slice} ${62 * Math.cos(mid)} ${62 * Math.sin(mid)})`}
            textAnchor="middle"
            dominantBaseline="middle"
            fontSize="10.5"
            fontWeight="800"
            fill={dark ? '#fbf7ee' : '#0b1d4a'}
          >
            {p.label[lang]}
          </text>
        </g>
      )
    })
  }, [lang, slice])

  const prize = result !== null ? SPIN_PRIZES[result] : null
  return (
    <div className="flex flex-col items-center p-4">
      <div className="relative w-full max-w-64">
        <svg viewBox="-12 -16 24 18" className="absolute top-0 left-1/2 z-10 w-6 -translate-x-1/2 -translate-y-1" aria-hidden="true">
          <path d="M0 0 L-9 -14 L9 -14 Z" fill="#0b1d4a" />
        </svg>
        <svg
          viewBox="-104 -104 208 208"
          className="w-full drop-shadow-md"
          style={{ transform: `rotate(${angle}deg)`, transition: spinning && !prefersReducedMotion() ? 'transform 3.5s cubic-bezier(.12,.72,.16,1)' : 'none' }}
          role="img"
          aria-label={t('play.spin')}
        >
          <circle r="104" fill="#0b1d4a" />
          {wheel}
          <circle r="16" fill="#0b1d4a" stroke="#d4ad5a" strokeWidth="3" />
        </svg>
      </div>
      <div className="mt-4 min-h-16 text-center" aria-live="polite">
        {prize ? (
          prize.win ? (
            <>
              <p className="text-lg font-extrabold">{t('spin.won', { prize: prize.label[lang] })}</p>
              <p className="text-sm text-ink-2">{t('spin.claim')}</p>
            </>
          ) : (
            <p className="font-bold text-ink-2">{t('spin.noLuck')}</p>
          )
        ) : (
          <Button size="lg" loading={spinning} onClick={spin} className="min-w-40">
            {spinning ? t('spin.spinning') : t('spin.button')}
          </Button>
        )}
        {prize && <p className="mt-1 text-xs text-muted">{t('spin.used')}</p>}
      </div>
    </div>
  )
}

// ---- Rewards stamp card -------------------------------------------------------------
function Rewards({ count }: { count: number }) {
  const { t, lang } = useT()
  const goal = REWARDS.goal
  const filled = count > 0 && count % goal === 0 ? goal : count % goal
  const ready = filled === goal
  return (
    <div className="p-4">
      <p className="text-sm text-ink-2">{t('rewards.body', { goal, reward: REWARDS.reward[lang] })}</p>
      <ol className="mt-3 grid grid-cols-6 gap-2">
        {Array.from({ length: goal }, (_, k) => (
          <li
            key={k}
            aria-label={t('rewards.stamp', { n: k + 1 })}
            className={`grid aspect-square place-items-center rounded-full border-2 ${k < filled ? 'animate-pop border-ink bg-brand text-ink' : 'border-dashed border-line-strong text-line-strong'}`}
            style={k < filled ? { animationDelay: `${k * 70}ms` } : undefined}
          >
            {k < filled ? <IconCheck size={16} strokeWidth={3} /> : <span className="text-xs font-bold">{k + 1}</span>}
          </li>
        ))}
      </ol>
      <p className={`mt-3 text-sm font-extrabold ${ready ? 'text-ready' : ''}`} aria-live="polite">
        {ready ? t('rewards.ready') : t('rewards.left', { count: goal - filled })}
      </p>
    </div>
  )
}
