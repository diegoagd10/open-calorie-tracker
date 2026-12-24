import type { FoodDrawing } from '../_lib/food-drawing.model'

type FoodArtProps = { name: string; size: 'icon' | 'row' | 'cell' | 'main' }

const DRAWINGS: FoodDrawing[] = [
  {
    matches: /tomato/i,
    tint: '#d9482b',
    drawing: (
      <>
        <path d="M24 14c12-5 19 3 19 12 0 10-8 17-19 17S5 36 5 26c0-9 7-17 19-12z" fill="#dd4a30" />
        <path
          d="M24 15c-2-3-7-4-11-2 3 1 4 3 5 6l6-3 6 3c1-3 2-5 5-6-4-2-9-1-11 2zm0 0V7"
          fill="#5f9a3f"
        />
        <path d="M11 26c0-3 1-5 3-6" stroke="#fff" opacity=".7" />
      </>
    ),
  },
  {
    matches: /\b(beef|steak|meat|pork)\b/i,
    tint: '#8a4b3a',
    drawing: (
      <>
        <path
          d="M9 13c7-8 21-7 28 1 6 7 7 16 2 21-4 4-9 1-14 3-6 3-13 4-17-1-3-4 0-8 0-12S6 17 9 13z"
          fill="#f3d3bd"
        />
        <path
          d="M13 16c6-6 16-5 21 1 4 5 5 11 2 14-3 2-8 0-12 2-5 2-9 3-11 0-2-3 0-6 0-9s-2-5 0-8z"
          fill="#b4513f"
          stroke="none"
        />
        <path d="M19 17c3 3 3 7 1 11M27 17c3 3 4 7 3 11" stroke="#f3d3bd" />
      </>
    ),
  },
  {
    matches: /cheese|cheddar|mozzarella/i,
    tint: '#f0b429',
    drawing: (
      <>
        <path d="M5 24 32 9c6 2 11 8 11 15z" fill="#ffd968" />
        <path d="M5 24h38v15H5z" fill="#f6bb35" />
        <path d="M14 39a5 5 0 0 1 10 0zM30 24a4.500 4.500 0 0 0 9 0z" fill="#d9952a" />
        <circle cx="14" cy="30" r="2.500" fill="#d9952a" />
      </>
    ),
  },
  {
    matches: /\b(bun|bread|toast|bagel|roll)\b/i,
    tint: '#d99a4e',
    drawing: (
      <>
        <path d="M5 26C5 14 13 8 24 8s19 6 19 18z" fill="#dd9a4a" />
        <path d="M6 31h36v2c0 4-3 7-7 7H13c-4 0-7-3-7-7z" fill="#dd9a4a" />
        <path d="M4 28.500h40" stroke="#fbe3b8" strokeWidth="4" />
        <path d="M15 17l2-1M24 14h2M32 18l2 1M21 21h2" stroke="#fff3d6" strokeWidth="2.600" />
      </>
    ),
  },
  {
    matches: /\b(oats?|oatmeal|porridge|cereal|granola)\b/i,
    tint: '#d8bf94',
    drawing: (
      <>
        <path d="M29 20 39 5" stroke="#aeb9b4" strokeWidth="4" />
        <path d="M8 25c1-6 6-9 11-8 5-4 12-2 14 1 4 0 7 3 7 7z" fill="#e6cd9f" />
        <path d="M16 21l3-1M24 19l3 1M31 22l3-1" stroke="#a47c46" />
        <path d="M5 25h38c0 9-6 16-13 17H18C11 41 5 34 5 25z" fill="#4f9383" />
        <path d="M11 31c1 3 3 5 5 6.5" stroke="#fff" opacity=".6" />
      </>
    ),
  },
  {
    matches: /berr(y|ies)/i,
    tint: '#4a5fb8',
    drawing: (
      <>
        <g transform="translate(24 15)">
          <circle r="10" fill="#5870cc" />
          <path
            d="M-4-2l3 1 1-3 1 3 3-1-2 3 2 3-3-1-1 3-1-3-3 1 2-3z"
            fill="#2f3f8f"
            stroke="none"
          />
        </g>
        <g transform="translate(14 31)">
          <circle r="10" fill="#5870cc" />
          <path
            d="M-4-2l3 1 1-3 1 3 3-1-2 3 2 3-3-1-1 3-1-3-3 1 2-3z"
            fill="#2f3f8f"
            stroke="none"
          />
        </g>
        <g transform="translate(33 32)">
          <circle r="10" fill="#5870cc" />
          <path
            d="M-4-2l3 1 1-3 1 3 3-1-2 3 2 3-3-1-1 3-1-3-3 1 2-3z"
            fill="#2f3f8f"
            stroke="none"
          />
        </g>
      </>
    ),
  },
  {
    matches: /\b(latte|coffee|cappuccino|espresso|mocha)\b/i,
    tint: '#b98a63',
    drawing: (
      <>
        <path d="M36 23h3c6 0 6 11-1 11h-3" />
        <path d="M8 19h29v13c0 6-4 10-9 10H17c-5 0-9-4-9-10z" fill="#fdf9f0" />
        <path d="M8 19h29v6c-5 3-9-1-14 1s-10 2-15-1z" fill="#b57f52" />
        <path d="M17 13c-3-3 2-4 0-8M27 13c-3-3 2-4 0-8" stroke="#a08d7d" />
      </>
    ),
  },
  {
    matches: /chicken|turkey/i,
    tint: '#e3b27a',
    drawing: (
      <>
        <path d="m25 29-9 9c1 4-4 6-6 3-4-1-3-7 1-6l9-9z" fill="#fdf6e6" />
        <path d="M21 13c6-8 17-8 21-1 4 8 0 18-9 21-6 2-12 0-14-4s-3-10 2-16z" fill="#d98f47" />
        <path d="M26 16c3-3 7-3 9-1" stroke="#fff" opacity=".7" />
      </>
    ),
  },
  {
    matches: /(^|\W)rice($|\W)/i,
    tint: '#c9b98d',
    drawing: (
      <>
        <path d="M7 25C8 14 15 9 24 9s16 5 17 16z" fill="#fffdf6" />
        <path d="M16 19l3-1M23 14l2 1M29 19l3 1M22 21h3M33 15l1 1" stroke="#b7a679" />
        <path d="M5 25h38c0 9-6 16-13 17H18C11 41 5 34 5 25z" fill="#c9523c" />
        <path d="M11 31c1 3 3 5 5 6.5" stroke="#fff" opacity=".6" />
      </>
    ),
  },
  {
    matches: /yogh?urt|\bskyr\b/i,
    tint: '#8fb2d6',
    drawing: (
      <>
        <path d="M9 14h30l-4 26c0 2-2 3-4 3H17c-2 0-4-1-4-3z" fill="#fdfdfb" />
        <path d="M10.500 23h27l-2 12h-23z" fill="#6f9fd0" />
        <path d="M6 9h36v5H6z" fill="#dfe7ef" />
        <path d="M20 29c2-3 6-3 8 0-2 3-6 3-8 0z" fill="#fff" stroke="none" />
      </>
    ),
  },
  {
    matches: /\b(almonds?|nuts?|walnuts?|cashews?|peanuts?)\b/i,
    tint: '#a8703f',
    drawing: (
      <>
        <path d="M21 6c8 6 11 15 7 22-3 5-11 6-15 1-5-6-1-16 8-23z" fill="#bf8048" />
        <path d="M20 13c-3 5-4 9-3 14M23 16c1 4 1 7 0 10" stroke="#7b4a22" />
        <path d="M42 22c2 9-1 17-8 20-5 2-11-1-11-7 0-8 8-13 19-13z" fill="#cf9259" />
        <path d="M37 27c-5 2-7 5-8 9" stroke="#7b4a22" />
      </>
    ),
  },
  {
    matches: /\b(eggs?|omelet(te)?)\b/i,
    tint: '#f7cf5a',
    drawing: (
      <>
        <path
          d="M17 9c7-5 13 0 18 3 7 3 9 9 7 15-1 6-6 6-10 11-4 6-13 6-17 1-3-4-9-6-10-12S9 14 17 9z"
          fill="#fffefa"
        />
        <circle cx="24" cy="24" r="8.500" fill="#f9b52c" />
        <path d="M19.500 23c.5-2 2-3 3.500-3" stroke="#fff" />
      </>
    ),
  },
  {
    matches: /\b(salmon|fish|tuna|cod|trout)\b/i,
    tint: '#ee8468',
    drawing: (
      <>
        <path d="M32 24 44 14c-1 7-1 13 0 20z" fill="#dd6a50" />
        <path d="M4 25c6-10 22-14 32-1-8 14-25 13-32 1z" fill="#f28d72" />
        <path d="M15 16c4 5 4 12 0 17M22 21c2 2 2 5 0 7M27 21c2 2 2 5 0 7" stroke="#b8482f" />
        <circle cx="10.500" cy="23" r="1.600" fill="currentColor" stroke="none" />
      </>
    ),
  },
  {
    matches: /potato|fries/i,
    tint: '#c79d4f',
    drawing: (
      <>
        <path d="M21 9c8-5 19-1 21 8s-4 17-12 16-18-1-18-9 3-11 9-15z" fill="#d6aa5c" />
        <path d="M8 26c5-6 14-4 19 0s5 12-2 15-15 2-19-3c-2-4-1-9 2-12z" fill="#e6c078" />
        <path d="M13 31h1M20 35h1M18 29h1M30 15h1M35 22h1" stroke="#8a6425" strokeWidth="2.600" />
      </>
    ),
  },
  {
    matches: /pasta|spaghetti|noodle|macaroni|lasagna/i,
    tint: '#e0a64a',
    drawing: (
      <>
        <path d="M7 25c0-7 5-11 10-9 3-6 12-6 15 0 6-1 9 4 9 9z" fill="#f5d27c" />
        <path d="M12 25c0-6 7-7 8-1M20 24c0-8 9-8 10 0M29 25c0-5 6-6 7-1" stroke="#b9832c" />
        <path d="M18 14c1-5 11-5 12 0 0 4-3 3-6 3s-6 1-6-3z" fill="#cf4a30" />
        <path d="M5 25h38c0 9-6 16-13 17H18C11 41 5 34 5 25z" fill="#5b74ad" />
        <path d="M11 31c1 3 3 5 5 6.5" stroke="#fff" opacity=".6" />
      </>
    ),
  },
]

