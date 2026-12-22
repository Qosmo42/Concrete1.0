import os

LINE = "I didn't forget. I set three reminders, snoozed all three during your actual party, and woke up fluent in excuses but not in cake delivery."

os.makedirs("/output", exist_ok=True)
with open("/output/entry.txt", "w", encoding="utf-8") as f:
    f.write(LINE)
print(LINE)
