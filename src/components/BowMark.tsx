export function BowMark({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 32" className={className} aria-hidden="true">
      <path d="M17 17 L10 29 L16 26 L19 18 Z" fill="#C15272" />
      <path d="M23 17 L30 29 L24 26 L21 18 Z" fill="#C15272" />
      <ellipse cx="11.5" cy="13" rx="8.5" ry="5.8" transform="rotate(-14 11.5 13)" fill="#D96B8A" />
      <ellipse cx="28.5" cy="13" rx="8.5" ry="5.8" transform="rotate(14 28.5 13)" fill="#D96B8A" />
      <circle cx="20" cy="13.5" r="4" fill="#B64969" />
      <circle cx="20" cy="13.5" r="1.8" fill="#FFF8F5" />
    </svg>
  );
}
