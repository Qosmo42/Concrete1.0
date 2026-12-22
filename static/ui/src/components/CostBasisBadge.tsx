import type { CostBasis } from '../../../../src/shared/types';

export interface CostBasisBadgeProps {
  costBasis: CostBasis;
}

const LABELS: Record<CostBasis, string> = {
  actual: 'Actual',
  estimated: 'Estimated',
  simulated: 'Simulated',
};

export function CostBasisBadge({ costBasis }: CostBasisBadgeProps) {
  return (
    <span
      className={`cost-basis-badge cost-basis-badge--${costBasis}`}
      data-testid={`cost-basis-badge-${costBasis}`}
    >
      {LABELS[costBasis]}
    </span>
  );
}
