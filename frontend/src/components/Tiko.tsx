/**
 * TIKO — TraceBack's mascot, drawn as one reusable SVG so every page shows the
 * SAME character (based on the TraceBack logo): white rounded helmet, purple
 * headphones, dark visor face, star antenna, star badge, purple notebook and
 * magnifying glass.
 *
 * Expressions live on the visor (eyes, brows, mouth); gestures come from
 * swappable arm/prop layers. Movement is CSS-only and respects
 * prefers-reduced-motion.
 */
import type { CSSProperties } from 'react'

export type TikoMood =
  | 'idle' | 'thinking' | 'analysing' | 'mistake' | 'explaining'
  | 'encouraging' | 'celebrating' | 'try_again' | 'confused' | 'mastered'

const C = {
  violet: '#0F766E', violetLight: '#2DD4BF', lavender: '#E6F0EC', line: '#C2DCD5',
  visor: '#0F2B2E', visor2: '#19454B', star: '#F5C856', starEdge: '#E5A420',
  sky: '#1D5FA7', glass: '#CBE8E5', blush: '#F48B82', coral: '#DE5648', mint: '#1C855E',
}

type Eyes = 'wink' | 'open' | 'happy' | 'wide' | 'up' | 'focus' | 'star' | 'soft'
type Mouth = 'smile' | 'grin' | 'o' | 'wavy' | 'soft' | 'flat'
type RightArm = 'wave' | 'magnify' | 'point' | 'thumbs' | 'up' | 'rest' | 'chin' | 'reassure'

const LOOK: Record<TikoMood, { eyes: Eyes; mouth: Mouth; brows?: 'raised' | 'tilt' | 'soft'; arm: RightArm; book: boolean; anim: string }> = {
  idle:        { eyes: 'wink',  mouth: 'smile', arm: 'wave',     book: true,  anim: 'tiko-float' },
  thinking:    { eyes: 'up',    mouth: 'flat',  brows: 'soft',   arm: 'chin', book: true, anim: 'tiko-float' },
  analysing:   { eyes: 'focus', mouth: 'soft',  arm: 'magnify',  book: true,  anim: 'tiko-float' },
  mistake:     { eyes: 'wide',  mouth: 'o',     brows: 'raised', arm: 'point', book: true, anim: 'tiko-pop' },
  explaining:  { eyes: 'open',  mouth: 'grin',  arm: 'point',    book: true,  anim: 'tiko-float' },
  encouraging: { eyes: 'happy', mouth: 'grin',  arm: 'thumbs',   book: true,  anim: 'tiko-bounce' },
  celebrating: { eyes: 'star',  mouth: 'grin',  arm: 'up',       book: false, anim: 'tiko-jump' },
  try_again:   { eyes: 'soft',  mouth: 'smile', brows: 'soft',   arm: 'reassure', book: true, anim: 'tiko-float' },
  confused:    { eyes: 'open',  mouth: 'wavy',  brows: 'tilt',   arm: 'rest', book: true, anim: 'tiko-tilt' },
  mastered:    { eyes: 'happy', mouth: 'grin',  arm: 'up',       book: false, anim: 'tiko-jump' },
}

function Star({ x, y, r, fill = C.star, stroke = C.starEdge, rot = 0 }: { x: number; y: number; r: number; fill?: string; stroke?: string; rot?: number }) {
  const pts = Array.from({ length: 10 }, (_, i) => {
    const a = (Math.PI / 5) * i - Math.PI / 2
    const rr = i % 2 === 0 ? r : r * 0.48
    return `${x + rr * Math.cos(a)},${y + rr * Math.sin(a)}`
  }).join(' ')
  return <polygon points={pts} fill={fill} stroke={stroke} strokeWidth={r * 0.14} strokeLinejoin="round" transform={`rotate(${rot} ${x} ${y})`} />
}

