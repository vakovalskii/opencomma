// The comma mark, drawn as a path so it looks the same with any font. The same shape is in app/icon.svg.
export function CommaLogo({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
      <defs>
        <linearGradient id="comma-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--accent)" />
          <stop offset="1" stopColor="var(--accent-2)" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill="url(#comma-bg)" />
      <path d="M16 8a5.5 5.5 0 1 0 1.6 10.8c-.5 2.200-2 4-4.300 5.200l1.300 2c4.600-2 7.400-6.200 7.400-11.600C22 10.500 19.400 8 16 8z" fill="#161615" />
    </svg>
  );
}
