export default function ResponsiveTable({ label, children }) {
  return (
    <div className="table-region" role="region" aria-label={label} tabIndex={0}>
      <table>{children}</table>
    </div>
  );
}
