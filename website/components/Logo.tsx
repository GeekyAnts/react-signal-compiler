export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="logo">
      <path d="M3 17c3.5 0 3.5-9 7-9s3.5 16 7 16 3.5-12 7-12" />
      <circle cx="27.5" cy="12" r="3.5" />
    </svg>
  );
}
