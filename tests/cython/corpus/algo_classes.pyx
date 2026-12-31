# cython: language_level=3
# algo_classes.pyx -- a cdef class with C attributes, a cdef method and
# property accessors.
#
# Extension-type layout, the tp_new/tp_init pair, the tp_repr slot and the
# getset descriptors are all separate generated functions, so this module
# gives a decompiler plenty of vtable-shaped material.

from libc.math cimport fabs


cdef class Accumulator:
    """Running statistics over a stream of numbers."""

    cdef public str name
    cdef double total
    cdef double total_sq
    cdef long count
    cdef double lo
    cdef double hi

    def __init__(self, str name="acc"):
        self.name = name
        self.total = 0.0
        self.total_sq = 0.0
        self.count = 0
        self.lo = 0.0
        self.hi = 0.0

    def __repr__(self):
        return "Accumulator(name=%r, count=%d, total=%g)" % (
            self.name, self.count, self.total)

    def __len__(self):
        return self.count

    cdef double _mean(self):
        """cdef method: not visible from Python, no wrapper generated."""
        if self.count == 0:
            return 0.0
        return self.total / <double>self.count

    cdef double _variance(self):
        cdef double mu, sq
        if self.count < 2:
            return 0.0
        mu = self._mean()
        sq = self.total_sq / <double>self.count
        if sq - mu * mu < 0.0:
            return 0.0
        return sq - mu * mu

    def add(self, double value):
        """Mutates all five pieces of state."""
        if self.count == 0:
            self.lo = value
            self.hi = value
        else:
            if value < self.lo:
                self.lo = value
            if value > self.hi:
                self.hi = value
        self.total = self.total + value
        self.total_sq = self.total_sq + value * value
        self.count = self.count + 1
        return self

    def extend(self, values):
        cdef double v
        for v in values:
            self.add(v)
        return self

    def reset(self):
        self.total = 0.0
        self.total_sq = 0.0
        self.count = 0
        self.lo = 0.0
        self.hi = 0.0

    def summary(self):
        """Calls both cdef methods, so they inline into this body."""
        return {
            "count": self.count,
            "mean": self._mean(),
            "std": fabs(self._variance()) ** 0.5,
            "range": (self.lo, self.hi),
        }

    @property
    def mean(self):
        return self._mean()

    @property
    def spread(self):
        return self.hi - self.lo

    @property
    def label(self):
        return "%s[%d]" % (self.name, self.count)

    @label.setter
    def label(self, str value):
        self.name = value


cdef class RingBuffer:
    """Fixed-capacity circular buffer; the cdef int array is on the heap
    because it lives in the instance layout."""

    cdef int[8] slots
    cdef int head
    cdef int size

    def __init__(self):
        cdef int i
        for i in range(8):
            self.slots[i] = 0
        self.head = 0
        self.size = 0

    def push(self, int value):
        self.slots[self.head] = value
        self.head = (self.head + 1) & 7
        if self.size < 8:
            self.size = self.size + 1
        return self.size

    def get(self, int index):
        cdef int pos
        if index < 0 or index >= self.size:
            raise IndexError("RingBuffer index out of range")
        pos = (self.head - self.size + index) & 7
        return self.slots[pos]

    def __repr__(self):
        cdef int i
        cdef list parts = []
        for i in range(self.size):
            parts.append(self.get(i))
        return "RingBuffer(%r)" % (parts,)