function Eye({ kind, cx, cy, side }: { kind: Eyes; cx: number; cy: number; side: 'l' | 'r' }) {
  const w = 'white'
  switch (kind) {
    case 'wink':
      return side === 'l'
        ? <path d={`M${cx - 11} ${cy + 4} Q${cx} ${cy - 10} ${cx + 11} ${cy + 4}`} stroke={w} strokeWidth={6} fill="none" strokeLinecap="round" />
        : <g className="tiko-blink"><circle cx={cx} cy={cy} r={10.5} fill={w} /><circle cx={cx + 1} cy={cy + 1} r={5} fill={C.visor} /></g>
    case 'happy':
      return <path d={`M${cx - 11} ${cy + 4} Q${cx} ${cy - 10} ${cx + 11} ${cy + 4}`} stroke={w} strokeWidth={6} fill="none" strokeLinecap="round" />
    case 'soft':
      return <path d={`M${cx - 10} ${cy} Q${cx} ${cy + 7} ${cx + 10} ${cy}`} stroke={w} strokeWidth={5.5} fill="none" strokeLinecap="round" />
    case 'star':
      return <g className="tiko-twinkle"><Star x={cx} y={cy} r={12} fill={C.star} stroke="#fff" /></g>
    case 'wide':
      return <g><ellipse cx={cx} cy={cy} rx={10} ry={12} fill={w} /><circle cx={cx + (side === 'l' ? 2 : 2)} cy={cy + 1} r={5} fill={C.visor} /><circle cx={cx + 4} cy={cy - 3} r={2} fill={w} /></g>
    case 'up':
      return <g><ellipse cx={cx} cy={cy} rx={8.5} ry={10.5} fill={w} /><circle cx={cx + 3} cy={cy - 5} r={4.2} fill={C.visor} /></g>
    case 'focus':
      return side === 'r'
        ? <g className="tiko-blink"><ellipse cx={cx} cy={cy} rx={10} ry={11} fill={w} /><circle cx={cx + 3} cy={cy} r={5} fill={C.visor} /><circle cx={cx + 5} cy={cy - 3} r={1.8} fill={w} /></g>
        : <g className="tiko-blink"><ellipse cx={cx} cy={cy + 1} rx={8.5} ry={8} fill={w} /><circle cx={cx + 3} cy={cy + 1} r={4.2} fill={C.visor} /></g>
    default: // open
      return <g className="tiko-blink"><ellipse cx={cx} cy={cy} rx={8.5} ry={10.5} fill={w} /><circle cx={cx + 2} cy={cy - 3} r={2.6} fill={C.visor} opacity={0.35} /></g>
  }
}

function Mouth({ kind }: { kind: Mouth }) {
  const w = 'white'
  switch (kind) {
    case 'grin': return <path d="M106 131 Q120 149 134 131 Q120 136 106 131 Z" fill={w} stroke={w} strokeWidth={2} strokeLinejoin="round" />
    case 'o': return <ellipse cx={120} cy={137} rx={5} ry={6} fill="none" stroke={w} strokeWidth={4} />
    case 'wavy': return <path d="M106 137 q4.5 -5 9 0 t9 0 t9 0" fill="none" stroke={w} strokeWidth={4} strokeLinecap="round" />
    case 'soft': return <path d="M112 134 Q120 139 128 134" fill="none" stroke={w} strokeWidth={4.5} strokeLinecap="round" />
    case 'flat': return <path d="M113 137 L127 136" fill="none" stroke={w} strokeWidth={4.5} strokeLinecap="round" />
    default: return <path d="M108 132 Q120 144 132 132" fill="none" stroke={w} strokeWidth={5} strokeLinecap="round" />
  }
}

function Brows({ kind }: { kind?: 'raised' | 'tilt' | 'soft' }) {
  if (!kind) return null
  const s = { stroke: '#99E6DA', strokeWidth: 3.5, fill: 'none', strokeLinecap: 'round' as const }
  if (kind === 'raised') return <g><path d="M88 94 Q98 88 108 93" {...s} /><path d="M132 93 Q142 88 152 94" {...s} /></g>
  if (kind === 'tilt') return <g><path d="M89 97 L107 94" {...s} /><path d="M133 91 Q143 87 151 93" {...s} /></g>
  return <g><path d="M89 97 Q98 94 107 97" {...s} /><path d="M133 97 Q142 94 151 97" {...s} /></g>
}

function Limb({ x1, y1, x2, y2 }: { x1: number; y1: number; x2: number; y2: number }) {
  return (
    <g>
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={C.line} strokeWidth={15} strokeLinecap="round" />
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="white" strokeWidth={11} strokeLinecap="round" />
    </g>
  )
}

function Hand({ x, y }: { x: number; y: number }) {
  return <circle cx={x} cy={y} r={10} fill="white" stroke={C.line} strokeWidth={2.5} />
}

function Magnifier({ hx, hy, gx, gy }: { hx: number; hy: number; gx: number; gy: number }) {
  return (
    <g>
      <line x1={hx} y1={hy} x2={gx + (hx - gx) * 0.42} y2={gy + (hy - gy) * 0.42} stroke={C.visor} strokeWidth={7} strokeLinecap="round" />
      <circle cx={gx} cy={gy} r={19} fill={C.glass} fillOpacity={0.6} stroke={C.visor} strokeWidth={6.5} />
      <path d={`M${gx - 10} ${gy - 4} Q${gx - 8} ${gy - 11} ${gx - 1} ${gy - 12}`} stroke="white" strokeWidth={3.5} fill="none" strokeLinecap="round" opacity={0.9} />
    </g>
  )
}

