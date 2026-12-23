import csv
import json
import requests


# Read student records from CSV
def read_students(filename):
    students = []

    with open(filename, "r", newline="", encoding="utf-8") as file:
        reader = csv.DictReader(file)

        for row in reader:
            student = {
                "id": row["id"].strip(),
                "name": row["name"].strip(),
                "marks": [
                    int(row["math"]),
                    int(row["science"]),
                    int(row["english"]),
                ],
            }
            students.append(student)

    return students


# Calculate grade
def calculate_grade(average):
    if average >= 90:
        return "A"
    elif average >= 80:
        return "B"
    elif average >= 70:
        return "C"
    elif average >= 60:
        return "D"
    else:
        return "F"


# Fetch supplementary data using requests
def fetch_api_data(url):
    response = requests.get(url, timeout=10)
    response.raise_for_status()
    return response.json()


# Read supplementary data from a local JSON file
def read_sample_json(filename):
    with open(filename, "r", encoding="utf-8") as file:
        return json.load(file)


# Combine student records and supplementary data
def process_students(students, supplementary):
    results = []

    # Create a dictionary for matching student IDs
    extra_by_id = {
        str(item["id"]).strip(): item for item in supplementary
    }

    for student in students:
        marks = student["marks"]
        total = sum(marks)
        average = round(total / len(marks), 2) if marks else 0.0
        grade = calculate_grade(average)

        extra = extra_by_id.get(student["id"], {})

        result = {
            "id": student["id"],
            "name": student["name"],
            "marks": marks,
            "total": total,
            "average": average,
            "grade": grade,
            "club": extra.get("club", "Not available"),
        }

        results.append(result)

    return results


# Save results to a JSON file
def save_results(results, filename):
    with open(filename, "w", encoding="utf-8") as file:
        json.dump(results, file, indent=4)


# Main program
def main():
    students = read_students("students.csv")

    # Use local sample JSON by default
    supplementary = read_sample_json("supplementary.json")

    # Alternatively, use an API returning the same structure:
    # try:
    #     supplementary = fetch_api_data("https://your-api.example/students")
    # except requests.RequestException as exc:
    #     print(f"API failed ({exc}), falling back to local JSON.")
    #     supplementary = read_sample_json("supplementary.json")

    results = process_students(students, supplementary)

    save_results(results, "student_results.json")

    print("Student results saved to student_results.json")

    for student in results:
        print(
            f"{student['name']} | Total: {student['total']} | "
            f"Average: {student['average']} | Grade: {student['grade']}"
        )


if __name__ == "__main__":
    main()
