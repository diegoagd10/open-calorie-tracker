import { useId } from 'react'
import type { ContainerDrawing } from '../_lib/container-drawing.model'

const FIRST: ContainerDrawing = {
  shape: 'bottle',
  width: 32,
  height: 74,
  tall: 27,
  top: 24,
  cap: 'M10.5 2h11a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z',
  body: 'M11.500 9h9v4c0 6 8.500 7 8.500 15v39a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5V28c0-8 8.500-9 8.500-15z',
  marks: 'M3 37h26M3 52h26',
}

const DRAWINGS: ContainerDrawing[] = [
  FIRST,
  {
    shape: 'flask',
    width: 42,
    height: 78,
    tall: 25,
    top: 27,
    cap: 'M10 9h22a2 2 0 0 1 2 2v6H8v-6a2 2 0 0 1 2-2zM14 9a7 7 0 0 1 14 0',
    body: 'M10 17h22c5 3 7.500 6 7.500 11v43a5 5 0 0 1-5 5h-27a5 5 0 0 1-5-5V28c0-5 2.500-8 7.500-11z',
    marks: 'M31.500 38h8M34.500 48h5M31.500 58h8',
  },
  {
    shape: 'glass',
    width: 34,
    height: 48,
    tall: 23,
    top: 10,
    cap: '',
    body: 'M3 3h28l-3.500 41a2 2 0 0 1-2 2h-17a2 2 0 0 1-2-2z',
    marks: '',
  },
  {
    shape: 'mug',
    width: 49,
    height: 42,
    tall: 19,
    top: 9,
    cap: 'M34 11h4a7 7 0 0 1 0 17h-4',
    body: 'M3 3h31v30a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6z',
    marks: '',
  },
  {
    shape: 'jug',
    width: 56,
    height: 76,
    tall: 17,
    top: 28,
    cap: 'M15 2h13a1 1 0 0 1 1 1v6H14V3a1 1 0 0 1 1-1zM37 20h8c4 0 6 2 6 6v16c0 4-2 6-6 6',
    body: 'M15 9h13v5l12 11c2 2 3 4 3 7v37a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5V30c0-3 1-5 3-7l9-9z',
    marks: 'M3 42h9M3 56h9',
  },
]

type ContainerArtProps = {
  shape: string
  size: number
  scale: number
  level?: number
  sips?: number
}

export function ContainerArt({ shape, size, scale, level = 1, sips = 0 }: ContainerArtProps) {
  const clip = useId()
  const { width, height, tall, top, cap, body, marks } =
    DRAWINGS.find((drawing) => drawing.shape === shape) ?? FIRST
  const shown = scale * Math.max(34, Math.min(82, tall * Math.cbrt(size)))
  const bottom = height - 2
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
      width={(shown * width) / height}
      height={shown}
      className="shrink-0 text-drink"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <clipPath id={clip}>
        <path d={body} />
      </clipPath>
      <path d={cap} className={shape === 'mug' ? 'fill-none' : 'fill-page'} />
      <g clipPath={`url(#${clip})`} stroke="none">
        <rect width={width} height={height} className="fill-page" />
        <rect
          key={sips}
          y={bottom - Math.max(0, Math.min(1, level)) * (bottom - top)}
          width={width}
          height={height}
          className={
            sips > 0
              ? 'fill-water transition-[y] duration-500 motion-safe:animate-sip'
              : 'fill-water transition-[y] duration-500'
          }
        />
      </g>
      <path d={marks} opacity="0.6" />
      <path d={body} />
    </svg>
  )
}
