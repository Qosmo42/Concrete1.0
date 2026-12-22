// Star rules. Pure functions so the tests can check them directly.

// Time levels: winning gives one star, faster than star2 gives two, faster than star3 gives three.
export function starsByTime(won, seconds, star2, star3) {
  if (!won) return 0;
  if (seconds < star3) return 3;
  if (seconds < star2) return 2;
  return 1;
}

// Count levels: at least s1 / s2 / s3 successes.
export function starsByCount(count, s1, s2, s3) {
  if (count >= s3) return 3;
  if (count >= s2) return 2;
  if (count >= s1) return 1;
  return 0;
}
