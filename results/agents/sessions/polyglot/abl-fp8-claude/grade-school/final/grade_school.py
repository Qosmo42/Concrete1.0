class School:
    def __init__(self):
        self._grades = {}  # grade -> set of names
        self._names = set()  # all enrolled names
        self._added_results = []

    def add_student(self, name, grade):
        if name in self._names:
            self._added_results.append(False)
        else:
            self._names.add(name)
            self._grades.setdefault(grade, set()).add(name)
            self._added_results.append(True)

    def roster(self):
        result = []
        for grade in sorted(self._grades):
            result.extend(sorted(self._grades[grade]))
        return result

    def grade(self, grade_number):
        return sorted(self._grades.get(grade_number, set()))

    def added(self):
        return list(self._added_results)
