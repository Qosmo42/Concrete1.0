from pathlib import Path
from secrets import token_urlsafe
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from werkzeug.datastructures import FileStorage
from app import app
from extensions import db
from models import User, Item
from utils.storage import save_item_image, delete_item_image

ROOT = Path(__file__).resolve().parents[1]
PHOTOS = ROOT / "demo_photos"

STUDENTS = [
    ("Aarav Sharma", "AIML"),
    ("Ananya Rao", "CSE"),
    ("Rohan Mehta", "ECE"),
    ("Diya Kulkarni", "ISE"),
    ("Kavya Patil", "Mechanical"),
    ("Aditya Joshi", "EEE"),
]

ITEMS = [
    ("Engineering Mathematics Textbook",
     "Books & Notes", "Good", 14,
     "Useful textbook for engineering mathematics with solved examples.",
     "maths.jpg"),

    ("Handwritten DSA Notes",
     "Books & Notes", "Like new", 7,
     "Organized notes covering arrays, trees, graphs and sorting algorithms.",
     "notes.jpg"),

    ("Scientific Calculator",
     "Academic Tools", "Good", 7,
     "Working scientific calculator suitable for engineering examinations.",
     "calculator.jpg"),

    ("Engineering Drawing Kit",
     "Academic Tools", "Like new", 5,
     "Complete drawing kit with compass, divider and drawing instruments.",
     "drawing.jpg"),

    ("USB Keyboard",
     "Electronics", "Good", 10,
     "Compact wired keyboard suitable for coding and lab assignments.",
     "keyboard.jpg"),

    ("Power Bank",
     "Electronics", "Good", 3,
     "Portable power bank for charging your phone during college hours.",
     "powerbank.jpg"),

    ("Geometry Box",
     "Stationery", "Like new", 7,
     "Geometry instruments for mathematics and drawing assignments.",
     "geometry.jpg"),

    ("Pastel Highlighter Set",
     "Stationery", "New", 5,
     "Set of pastel highlighters for organizing study notes.",
     "highlighters.jpg"),

    ("Badminton Racket",
     "Sports Equipment", "Good", 3,
     "Lightweight badminton racket for recreational campus games.",
     "badminton.jpg"),

    ("Basketball",
     "Sports Equipment", "Fair", 3,
     "Usable basketball for practice and friendly matches.",
     "basketball.jpg"),

    ("White Lab Coat",
     "Clothing & Accessories", "Like new", 7,
     "Clean medium-sized lab coat suitable for practical sessions.",
     "labcoat.jpg"),

    ("College Backpack",
     "Clothing & Accessories", "Good", 7,
     "Spacious backpack with compartments for books and stationery.",
     "backpack.jpg"),

    ("Watercolour Set",
     "Art & Craft", "Good", 5,
     "Watercolour paints suitable for creative projects and posters.",
     "watercolour.jpg"),

    ("Sketchbook",
     "Art & Craft", "New", 7,
     "Sketchbook for drawing, design practice and creative activities.",
     "sketchbook.jpg"),

    ("Digital Multimeter",
     "Lab Equipment", "Good", 5,
     "Working digital multimeter for basic electronics experiments.",
     "multimeter.jpg"),

    ("Breadboard Kit",
     "Lab Equipment", "Like new", 7,
     "Breadboard and jumper wires for circuit prototyping.",
     "breadboard.jpg"),

    ("Foldable Umbrella",
     "Others", "Good", 3,
     "Compact umbrella useful during rainy college days.",
     "umbrella.jpg"),

    ("Reusable Lunch Box",
     "Others", "Like new", 3,
     "Clean reusable lunch container with multiple compartments.",
     "lunchbox.jpg"),
]

LOCATIONS = [
    "College Library",
    "College Canteen",
    "Main Entrance",
    "Department Block",
    "Sports Ground",
]

missing = [
    row[-1] for row in ITEMS
    if not (PHOTOS / row[-1]).is_file()
]

if missing:
    print("Missing demo photographs:")
    for filename in missing:
        print(" -", filename)
    raise SystemExit(1)

with app.app_context():
    uploaded = []
    created_users = 0
    created_items = 0

    try:
        students = []

        for index, (name, department) in enumerate(STUDENTS, 1):
            email = f"shareshelf.demo{index}@example.com"

            user = User.query.filter_by(email=email).first()

            if user and not user.is_demo:
                raise RuntimeError("Demo email conflicts with a real account.")

            if user is None:
                user = User(
                    full_name=name,
                    email=email,
                    usn=f"DEMO2026{index:02d}",
                    department=department,
                    role="student",
                    is_demo=True,
                    is_active=True,
                )

                user.set_password(token_urlsafe(32))
                db.session.add(user)
                db.session.flush()
                created_users += 1

            students.append(user)

        for index, row in enumerate(ITEMS):
            name, category, condition, days, description, filename = row
            owner = students[index % len(students)]

            existing = Item.query.filter_by(
                owner_id=owner.id,
                name=name,
                is_deleted=False,
            ).first()

            if existing:
                print("Already exists:", name)
                continue

            with (PHOTOS / filename).open("rb") as stream:
                photo = FileStorage(
                    stream=stream,
                    filename=filename,
                )

                key = save_item_image(photo, owner.id)

            uploaded.append(key)

            item = Item(
                owner_id=owner.id,
                name=name,
                category=category,
                condition=condition,
                description=description,
                max_borrow_days=days,
                pickup_location=LOCATIONS[index % len(LOCATIONS)],
                image_path=key,
                is_paused=False,
                is_deleted=False,
            )

            db.session.add(item)
            created_items += 1

            print("Prepared:", name)

        db.session.commit()

    except Exception:
        db.session.rollback()

        for key in uploaded:
            delete_item_image(key)

        raise

    print("\n===== DEMO DATA CREATED =====")
    print("New demo students:", created_users)
    print("New demo listings:", created_items)
    print("Existing real accounts were not modified.")