function Notebook() {
  return (
    <g transform="rotate(-14 66 198)">
      <rect x={44} y={176} width={44} height={50} rx={5} fill="#0A524D" />
      <rect x={47} y={176} width={41} height={47} rx={4} fill={C.violet} />
      <rect x={86} y={178} width={3} height={44} fill="#E8F4F1" />
      <text x={66} y={207} textAnchor="middle" fontFamily="Poppins, sans-serif" fontWeight={700} fontSize={15} fill="white">√x</text>
    </g>
  )
}

function RightArm({ kind }: { kind: RightArm }) {
  switch (kind) {
    case 'wave':
      return <g className="tiko-wave" style={{ transformOrigin: '156px 176px' }}><Limb x1={156} y1={176} x2={176} y2={150} /><Hand x={178} y={146} /></g>
    case 'magnify':
      return <g className="tiko-magnify"><Limb x1={156} y1={178} x2={168} y2={170} /><Magnifier hx={170} hy={170} gx={196} gy={142} /><Hand x={170} y={170} /></g>
    case 'point':
      return <g className="tiko-point"><Limb x1={156} y1={176} x2={176} y2={168} /><Magnifier hx={178} hy={168} gx={212} gy={158} /><Hand x={178} y={168} /></g>
    case 'thumbs':
      return (
        <g className="tiko-thumb">
          <Limb x1={156} y1={178} x2={172} y2={164} />
          <rect x={168} y={140} width={10} height={20} rx={5} fill="white" stroke={C.line} strokeWidth={2.5} />
          <circle cx={174} cy={164} r={11} fill="white" stroke={C.line} strokeWidth={2.5} />
        </g>
      )
    case 'up':
      return <g><Limb x1={156} y1={174} x2={180} y2={140} /><Hand x={182} y={136} /></g>
    case 'chin':
      return <g><Limb x1={156} y1={180} x2={150} y2={168} /><Hand x={148} y={164} /></g>
    case 'reassure':
      return <g className="tiko-wave-soft" style={{ transformOrigin: '156px 178px' }}><Limb x1={156} y1={178} x2={178} y2={166} /><Hand x={181} y={164} /></g>
    default:
      return <g><Limb x1={156} y1={180} x2={166} y2={198} /><Hand x={168} y={201} /></g>
  }
}

function Extras({ mood }: { mood: TikoMood }) {
  if (mood === 'thinking') {
    return (
      <g className="tiko-thought">
        <circle cx={182} cy={64} r={4} fill="white" stroke={C.line} strokeWidth={2} />
        <circle cx={194} cy={50} r={6} fill="white" stroke={C.line} strokeWidth={2} />
        <ellipse cx={212} cy={28} rx={26} ry={18} fill="white" stroke={C.line} strokeWidth={2.5} />
        <text x={200} y={34} fontSize={14} fontWeight={700} fill={C.violet} fontFamily="Poppins">x²</text>
        <text x={220} y={30} fontSize={13} fontWeight={700} fill={C.sky} fontFamily="Poppins">π</text>
      </g>
    )
  }
  if (mood === 'mistake') {
    return (
      <g className="tiko-rays">
        <path d="M196 70 L206 56" stroke={C.star} strokeWidth={5} strokeLinecap="round" />
        <path d="M206 84 L222 78" stroke={C.star} strokeWidth={5} strokeLinecap="round" />
        <path d="M184 62 L186 46" stroke={C.star} strokeWidth={5} strokeLinecap="round" />
      </g>
    )
  }
  if (mood === 'confused') {
    return <text className="tiko-q" x={196} y={74} fontSize={34} fontWeight={800} fill={C.violet} fontFamily="Nunito">?</text>
  }
  if (mood === 'celebrating' || mood === 'mastered') {
    const bits = [
      [30, 40, C.coral], [204, 36, C.sky], [24, 120, C.mint], [214, 112, C.violet], [52, 18, C.star], [190, 14, C.coral],
    ] as const
    return (
      <g>
        {bits.map(([x, y, c], i) => (
          <rect key={i} x={x} y={y} width={8} height={4} rx={2} fill={c} className="tiko-confetti" style={{ animationDelay: `${i * 0.18}s` } as CSSProperties} transform={`rotate(${i * 37} ${x} ${y})`} />
        ))}
        <g className="tiko-twinkle"><Star x={36} y={78} r={8} /></g>
        <g className="tiko-twinkle" style={{ animationDelay: '.5s' }}><Star x={206} y={74} r={7} /></g>
      </g>
    )
  }
  if (mood === 'encouraging' || mood === 'try_again') {
    return <g className="tiko-twinkle"><Star x={200} y={72} r={7} /></g>
  }
  return null
}

