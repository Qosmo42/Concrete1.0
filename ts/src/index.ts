import { JsonValue } from './pointer';
import { Op, applyOp } from './operations';

export type { JsonValue, JsonObject, JsonArray } from './pointer';
export type { Op, AddOp, RemoveOp, ReplaceOp, MoveOp, CopyOp, TestOp } from './operations';
export { get as getNode, parse as parsePath, compile as compilePath } from './pointer';

export interface MergeResult {
  nextState: JsonValue;
  rollbacks: Op[];
}

/**
 * Apply a sequence of RFC 6902 operations to state and return the new state
 * plus rollback operations (in reverse order — apply sequentially to undo).
 *
 * @param state  Current state. Pass null/undefined to initialize as {}.
 * @param ops    RFC 6902 operations to apply.
 */
export function merge(state: JsonValue | null | undefined, ops: Op[]): MergeResult {
  let current: JsonValue = state == null ? {} : state;
  const rollbacks: Op[] = [];

  for (const op of ops) {
    const { nextState, rollback } = applyOp(current, op);
    current = nextState;
    if (rollback != null) rollbacks.push(rollback);
  }

  return {
    nextState: current,
    rollbacks: rollbacks.reverse(),
  };
}
