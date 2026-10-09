import { useT } from '../../i18n/index.jsx';

// A good and a bad example photo, drawn (not real photos): the whole book, straight, on a plain
// surface, versus a tilted book cut off at the edge on a busy, patterned surface.
// `kind`: 'front' (a cover with title and picture) | 'back' (a cover with text and a barcode).
export default function PhotoExamples({ kind = 'front' }) {
  const t = useT();
  return (
    <div className="photo-examples">
      <figure className="photo-example is-good">
        <svg viewBox="0 0 120 160" aria-hidden="true">
          <rect className="ex-surface" width="120" height="160" />
          <g transform="translate(26 24)"><Book kind={kind} /></g>
        </svg>
        <figcaption><Badge good />{t('add.photo.exampleGood')}</figcaption>
      </figure>
      <figure className="photo-example is-bad">
        <svg viewBox="0 0 120 160" aria-hidden="true">
          <rect className="ex-surface-busy" width="120" height="160" />
          {[18, 42, 66, 90, 114, 138].map((y) => <path key={y} className="ex-seam" d={`M0 ${y} L120 ${y - 6}`} />)}
          {[30, 75].map((x) => <path key={x} className="ex-seam" d={`M${x} 0 V160`} />)}
          <g transform="translate(62 50) rotate(14)"><Book kind={kind} /></g>
        </svg>
        <figcaption><Badge />{t('add.photo.exampleBad')}</figcaption>
      </figure>
    </div>
  );
}

// A 68×100 book, with its cover drawn as simple shapes.
function Book({ kind }) {
  return (
    <>
      <rect className="ex-shadow" x="3" y="4" width="68" height="100" rx="2" />
      <rect className="ex-book" width="68" height="100" rx="2" />
      {kind === 'back' ? (
        <>
          {[14, 22, 30, 38, 50, 58, 66].map((y) => <rect key={y} className="ex-text" x="10" y={y} width={y === 38 || y === 66 ? 30 : 48} height="3" rx="1.5" />)}
          <rect className="ex-barcode" x="40" y="80" width="20" height="12" rx="1" />
        </>
      ) : (
        <>
          <rect className="ex-text" x="12" y="14" width="44" height="5" rx="2.5" />
          <rect className="ex-text" x="18" y="24" width="32" height="4" rx="2" />
          <circle className="ex-art" cx="34" cy="64" r="16" />
        </>
      )}
    </>
  );
}

function Badge({ good = false }) {
  return (
    <svg className={`ex-badge${good ? ' is-good' : ' is-bad'}`} viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="10" r="10" />
      {good ? <path d="m5.5 10.3 3 3 6-6.3" /> : <path d="m6.5 6.5 7 7m0-7-7 7" />}
    </svg>
  );
}