function Cap() {
  return (
    <g>
      <polygon points="120,30 168,46 120,62 72,46" fill={C.visor} />
      <path d="M92 52 L92 66 Q120 78 148 66 L148 52 L120 62 Z" fill="#0A1F22" />
      <path d="M120 46 L160 54 L160 74" stroke={C.star} strokeWidth={3} fill="none" />
      <circle cx={160} cy={76} r={4.5} fill={C.star} />
    </g>
  )
}

export interface TikoProps {
  mood?: TikoMood
  size?: number | string
  className?: string
  orbit?: boolean
  still?: boolean
  title?: string
}

export default function Tiko({ mood = 'idle', size = 160, className = '', orbit = false, still = false, title }: TikoProps) {
  const look = LOOK[mood]
  const tilt = mood === 'confused' ? 'rotate(-7 120 120)' : mood === 'thinking' ? 'rotate(4 120 120)' : undefined
  return (
    <svg
      viewBox="0 0 240 240"
      width={size}
      height={size}
      className={`tiko ${still ? '' : look.anim} ${className}`}
      role="img"
      aria-label={title ?? `TIKO the tutor robot (${mood.replace('_', ' ')})`}
    >
      <defs>
        <linearGradient id="tk-head" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#E6F0EC" />
        </linearGradient>
        <linearGradient id="tk-visor" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={C.visor2} />
          <stop offset="1" stopColor={C.visor} />
        </linearGradient>
        <radialGradient id="tk-body" cx=".4" cy=".3" r=".8">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#DFECE8" />
        </radialGradient>
      </defs>

      {orbit && (
        <g opacity={0.55}>
          <path d="M18 150 Q10 90 70 70" stroke="#7ADDD0" strokeWidth={10} fill="none" strokeLinecap="round" />
          <path d="M222 120 Q236 186 170 214" stroke="#7ADDD0" strokeWidth={10} fill="none" strokeLinecap="round" />
        </g>
      )}

      <Extras mood={mood} />

      {/* body + feet */}
      <ellipse cx={104} cy={224} rx={13} ry={7} fill="white" stroke={C.line} strokeWidth={2.5} />
      <ellipse cx={138} cy={224} rx={13} ry={7} fill="white" stroke={C.line} strokeWidth={2.5} />
      <ellipse cx={120} cy={192} rx={40} ry={33} fill="url(#tk-body)" stroke={C.line} strokeWidth={2.5} />
      <path d="M86 176 Q120 192 154 176" stroke={C.violet} strokeWidth={5} fill="none" strokeLinecap="round" />
      <Star x={134} y={198} r={11} />

      {/* left arm (+ notebook) */}
      {look.book ? (
        <g><Limb x1={84} y1={182} x2={84} y2={200} /><Notebook /><Hand x={88} y={206} /></g>
      ) : (
        <g><Limb x1={84} y1={174} x2={60} y2={140} /><Hand x={58} y={136} /></g>
      )}

      <g transform={tilt}>
        {/* antenna (hidden under the graduation cap) */}
        {mood !== 'mastered' && <>
        <path d="M120 60 C118 46 128 40 126 28" stroke={C.visor} strokeWidth={5} fill="none" strokeLinecap="round" />
        <g className="tiko-antenna" style={{ transformOrigin: '126px 22px' }}><Star x={126} y={22} r={14} /></g>
        </>}
        {/* ears */}
        <ellipse cx={46} cy={118} rx={16} ry={25} fill={C.violet} />
        <ellipse cx={42} cy={118} rx={9} ry={16} fill={C.violetLight} />
        <ellipse cx={194} cy={118} rx={14} ry={23} fill={C.violet} />
        {/* head */}
        <rect x={48} y={58} width={144} height={114} rx={56} fill="url(#tk-head)" stroke={C.line} strokeWidth={2.5} />
        <path d="M60 98 Q120 40 180 98" stroke={C.violet} strokeWidth={7} fill="none" strokeLinecap="round" />
        <ellipse cx={120} cy={60} rx={12} ry={6} fill={C.violet} />
        {/* visor face */}
        <rect x={64} y={80} width={112} height={76} rx={36} fill="url(#tk-visor)" />
        <path d="M80 92 Q120 78 160 92" stroke="white" strokeOpacity={0.14} strokeWidth={7} fill="none" strokeLinecap="round" />
        <Brows kind={look.brows} />
        <Eye kind={look.eyes} cx={98} cy={114} side="l" />
        <Eye kind={look.eyes} cx={142} cy={114} side="r" />
        <Mouth kind={look.mouth} />
        <g stroke={C.blush} strokeWidth={3} strokeLinecap="round" opacity={0.85}>
          <path d="M78 128 l-2 4" /><path d="M84 128 l-2 4" />
          <path d="M158 128 l-2 4" /><path d="M164 128 l-2 4" />
        </g>
        {mood === 'mastered' && <Cap />}
      </g>

      <RightArm kind={look.arm} />
    </svg>
  )
}
