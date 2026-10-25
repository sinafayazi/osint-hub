import "flag-icons/css/flag-icons.min.css";

/** SVG country flag (emoji flags don't render on Windows) */
export function Flag({ iso, title, className = "" }: { iso?: string | null; title?: string; className?: string }) {
  if (!iso || !/^[A-Za-z]{2}$/.test(iso)) return null;
  return <span className={`fi fi-${iso.toLowerCase()} shrink-0 rounded-[2px] ${className}`} title={title ?? iso.toUpperCase()} role="img" aria-label={title ?? iso.toUpperCase()} />;
}
