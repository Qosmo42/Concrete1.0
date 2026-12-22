# читаем адресную книгу в формате CSV в список contacts_list
import csv
import re

with open("phonebook_raw.csv", encoding="utf-8") as f:
    rows = csv.reader(f, delimiter=",")
    contacts_list = list(rows)


def repl(m):
    code, part1, part2, part3, ext = m.groups()
    result = f"+7({code}){part1}-{part2}-{part3}"
    if ext:
        result += f" доб.{ext}"
    return result


header, rows = contacts_list[0], contacts_list[1:]
# TODO 1: выполните пункты 1-3 ДЗ
phone_pattern = re.compile(
    r"(?:\+7|8)\s?\(?(\d{3})\)?[-\s]?(\d{3})[-\s]?"
    + r"(\d{2})[-\s]?(\d{2})\s?\(?(?:доб)?\.?\s?(\d{4})?\)?"
)

groups = {}

for person in rows:
    while len(person) < 7:
        person.append("")

    new_data = " ".join(person[:3]).split(" ")[:3]
    if len(new_data) < 3:
        new_data.append("")
    person[:3] = new_data

    person[5] = phone_pattern.sub(repl, person[5])

    key = (person[0], person[1])
    groups.setdefault(key, []).append(person)

merged = []
for group in groups.values():
    result = [""] * len(header)
    for row in group:
        for i, value in enumerate(row):
            if not result[i] and value:
                result[i] = value
    merged.append(result)

new_contact_list = [header] + merged
# TODO 2: сохраните получившиеся данные в другой файл
# код для записи файла в формате CSV
with open("phonebook.csv", "w", encoding="utf-8", newline="") as f:
    datawriter = csv.writer(f, delimiter=",")
    # Вместо contacts_list подставьте свой список
    datawriter.writerows(new_contact_list)
