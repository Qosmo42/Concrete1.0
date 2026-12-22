class School:
    """A roster of students, grouped by the grade they are enrolled in."""

    def __init__(self):
        self._students = {}
        self._added = []

    def add_student(self, name, grade):
        """Enroll `name` in `grade`.

        Returns True if the student was added, or False if they are already
        enrolled somewhere in the school.
        """
        if self._is_enrolled(name):
            self._added.append(False)
            return False

        self._students.setdefault(grade, []).append(name)
        self._added.append(True)
        return True

    def roster(self):
        """Every enrolled student, sorted by grade and then by name."""
        return [
            name
            for grade in sorted(self._students)
            for name in sorted(self._students[grade])
        ]

    def grade(self, grade_number):
        """The students enrolled in `grade_number`, sorted by name."""
        return sorted(self._students.get(grade_number, []))

    def added(self):
        """The result of each add_student call, in the order they were made."""
        return list(self._added)

    def _is_enrolled(self, name):
        return any(name in students for students in self._students.values())
