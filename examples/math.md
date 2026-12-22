# 高数课堂片段 / Calculus exercise

## 输入

虚构讲义第三节把“先判型，再核条件”标为必会。课堂练习要求判断极限类型。本例只有教师要求与练习两类可观察证据。

学生问“请用洛必达法则求 x → 0 时 (2 + x) / (1 + x) 的极限，再给一道变式。”

## 预期输出

**先判型，再核条件　S 100 分**。虚构讲义第三节明确要求掌握，课堂练习也直接考查。分子趋于 2，分母趋于 1，可以直接代入，极限为 2。这里没有出现 0/0 或无穷比无穷。直接分别求导会误得 1。

**变式 1（新编）** 求 x → 0 时 ln(1 + x) / x 的极限，说明能否使用洛必达法则。

**参考答案 1** 两端均趋于 0。在 0 的去心邻域内，两函数可导，分母导数为 1。导数之比 1 / (1 + x) 的极限存在且为 1，因此原极限为 1。

## English equivalent

A fictional handout in section 3 requires form and condition checks. Only teacher direction and class practice are observable and both directly cover this point. The learner requests L'Hôpital's rule for (2 + x) / (1 + x) as x → 0 and one variation.

**Check the form first, S 100/100.** Section 3 and the class exercise support this priority. Substitution gives 2/1 = 2. Differentiating would incorrectly yield 1 because neither indeterminate form applies.

**New variation 1.** Evaluate ln(1 + x) / x as x → 0 and justify the method.

**Suggested solution 1.** Both tend to zero. Both functions are differentiable in a punctured neighborhood of zero and the denominator derivative is 1. The derivative quotient 1 / (1 + x) tends to 1, so the original limit is 1.
