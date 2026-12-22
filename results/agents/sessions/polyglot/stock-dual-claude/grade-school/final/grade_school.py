class School:
    def __init__(self):
        self._grades = {}
        self._names = set()
        self._added_history = []

    def add_student(self, name, grade):
        if name in self._names:
            self._added_history.append(False)
        else:
            self._names.add(name)
            self._grades.setdefault(grade, []).append(name)
            self._added_history.append(True)

    def roster(self):
        result = []
        for grade_number in sorted(self._grades):
            result.extend(sorted(self._grades[grade_number]))
        return result

    def grade(self, grade_number):
        return sorted(self._grades.get(grade_number, []))

    def added(self):
        return list(self._added_history)
