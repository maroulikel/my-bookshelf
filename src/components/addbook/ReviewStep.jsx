import { useI18n } from '../../i18n/index.jsx';
import { categoryLabel } from '../../i18n/categories.js';
import Button from '../Button.jsx';

// Step 4 when the details were read from the photos: both cover photos side by side at the top
// (the same layout as the book page), then everything found, read-only, to approve in one tap
// (the Save button) or to change (opens the same details as an editable form).
export default function ReviewStep({ value, coverUrl, backUrl, onEdit }) {
  const { t } = useI18n();
  const lang = value.language === 'other' ? undefined : value.language;
  const photos = [
    { key: 'front', url: coverUrl, label: t('detail.front') },
    { key: 'back', url: backUrl, label: t('detail.back') },
  ].filter((p) => p.url);

  return (
    <div className="review-step">
      <div className={`d-covers review-covers${photos.length === 1 ? ' single' : ''}`}>
        {photos.map((p) => (
          <figure key={p.key}>
            <div className="frame"><img src={p.url} alt={p.label} /></div>
            {photos.length > 1 && <figcaption>{p.label}</figcaption>}
          </figure>
        ))}
      </div>
      <div className="review">
        <p className="flow-note review-note">{t('add.review.note')}</p>
        <h2 className="review-title" lang={lang}>{value.title}</h2>
        <p className="review-author" lang={lang}>{value.author}</p>

        <dl className="review-facts">
          <div><dt>{t('add.details.categories')}</dt><dd>{value.categories.map((k) => categoryLabel(t, k)).join(' · ')}</dd></div>
          <div><dt>{t('add.details.language')}</dt><dd>{t(`add.details.languages.${value.language}`)}</dd></div>
          {value.publisher && <div><dt>{t('add.details.publisher')}</dt><dd lang={lang}>{value.publisher}</dd></div>}
          {value.isbn && <div><dt>{t('add.details.isbn')}</dt><dd>{value.isbn}</dd></div>}
        </dl>

        {value.summary
          ? <p className="review-summary" lang={lang}>{value.summary}</p>
          : <p className="flow-note">{t('add.review.noSummary')}</p>}

        <Button className="review-edit" onClick={onEdit}>{t('add.review.edit')}</Button>
      </div>
    </div>
  );
}
