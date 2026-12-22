export const formatNumber = (value: number) => value.toLocaleString('ja-JP')

export const formatSigned = (value: number) =>
  (value > 0 ? '+' : value < 0 ? '−' : '±') + formatNumber(Math.abs(value))
