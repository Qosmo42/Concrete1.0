# ShareShelf

**Share More. Own Less.**

ShareShelf is a campus-based sharing and borrowing platform
that encourages affordability, sustainability, resource reuse
and collaboration among students.

## Live Website

[Visit ShareShelf](https://shareshelf-u9nb.onrender.com)

## Features

### Student Features

- User registration, login and logout.
- Profile management and password changes.
- Authenticated campus marketplace.
- Item creation, editing, pausing and deletion.
- Item photographs and condition information.
- Marketplace search, filtering and sorting.
- Borrowing requests with selected dates.
- Pickup and return location selection.
- Optional messages to lenders.
- Borrowing request approval, rejection and cancellation.
- Automatic item availability management.
- Return requests and lender confirmation.
- Borrowing and lending history.
- Due-today, due-tomorrow and overdue indicators.
- Pending incoming request count.
- Student dashboard with borrowing and listing management.

### Administrator Features

- Database-derived dashboard statistics.
- Student account search and management.
- Account deactivation and reactivation.
- Listing moderation with removal reasons.
- Borrowing transaction monitoring.
- Active-loan protection.

### User Interface

- Dedicated landing page.
- Minimal terracotta colour palette.
- Original campus illustrations.
- Responsive Bootstrap layouts.
- Basic mobile compatibility.

## Technology Stack

| Component | Technology |
|---|---|
| Programming language | Python 3.11 |
| Backend | Flask 3.1.3 |
| Templates | Jinja2 |
| Frontend | HTML, CSS, JavaScript, Bootstrap 5 |
| Database | PostgreSQL through Supabase |
| ORM | SQLAlchemy |
| Database driver | psycopg |
| Image storage | Private Supabase Storage |
| Authentication | Flask-Login |
| Form security | Flask-WTF |
| Rate limiting | Flask-Limiter |
| Image processing | Pillow |
| Production server | Gunicorn |
| Cloud hosting | Render |
| Testing | pytest |

## System Architecture

The browser communicates with the Flask application hosted
on Render. Flask handles authentication, application logic,
authorization and template rendering.

PostgreSQL stores application records, while private
Supabase Storage stores item photographs.

Images are delivered through authorized Flask routes rather
than publicly accessible storage URLs.

## Database Design

The application uses three primary database entities:

- Users: student and administrator accounts.
- Items: campus listings and item information.
- Borrow Requests: borrowing dates, locations and status.

A user can own multiple items and submit multiple borrowing
requests. Each borrowing request belongs to one item and
one borrower.

Database constraints and transaction locking prevent
multiple active loans for the same item.

## Borrowing Workflow

1. A student discovers an available item.
2. The student submits a borrowing request.
3. The lender approves or rejects the request.
4. Approval makes the item unavailable and rejects competing
   pending requests.
5. The borrower requests return confirmation.
6. The lender confirms the return.
7. The transaction enters borrowing history and the item
   becomes available again.

Supported transaction statuses:

- Pending
- Approved
- Rejected
- Cancelled
- Return requested
- Completed

Overdue status is calculated from the return date.

## Project Structure

    ShareShelf/
    |-- app.py
    |-- config.py
    |-- constants.py
    |-- extensions.py
    |-- models.py
    |-- cli.py
    |-- routes/
    |-- templates/
    |-- static/
    |-- utils/
    |-- scripts/
    |-- tests/
    |-- docs/
    |-- requirements.txt
    |-- .env.example
    |-- README.md

## Local Setup

Clone the repository:

    git clone https://github.com/sangeetha0731/ShareShelf.git
    cd ShareShelf

Create and activate a Python 3.11 virtual environment:

    python3.11 -m venv .venv
    source .venv/bin/activate
    python -m pip install -r requirements.txt

Create a local configuration file:

    cp .env.example .env

Configure the required environment variables privately.
Use a separate development database when possible.

Required configuration includes:

- APP_ENV
- SECRET_KEY
- DATABASE_URL
- SUPABASE_URL
- SUPABASE_SECRET_KEY
- SUPABASE_BUCKET

Never publish actual environment variable values.

### Database Initialization

For a new database:

    python -m flask --app app init-db

Create an administrator when required:

    python -m flask --app app create-admin

### Run the Application

    python -m flask --app app run

Open http://127.0.0.1:5000

## Image Storage

Create a private Supabase Storage bucket named item-images.

- Maximum uploaded image size: 5 MB.
- Supported formats: JPEG, PNG and WebP.
- Public bucket access disabled.
- Server-side image validation and resizing.
- Image metadata removal.
- Authorized image delivery through Flask.

## Demo Data

The demonstration dataset includes:

- Six fictional student accounts.
- Eighteen sample item listings.
- Eight sample borrowing transactions.

To create demo listings, provide the required local demo
photographs and run:

    python scripts/seed_demo.py

To create sample borrowing transactions:

    python scripts/seed_demo_transactions.py

These scripts write to the configured database.
Review the target environment before executing them.

Demo photographs are excluded from the Git repository.
Demo passwords and actual credentials are not published.

## Testing

Run the standard automated test suite:

    python -m pytest -q

The standard tests use an isolated in-memory SQLite database.

### Final Test Results

| Verification | Result |
|---|---|
| Standard automated tests | 77 passed |
| Simultaneous PostgreSQL approvals | 5 rounds passed |
| Approval versus account deactivation | 3 rounds passed |
| Approval versus listing pause | 3 rounds passed |
| Database double-booking prevention | Passed |
| Transaction rollback | Passed |
| Outdated session rejection | Passed |
| Demo transaction duplicate prevention | Passed |
| Manual browser checks | 19 passed |
| Basic mobile compatibility | Passed |

PostgreSQL concurrency testing was performed using a separate
temporary local PostgreSQL 17 instance, not the live database.

The standalone PostgreSQL verification script is located at:

    scripts/check_postgres_concurrency.py

It requires an isolated PostgreSQL test instance configured
through SS_TEST_PG, using the expected test database,
test role and private socket on port 55432.

## Security and Privacy

- Password hashing.
- Role-based authorization.
- CSRF protection.
- Authentication rate limiting.
- Session invalidation.
- Private marketplace and image access.
- Image validation.
- Database transaction locking.
- Database-level active-loan constraints.
- Separation of demo and real-user borrowing activity.

Never commit .env files, passwords, API keys or database
credentials.

## Deployment

ShareShelf uses Render for application hosting and Supabase
for PostgreSQL and private image storage.

Production credentials must be configured privately through
the hosting environment.

Production server command:

    gunicorn app:app

The hosted application does not require the developer's
computer to remain running.

## Limitations

ShareShelf is an academic prototype.

- Email ownership and student identity are not verified.
- Borrowing and returning items require physical coordination.
- Payments and monetary deposits are not supported.
- Email and push notifications are not implemented.
- Hosting availability depends on the cloud service providers.
- Testing does not constitute a comprehensive security audit.

## Development Milestones

- Step 01: Application foundation and authentication.
- Step 02: UI/UX redesign and marketplace.
- Step 03: Borrowing system and administration.
- Step 04: Final testing, documentation and deployment.

## Asset Credits

See docs/asset_credits.md for asset attribution information.

## Project Status

Functional implementation and local verification completed.
Final cloud deployment verification is pending.

Developed as an academic campus-sharing project.
