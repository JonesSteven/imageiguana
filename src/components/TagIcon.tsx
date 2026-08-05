/**
 * Solid tag silhouette (with a punched hole) that reads clearly at tiny
 * sizes, unlike the detailed 🏷 emoji. Sized in em so it scales with the
 * surrounding text; colored via currentColor.
 */
export function TagIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={`inline-block w-[1.1em] h-[1.1em] align-[-0.18em] ${className}`}
    >
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M11.6 2c.53 0 1.04.21 1.41.59l8.4 8.4a2 2 0 0 1 0 2.82l-7.6 7.6a2 2 0 0 1-2.82 0l-8.4-8.4A2 2 0 0 1 2 11.6V4a2 2 0 0 1 2-2h7.6ZM7 5.4A1.6 1.6 0 1 0 7 8.6 1.6 1.6 0 0 0 7 5.4Z"
      />
    </svg>
  );
}
