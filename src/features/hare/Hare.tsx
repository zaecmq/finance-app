import { AnimatePresence, motion, type Transition } from 'motion/react'
import { useEffect, useState } from 'react'
import type { Reaction } from './store'

/**
 * The app's mascot: a cartoon hare drawn in SVG, every part animated separately
 * so one drawing can show all reactions (see store.ts).
 */
const C = {
  body: '#B9A6F5',
  shade: '#9F88EE',
  belly: '#F4EFFF',
  ear: '#F9A8D4',
  cheek: '#F9A8D4',
  ink: '#1E1B2E',
  nose: '#F472B6',
}

const loop = (duration: number, delay = 0): Transition => ({
  duration,
  delay,
  repeat: Infinity,
  ease: 'easeInOut',
})

export function Hare({
  reaction,
  tick = 0,
  size = 72,
  className,
  face = false,
}: {
  reaction: Reaction
  /** only the head (the assistant's avatar) */
  face?: boolean
  /** changes when the same reaction should play again */
  tick?: number
  size?: number
  className?: string
}) {
  // blink now and then while idle
  const [blink, setBlink] = useState(false)
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>
    const next = () => {
      t = setTimeout(
        () => {
          setBlink(true)
          setTimeout(() => setBlink(false), 140)
          next()
        },
        2500 + Math.random() * 3000,
      )
    }
    next()
    return () => clearTimeout(t)
  }, [])

  const r = reaction
  const closedHappy = r === 'happy' || r === 'celebrate' || r === 'love'
  const closedSleep = r === 'sleepy'
  const eyesClosed = blink && !closedHappy && !closedSleep && r !== 'surprised'

  // body: bounce for joy, droop when sad
  const body =
    r === 'happy' || r === 'celebrate'
      ? { y: [0, -10, 0, -6, 0], transition: { duration: 0.9, repeat: r === 'celebrate' ? 2 : 1 } }
      : r === 'surprised'
        ? { y: [0, -6, 0], transition: { duration: 0.35 } }
        : r === 'sad' || r === 'sleepy'
          ? { y: 3, transition: { duration: 0.5 } }
          : { y: [0, -1.2, 0], transition: loop(3.2) }

  // ears: up when surprised, down when sad / worried / sleepy, twitch while idle
  const earL =
    r === 'surprised'
      ? { rotate: -4 }
      : r === 'sad' || r === 'sleepy'
        ? { rotate: -48 }
        : r === 'worried'
          ? { rotate: -30 }
          : r === 'idle'
            ? { rotate: [-12, -12, -18, -12], transition: loop(5, 1) }
            : { rotate: -12 }
  const earR =
    r === 'surprised'
      ? { rotate: 4 }
      : r === 'sad' || r === 'sleepy'
        ? { rotate: 48 }
        : r === 'worried'
          ? { rotate: 30 }
          : r === 'thinking'
            ? { rotate: [12, 22, 12], transition: loop(1.6) }
            : { rotate: 12 }

  // right paw: wave, point, chin, eyes
  const armR =
    r === 'wave'
      ? { rotate: [-140, -110, -140, -110, -140], transition: { duration: 1.2 } }
      : r === 'explain'
        ? { rotate: -75 }
        : r === 'thinking'
          ? { rotate: -150, x: -10, y: -4 }
          : r === 'shy'
            ? { rotate: -168, x: -13, y: -17 }
            : r === 'celebrate'
              ? { rotate: [-150, -120, -150], transition: { duration: 0.5, repeat: 3 } }
              : { rotate: 0 }
  const armL =
    r === 'shy'
      ? { rotate: 168, x: 13, y: -17 }
      : r === 'celebrate'
        ? { rotate: [150, 120, 150], transition: { duration: 0.5, repeat: 3 } }
        : r === 'worried'
          ? { rotate: 30 }
          : { rotate: 0 }

  const mouth = closedHappy
    ? 'M52 82 Q60 93 68 82 Z'
    : r === 'surprised'
      ? null
      : r === 'sad' || r === 'worried'
        ? 'M53 88 Q60 82 67 88'
        : r === 'sleepy'
          ? 'M56 86 L64 86'
          : 'M53 83 Q60 89 67 83'

  const pupil = r === 'thinking' ? { y: -2, x: 1.5 } : r === 'explain' ? { x: 2 } : { x: 0, y: 0 }

  return (
    <motion.svg
      viewBox={face ? '8 -6 104 110' : '0 0 120 150'}
      width={size}
      height={face ? size * (110 / 104) : size * 1.25}
      className={className}
      role="img"
      aria-hidden
      key={tick}
      style={{ overflow: face ? 'hidden' : 'visible' }}
    >
      <motion.g animate={body}>
        {/* ears (rotate around their base) */}
        <motion.g
          style={{ originX: 0.5, originY: 1 }}
          animate={earL}
          transition={{ type: 'spring', stiffness: 200, damping: 12 }}
        >
          <ellipse cx="44" cy="26" rx="10" ry="27" fill={C.body} />
          <ellipse cx="44" cy="28" rx="5" ry="19" fill={C.ear} />
        </motion.g>
        <motion.g
          style={{ originX: 0.5, originY: 1 }}
          animate={earR}
          transition={{ type: 'spring', stiffness: 200, damping: 12 }}
        >
          <ellipse cx="76" cy="26" rx="10" ry="27" fill={C.body} />
          <ellipse cx="76" cy="28" rx="5" ry="19" fill={C.ear} />
        </motion.g>

        {/* body, belly, feet, tail */}
        <circle cx="90" cy="122" r="7" fill={C.belly} />
        <ellipse cx="60" cy="113" rx="30" ry="28" fill={C.body} />
        <ellipse cx="60" cy="119" rx="18" ry="18" fill={C.belly} />
        <ellipse cx="46" cy="139" rx="11" ry="6" fill={C.shade} />
        <ellipse cx="74" cy="139" rx="11" ry="6" fill={C.shade} />

        {/* head */}
        <circle cx="60" cy="70" r="30" fill={C.body} />
        <ellipse
          cx="42"
          cy="81"
          rx="5.5"
          ry="3.2"
          fill={C.cheek}
          opacity={r === 'shy' || r === 'love' ? 0.95 : 0.6}
        />
        <ellipse
          cx="78"
          cy="81"
          rx="5.5"
          ry="3.2"
          fill={C.cheek}
          opacity={r === 'shy' || r === 'love' ? 0.95 : 0.6}
        />

        {/* eyebrows when worried */}
        {(r === 'worried' || r === 'sad') && (
          <g stroke={C.ink} strokeWidth="2" strokeLinecap="round">
            <path d="M44 61 L52 57" />
            <path d="M76 61 L68 57" />
          </g>
        )}

        {/* eyes */}
        {closedHappy ? (
          <g stroke={C.ink} strokeWidth="2.6" strokeLinecap="round" fill="none">
            <path d="M45 70 Q49 64 53 70" />
            <path d="M67 70 Q71 64 75 70" />
          </g>
        ) : closedSleep || eyesClosed ? (
          <g stroke={C.ink} strokeWidth="2.4" strokeLinecap="round">
            <path d="M45 69 Q49 72 53 69" fill="none" />
            <path d="M67 69 Q71 72 75 69" fill="none" />
          </g>
        ) : (
          <motion.g
            animate={r === 'surprised' ? { scale: 1.25 } : { scale: 1 }}
            style={{ originX: 0.5, originY: 0.5 }}
          >
            <ellipse cx="49" cy="68" rx="4.2" ry="5.6" fill={C.ink} />
            <ellipse cx="71" cy="68" rx="4.2" ry="5.6" fill={C.ink} />
            <motion.g animate={pupil}>
              <circle cx="50.5" cy="65.8" r="1.6" fill="#fff" />
              <circle cx="72.5" cy="65.8" r="1.6" fill="#fff" />
            </motion.g>
          </motion.g>
        )}

        {/* nose and mouth */}
        <path d="M57 76 Q60 74 63 76 Q60 80 57 76 Z" fill={C.nose} />
        {mouth === null ? (
          <ellipse cx="60" cy="87" rx="3.2" ry="4.2" fill={C.ink} />
        ) : closedHappy ? (
          <path d={mouth} fill={C.ink} />
        ) : (
          <path d={mouth} stroke={C.ink} strokeWidth="2.2" strokeLinecap="round" fill="none" />
        )}

        {/* paws (rotate around the shoulders) */}
        <motion.g
          style={{ originX: 0.5, originY: 0.05 }}
          animate={armL}
          transition={{ type: 'spring', stiffness: 180, damping: 14 }}
        >
          <ellipse cx="36" cy="110" rx="7" ry="11" fill={C.shade} />
        </motion.g>
        <motion.g
          style={{ originX: 0.5, originY: 0.05 }}
          animate={armR}
          transition={{ type: 'spring', stiffness: 180, damping: 14 }}
        >
          <ellipse cx="84" cy="110" rx="7" ry="11" fill={C.shade} />
        </motion.g>
      </motion.g>

      {/* extras */}
      <AnimatePresence>
        {r === 'celebrate' &&
          Array.from({ length: 12 }, (_, i) => (
            <motion.rect
              key={`c${i}`}
              x={10 + ((i * 37) % 100)}
              y={-10}
              width="5"
              height="8"
              rx="1.5"
              fill={['#A78BFA', '#F472B6', '#34D399', '#FBBF24', '#60A5FA'][i % 5]}
              initial={{ y: -10, opacity: 1, rotate: 0 }}
              animate={{ y: 150, opacity: [1, 1, 0], rotate: 360 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.4 + (i % 4) * 0.2, delay: (i % 6) * 0.12, repeat: 1 }}
            />
          ))}
        {r === 'worried' && (
          <motion.path
            key="sweat"
            d="M90 52 Q94 60 90 63 Q86 60 90 52 Z"
            fill="#7DD3FC"
            initial={{ y: -4, opacity: 0 }}
            animate={{ y: [0, 6, 0], opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={loop(1.4)}
          />
        )}
        {r === 'sad' && (
          <motion.ellipse
            key="tear"
            cx="49"
            cy="76"
            rx="2"
            ry="3"
            fill="#7DD3FC"
            initial={{ y: 0, opacity: 0 }}
            animate={{ y: [0, 14], opacity: [1, 0] }}
            exit={{ opacity: 0 }}
            transition={loop(1.6)}
          />
        )}
        {r === 'surprised' && (
          <motion.text
            key="bang"
            x="96"
            y="34"
            fontSize="22"
            fontWeight="800"
            fill="#FBBF24"
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            exit={{ opacity: 0 }}
          >
            !
          </motion.text>
        )}
        {r === 'thinking' &&
          [0, 1, 2].map((i) => (
            <motion.circle
              key={`d${i}`}
              cx={96 + i * 7}
              cy={36 - i * 5}
              r={2.5 + i * 0.6}
              fill="#C4B5FD"
              animate={{ opacity: [0.2, 1, 0.2] }}
              exit={{ opacity: 0 }}
              transition={loop(1.2, i * 0.2)}
            />
          ))}
        {r === 'sleepy' &&
          [0, 1].map((i) => (
            <motion.text
              key={`z${i}`}
              x={92 + i * 8}
              y={40 - i * 10}
              fontSize={11 + i * 4}
              fontWeight="700"
              fill="#C4B5FD"
              animate={{ y: [0, -8], opacity: [0, 1, 0] }}
              exit={{ opacity: 0 }}
              transition={loop(2, i * 0.6)}
            >
              z
            </motion.text>
          ))}
        {r === 'love' && (
          <motion.path
            key="heart"
            d="M98 40 C98 34 106 34 106 40 C106 34 114 34 114 40 C114 47 106 52 106 54 C106 52 98 47 98 40 Z"
            fill="#F472B6"
            initial={{ scale: 0, y: 6 }}
            animate={{ scale: [1, 1.15, 1], y: -4 }}
            exit={{ opacity: 0 }}
            transition={loop(0.9)}
          />
        )}
        {r === 'explain' && (
          <motion.path
            key="spark"
            d="M108 82 L111 89 L118 92 L111 95 L108 102 L105 95 L98 92 L105 89 Z"
            fill="#FBBF24"
            animate={{ scale: [0.8, 1.1, 0.8], rotate: [0, 20, 0] }}
            exit={{ opacity: 0 }}
            transition={loop(1.2)}
          />
        )}
      </AnimatePresence>
    </motion.svg>
  )
}
