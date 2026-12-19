import { cx } from './cx';

/*
 * Guilloche: the interlaced line work printed on ID cards and banknotes. Drawn as exact
 * geometry (rosette rings r(t) = a + b·cos(k·t + φ), and phase-shifted waves), never as an image,
 * so it stays crisp at any size and costs nothing to load. Used only behind patient identity.
 */
function rosette(cx0: number, cy0: number): string {
  const paths: string[] = [];
  const rings = 14;
  const k = 16;
  for (let i = 0; i < rings; i++) {
    const phase = (i * Math.PI) / (k * rings) * 2;
    const a = 62 + i * 3.2;
    const b = 10 + (i % 3) * 2;
    let d = '';
    for (let s = 0; s <= 240; s++) {
      const t = (s / 240) * Math.PI * 2;
      const r = a + b * Math.cos(k * t + phase * k);
      d += `${s ? 'L' : 'M'}${(cx0 + r * Math.cos(t)).toFixed(1)} ${(cy0 + r * Math.sin(t)).toFixed(1)}`;
    }
    paths.push(d + 'Z');
  }
  return paths.join('');
}

function waves(width: number, rows: number, top: number, gap: number): string {
  let d = '';
  for (let j = 0; j < rows; j++) {
    for (let x = 0; x <= width; x += 4) {
      const y = top + j * gap + 4 * Math.sin(x / 19 + j * 0.55) + 2 * Math.sin(x / 7.5 - j * 0.9);
      d += `${x ? 'L' : 'M'}${x} ${y.toFixed(1)}`;
    }
  }
  return d;
}

const ROSETTE = rosette(150, 150);
const WAVES = waves(640, 9, 18, 15);

export function Guilloche({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden
      focusable="false"
      viewBox="0 0 640 170"
      preserveAspectRatio="xMinYMid slice"
      className={cx(
        // Sits behind the name and the National ID (the start side), fading out before the
        // critical facts, which stay on a plain ground. Mirrored for Arabic.
        'pointer-events-none absolute start-0 top-0 h-full max-h-[14rem] w-[min(46rem,100%)] text-id-700 sm:max-h-none rtl:-scale-x-100',
        '[mask-image:linear-gradient(to_right,black_55%,transparent)]',
        className,
      )}
    >
      <g fill="none" stroke="currentColor" strokeWidth="0.8" opacity="0.28" vectorEffect="non-scaling-stroke">
        <path d={WAVES} />
        <path d={ROSETTE} transform="translate(250 -30)" />
      </g>
    </svg>
  );
}