const drawingOf = (name: string): FoodDrawing | undefined =>
  DRAWINGS.find(({ matches }) => matches.test(name))

export function FoodArt({ name, size }: FoodArtProps) {
  return (
    <svg
      viewBox="0 0 48 48"
      aria-hidden="true"
      className={
        size === 'main'
          ? 'h-20 min-h-0 w-auto shrink text-outline'
          : size === 'cell'
            ? 'h-12 min-h-0 w-auto shrink text-outline'
            : size === 'row'
              ? 'size-10 shrink-0 text-outline'
              : 'size-9 shrink-0 text-outline'
      }
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {drawingOf(name)?.drawing ?? (
        <>
          <path d="M10 9l4 3 4-3 4 3 4-3 4 3 4-3 4 3v31H10z" fill="#d8b384" />
          <path d="M10 37h28" opacity=".5" />
          <text
            x="24"
            y="31"
            textAnchor="middle"
            fontSize="16"
            fontWeight="700"
            fill="#43352c"
            stroke="none"
          >
            {name.trim().charAt(0).toUpperCase()}
          </text>
        </>
      )}
    </svg>
  )
}

type FoodTintProps = { name: string }

export function FoodTint({ name }: FoodTintProps) {
  return (
    <svg aria-hidden="true" className="absolute inset-0 size-full">
      <rect
        width="100%"
        height="100%"
        fill={drawingOf(name)?.tint ?? '#7fa06a'}
        fillOpacity="0.22"
      />
    </svg>
  )
}
