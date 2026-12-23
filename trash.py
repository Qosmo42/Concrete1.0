import json


class Student:
    def __init__(self, name, rollno, age, marks):
        self.name = name
        self.rollno = rollno
        self.age = age
        self.marks = marks

    def calculate_grade(self):
        if self.marks >= 90:
            return "A+"
        elif self.marks >= 80:
            return "A"
        elif self.marks >= 70:
            return "B"
        elif self.marks >= 60:
            return "C"
        elif self.marks >= 50:
            return "D"
        else:
            return "F"

    def display_info(self):
        print(
            f"Roll No: {self.rollno} | Name: {self.name} | "
            f"Age: {self.age} | Marks: {self.marks} | Grade: {self.calculate_grade()}"
        )

    def to_dict(self):
        return {
            "name": self.name,
            "rollno": self.rollno,
            "age": self.age,
            "marks": self.marks,
        }


class School:
    def __init__(self, filename="students.json"):
        self.filename = filename
        self.students = []
        self.load_from_json()

    def load_from_json(self):
        try:
            with open(self.filename, "r") as file:
                data = json.load(file)
                self.students = [
                    Student(item["name"], item["rollno"], item["age"], item["marks"])
                    for item in data
                ]
        except (FileNotFoundError, json.JSONDecodeError):
            self.students = []

    def save_to_json(self):
        data = [s.to_dict() for s in self.students]
        with open(self.filename, "w") as file:
            json.dump(data, file, indent=4)

    def add_student(self, student):
        for s in self.students:
            if s.rollno == student.rollno:
                print(f"Error: Roll number {student.rollno} already exists.")
                return

        self.students.append(student)
        self.save_to_json()
        print(f"Student '{student.name}' added successfully!")

    def search_by_rollno(self, rollno):
        for s in self.students:
            if s.rollno == rollno:
                print("\n--- Student Found ---")
                s.display_info()
                return
        print(f"No student found with Roll No: {rollno}")

    def display_all(self):
        if not self.students:
            print("No student records found.")
            return

        print("\n--- All Students ---")
        for s in self.students:
            s.display_info()


def create_student_from_input():
    try:
        name = input("Enter student name: ").strip()
        rollno = int(input("Enter roll number: "))
        age = int(input("Enter age: "))
        marks = float(input("Enter marks (0-100): "))
        return Student(name, rollno, age, marks)
    except ValueError:
        print("Invalid input! Roll number, age, and marks must be numbers.")
        return None


def main():
    school = School()

    while True:
        print("\n=== Student Management System ===")
        print("1. Add Student")
        print("2. Search Student by Roll No")
        print("3. Display All Students")
        print("4. Exit")

        choice = input("Choose an option (1-4): ").strip()

        if choice == "1":
            new_student = create_student_from_input()
            if new_student:
                school.add_student(new_student)

        elif choice == "2":
            try:
                rollno = int(input("Enter roll number to search: "))
                school.search_by_rollno(rollno)
            except ValueError:
                print("Invalid roll number! Please enter digits only.")

        elif choice == "3":
            school.display_all()

        elif choice == "4":
            print("Exiting program. Goodbye!")
            break

        else:
            print("Invalid choice. Please select 1 to 4.")


if __name__ == "__main__":
    main()
