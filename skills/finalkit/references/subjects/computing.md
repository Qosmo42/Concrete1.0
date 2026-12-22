# Computer science

State language and execution model. Trace variable values after each meaningful transition, distinguish mutation from rebinding, then derive cost from operation counts. Check empty and singleton inputs, indices, overflow and space.

Example. In Python start with a = [1], set b = a and run b.append(2). What is a? How much time would n appends take under dynamic array amortization?

Suggested answer. Both names still refer to [1, 2]. The total time is O(n) and storage grows by O(n). Error to correct. Alias assignment makes no copy, and one resize can cost more than constant time.
