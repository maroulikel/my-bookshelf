// An empty screen with a small 3D illustration, a title, a line of text and (optionally) the next
// step. Scenes are drawn in isometric 3D from the drawn-example colours (wood and book covers),
// with darker sides mixed towards ink, so they match the add-a-book examples.
//   <EmptyState scene="shelf" | "friends" | "search" title text action={<Button …/>} />
export default function EmptyState({ scene = 'shelf', title, text, action, role }) {
  const Scene = SCENES[scene] || ShelfScene;
  return (
    <div className="empty-state" role={role}>
      <svg className="empty-art" viewBox="0 0 240 170" aria-hidden="true" focusable="false">
        <Scene />
      </svg>
      {title && <h2 className="empty-title">{title}</h2>}
      {text && <p className="empty-text">{text}</p>}
      {action && <div className="empty-action">{action}</div>}
    </div>
  );
}

// While the book's details are being read from the photos: a book, and a magnifying glass gliding
// over its cover. (Reduced motion: the glass stays still.)
export function ReadingArt() {
  const o = [120, 128];
  return (
    <svg className="empty-art reading-art" viewBox="0 0 240 170" aria-hidden="true" focusable="false">
      <ellipse className="iso-ground" cx="122" cy="160" rx="70" ry="8" />
      <StandingBook o={o} x={-34} y={0} w={68} d={12} h={92} tone="cover" />
      {/* a few lines of "text" on the cover */}
      {[0.42, 0.34, 0.26].map((zf, i) => (
        <polygon key={i} className="iso-band iso-line" points={pts(o, [[-34 + 68 * 0.2, 12, 92 * zf], [-34 + 68 * (i === 2 ? 0.6 : 0.8), 12, 92 * zf], [-34 + 68 * (i === 2 ? 0.6 : 0.8), 12, 92 * zf + 3], [-34 + 68 * 0.2, 12, 92 * zf + 3]])} />
      ))}
      <g className="reading-glass">
        <g transform="rotate(-18 112 84)">
          <rect className="iso-handle" x="107" y="104" width="10" height="34" rx="5" />
          <circle className="iso-lens" cx="112" cy="84" r="22" />
          <circle className="iso-lens-ring" cx="112" cy="84" r="22" />
          <path className="iso-glint" d="M99 77 a15 15 0 0 1 9 -9" />
        </g>
      </g>
      <Sparkle cx={58} cy={40} r={6} />
      <Sparkle cx={186} cy={30} r={5} />
    </svg>
  );
}

// ----- Isometric drawing -----

const COS = Math.cos(Math.PI / 6), SIN = 0.5;
// A point in 3D (x right-back, y left-back, z up) to the SVG plane, around an origin.
const iso = (o, x, y, z) => [o[0] + (x - y) * COS, o[1] + (x + y) * SIN - z];
const pts = (o, list) => list.map(([x, y, z]) => iso(o, x, y, z).join(',')).join(' ');

// A box with its three visible faces: top, front (facing down-left) and side (facing down-right).
// tone: 'cover' | 'art' | 'wood' | 'paper', a pair of classes in the CSS gives each face its shade.
function Box({ o, x, y, z = 0, w, d, h, tone, top = tone }) {
  return (
    <g>
      <polygon className={`iso-${top}-top`} points={pts(o, [[x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h]])} />
      <polygon className={`iso-${tone}-front`} points={pts(o, [[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h]])} />
      <polygon className={`iso-${tone}-side`} points={pts(o, [[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h]])} />
    </g>
  );
}

// A book standing up: cover facing front, page edges on top and side.
function StandingBook({ o, x, y, z = 0, w, d, h, tone }) {
  return (
    <g>
      <polygon className="iso-paper-top" points={pts(o, [[x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h]])} />
      <polygon className={`iso-${tone}-front`} points={pts(o, [[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h]])} />
      <polygon className="iso-paper-side" points={pts(o, [[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h]])} />
      {/* a title band on the cover */}
      <polygon className="iso-band" points={pts(o, [[x + w * 0.2, y + d, z + h * 0.62], [x + w * 0.8, y + d, z + h * 0.62], [x + w * 0.8, y + d, z + h * 0.74], [x + w * 0.2, y + d, z + h * 0.74]])} />
    </g>
  );
}

// A four-point sparkle.
const Sparkle = ({ cx, cy, r }) => (
  <path className="iso-sparkle" d={`M${cx} ${cy - r} Q${cx} ${cy} ${cx + r} ${cy} Q${cx} ${cy} ${cx} ${cy + r} Q${cx} ${cy} ${cx - r} ${cy} Q${cx} ${cy} ${cx} ${cy - r}Z`} />
);

// Your shelf, empty: a wooden shelf with a dashed spot waiting, and a book on its way down.
function ShelfScene() {
  const o = [120, 116];
  return (
    <>
      <ellipse className="iso-ground" cx="120" cy="160" rx="74" ry="8" />
      <Box o={o} x={-50} y={-8} w={100} d={32} h={8} tone="wood" />
      <polygon className="iso-slot" points={pts(o, [[-12, 16, 8], [18, 16, 8], [18, 16, 48], [-12, 16, 48]])} />
      <g transform="rotate(-10 112 46)">
        <StandingBook o={o} x={-12} y={8} w={30} d={8} h={40} z={58} tone="cover" />
      </g>
      <Sparkle cx={62} cy={44} r={7} />
      <Sparkle cx={178} cy={34} r={5} />
      <Sparkle cx={186} cy={96} r={4} />
    </>
  );
}

// No friends yet: two books leaning on each other, with a small heart.
function FriendsScene() {
  const o = [120, 108];
  return (
    <>
      <ellipse className="iso-ground" cx="120" cy="150" rx="70" ry="10" />
      <g transform="rotate(-9 104 140)">
        <StandingBook o={o} x={-44} y={-6} w={36} d={10} h={58} tone="cover" />
      </g>
      <g transform="rotate(9 140 140)">
        <StandingBook o={o} x={4} y={-6} w={32} d={10} h={50} tone="art" />
      </g>
      <path className="iso-heart" d="M120 30 c-6 -9 -20 -5 -18 6 c1 7 10 12 18 18 c8 -6 17 -11 18 -18 c2 -11 -12 -15 -18 -6z" />
      <Sparkle cx={70} cy={38} r={5} />
      <Sparkle cx={176} cy={44} r={6} />
    </>
  );
}

// Nothing matches the filters: a small stack of books and a magnifying glass.
function SearchScene() {
  const o = [112, 118];
  return (
    <>
      <ellipse className="iso-ground" cx="118" cy="152" rx="74" ry="10" />
      <Box o={o} x={-34} y={-22} w={70} d={46} h={11} tone="cover" top="paper" />
      <Box o={o} x={-30} y={-24} w={62} d={42} h={10} z={11} tone="art" top="paper" />
      <Box o={o} x={-36} y={-18} w={66} d={40} h={10} z={21} tone="wood" top="paper" />
      <g transform="rotate(-18 176 64)">
        <rect className="iso-handle" x="171" y="80" width="10" height="38" rx="5" />
        <circle className="iso-lens" cx="176" cy="60" r="24" />
        <circle className="iso-lens-ring" cx="176" cy="60" r="24" />
        <path className="iso-glint" d="M162 52 a16 16 0 0 1 10 -10" />
      </g>
      <Sparkle cx={60} cy={44} r={6} />
    </>
  );
}

const SCENES = { shelf: ShelfScene, friends: FriendsScene, search: SearchScene };
