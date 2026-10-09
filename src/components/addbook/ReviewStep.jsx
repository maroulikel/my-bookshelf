import { useI18n } from '../../i18n/index.jsx';
import { categoryLabel } from '../../i18n/categories.js';
import Button from '../Button.jsx';

// Step 4 when the details were read from the photos: everything found, read-only, to approve in
// one tap (the Save button) or to change (opens the same details as an editable form).
export default function ReviewStep({ value, coverUrl, onEdit }) {
  const { t } = useI18n();
  const lang = value.language === 'other' ? undefined : value.language;

  return (
    <div className="details-step review-step">
      <div className="details-cover">
        <div className="media"><div className="cover">{coverUrl && <img src={coverUrl} alt="" className="is-loaded" />}</div></div>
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
