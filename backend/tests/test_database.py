import pytest
from sqlalchemy import inspect, select, text
from sqlalchemy.exc import IntegrityError

from backend.app.core.database import (
    SessionLocal,
    check_database_connection,
    engine,
    get_db,
    init_db,
)
from backend.app.models import (
    Conversation,
    Dataset,
    Message,
    QueryHistory,
    Report,
)


@pytest.fixture
def db():
    init_db()

    session = SessionLocal()

    try:
        yield session

    finally:
        session.rollback()
        session.close()


@pytest.fixture
def dataset(db):

    record = Dataset(
        name="Automated Test Dataset",
        original_filename="test.csv",
        storage_path="data/test.csv",
        file_type="csv",
        file_size=1024,
        row_count=100,
        column_count=2,
        schema_info={"columns": ["product", "revenue"]},
        status="ready",
    )

    db.add(record)
    db.flush()

    return record


def test_database_connection():
    assert check_database_connection() is True


def test_database_tables():

    init_db()

    tables = inspect(engine).get_table_names(schema="public")

    assert {
        "datasets",
        "conversations",
        "messages",
        "query_history",
        "reports",
    }.issubset(tables)


def test_dataset_creation(dataset):

    assert dataset.id is not None
    assert dataset.row_count == 100


def test_dataset_retrieval(db, dataset):

    result = db.execute(select(Dataset).where(Dataset.id == dataset.id)).scalar_one()

    assert result.name == dataset.name


def test_dataset_json_metadata(dataset):

    assert dataset.schema_info["columns"] == [
        "product",
        "revenue",
    ]


def test_conversation_creation(db, dataset):

    conversation = Conversation(
        dataset_id=dataset.id,
        title="Test Conversation",
    )

    db.add(conversation)
    db.flush()

    assert conversation.id is not None
    assert conversation.dataset_id == dataset.id


def test_message_creation(db, dataset):

    conversation = Conversation(
        dataset_id=dataset.id,
        title="Test Conversation",
    )

    db.add(conversation)
    db.flush()

    message = Message(
        conversation_id=conversation.id,
        role="user",
        content="Calculate total revenue.",
    )

    db.add(message)
    db.flush()

    assert message.id is not None
    assert message.role == "user"


def test_query_history_creation(db, dataset):

    query = QueryHistory(
        dataset_id=dataset.id,
        user_question="Total revenue?",
        generated_sql="SELECT SUM(revenue) FROM sales",
        status="success",
        execution_ms=5.5,
        result_row_count=1,
    )

    db.add(query)
    db.flush()

    assert query.id is not None
    assert query.execution_ms == 5.5


def test_report_creation(db, dataset):

    report = Report(
        dataset_id=dataset.id,
        title="Test Report",
    )

    db.add(report)
    db.flush()

    assert report.id is not None
    assert report.status == "pending"


def test_transaction_rollback(db, dataset):

    dataset_id = dataset.id

    db.rollback()

    assert db.get(Dataset, dataset_id) is None


def test_invalid_message_role(db, dataset):

    conversation = Conversation(
        dataset_id=dataset.id,
        title="Test Conversation",
    )

    db.add(conversation)
    db.flush()

    message = Message(
        conversation_id=conversation.id,
        role="invalid",
        content="Invalid message",
    )

    db.add(message)

    with pytest.raises(IntegrityError):
        db.flush()

    db.rollback()


def test_dataset_cascade_delete(db, dataset):

    conversation = Conversation(
        dataset_id=dataset.id,
        title="Cascade Test",
    )

    db.add(conversation)
    db.flush()

    conversation_id = conversation.id

    db.delete(dataset)
    db.flush()
    db.expire_all()

    result = db.execute(
        select(Conversation.id).where(Conversation.id == conversation_id)
    ).scalar_one_or_none()

    assert result is None


def test_database_dependency():

    dependency = get_db()

    session = next(dependency)

    try:
        assert session.execute(text("SELECT 1")).scalar() == 1

    finally:
        dependency.close()


def test_database_dependency_exception():

    dependency = get_db()

    next(dependency)

    with pytest.raises(RuntimeError):
        dependency.throw(RuntimeError("Simulated failure"))
