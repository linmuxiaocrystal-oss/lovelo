interface IcpFooterProps {
  className?: string;
}

export function IcpFooter({ className = '' }: IcpFooterProps) {
  return (
    <footer className={`text-center ${className}`}>
      <a
        href="https://beian.miit.gov.cn/"
        target="_blank"
        rel="noopener noreferrer"
        className="text-[11px] text-[var(--ink-muted)]/75 hover:text-[var(--accent)] transition-colors"
      >
        陕ICP备2026037934号
      </a>
    </footer>
  );
}
