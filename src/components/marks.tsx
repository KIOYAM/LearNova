/**
 * Hand-drawn vector marks.
 *
 * The underline is the product's one signature detail: it sits under a section
 * title the way a teacher underlines a heading on the board, and it appears
 * nowhere else. Kept as a real SVG so it stays crisp at any size and needs no
 * image request.
 */
export function InkUnderline({ className, width = 88 }: { className?: string; width?: number }) {
  return (
    <svg
      viewBox="0 0 88 9"
      width={width}
      height={9}
      className={className}
      aria-hidden
      focusable="false"
      fill="none"
    >
      <path
        d="M1.5 5.4c10-2.2 22-2.8 38-2.3 13 .4 24 1 32 .4 5-.4 7-1 10-1.6"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M5 7.8c12-1 26-1.2 36-.8"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.4"
      />
    </svg>
  );
}
