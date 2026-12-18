/** The Million Brands mark: a tile of the wall with one tile lifted out. */
export function Mark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="#1f47d6" />
      {[0, 1, 2].flatMap((r) =>
        [0, 1, 2].map((c) =>
          r === 0 && c === 2 ? null : <rect key={`${r}${c}`} x={6 + c * 7} y={6 + r * 7} width="6" height="6" rx="1.5" fill="#fff" opacity={0.55 + 0.15 * ((r + c) % 3)} />
        )
      )}
      <rect x="21" y="3" width="8" height="8" rx="2" fill="#ffc21a" />
    </svg>
  );
}
