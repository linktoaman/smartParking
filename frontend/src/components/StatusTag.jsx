const TONES = new Set(['neutral', 'positive', 'caution', 'negative']);

export default function StatusTag({ children, tone = 'neutral' }) {
  return (
    <span className="status-tag" data-tone={TONES.has(tone) ? tone : 'neutral'}>{children}</span>
  );
}
