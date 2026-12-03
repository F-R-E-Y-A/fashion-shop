import styles from './FitFeedbackBar.module.css';
import { useReviewSummary } from './use-reviews.js';

export function FitFeedbackBar({ slug }: { slug: string }) {
  const { data } = useReviewSummary(slug, true);
  const fit = data?.fit;
  if (!fit?.total) return null;
  const responses = [
    { label: 'Chật', count: fit.tooSmall, style: styles.small },
    { label: 'Vừa', count: fit.trueToSize, style: styles.right },
    { label: 'Rộng', count: fit.tooLarge, style: styles.large },
  ];
  return (
    <figure className={styles.fit}>
      <figcaption>Độ vừa theo {fit.total} phản hồi</figcaption>
      <div aria-hidden="true" className={styles.bar}>
        {responses
          .filter(({ count }) => count > 0)
          .map(({ label, count, style }) => (
            <span key={label} className={style} style={{ flexGrow: count }} />
          ))}
      </div>
      <ul className={styles.legend}>
        {responses.map(({ label, count, style }) => (
          <li key={label}>
            <span className={style} aria-hidden="true" />
            {label} {Math.round((count / fit.total) * 100)}%
          </li>
        ))}
      </ul>
    </figure>
  );
}
