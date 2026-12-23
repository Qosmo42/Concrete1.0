from datetime import datetime
from zoneinfo import ZoneInfo

ROLES = ("student", "admin")

CATEGORIES = (
    "Books & Notes",
    "Academic Tools",
    "Electronics",
    "Stationery",
    "Sports Equipment",
    "Clothing & Accessories",
    "Art & Craft",
    "Lab Equipment",
    "Others",
)

CONDITIONS = (
    "New",
    "Like new",
    "Good",
    "Fair",
    "Poor",
)

DEPARTMENTS = (
    "AIML",
    "CSE",
    "ISE",
    "ECE",
    "EEE",
    "Mechanical",
    "Civil",
    "Other",
)

LOCATIONS = (
    "College Library",
    "College Canteen",
    "Main Entrance",
    "Department Block",
    "Sports Ground",
    "Other",
)

REQUEST_STATUSES = (
    "pending",
    "approved",
    "rejected",
    "cancelled",
    "return_requested",
    "completed",
)

ACTIVE_LOAN_STATUSES = (
    "approved",
    "return_requested",
)

OPEN_REQUEST_STATUSES = (
    "pending",
    "approved",
    "return_requested",
)

MIN_PASSWORD_LENGTH = 12
MAX_PASSWORD_LENGTH = 128
MAX_BORROW_DAYS = 90
MAX_IMAGE_BYTES = 5 * 1024 * 1024

CAMPUS_TIMEZONE = ZoneInfo("Asia/Kolkata")


def campus_today():
    return datetime.now(CAMPUS_TIMEZONE).date()
