"""Shared in-memory client for v2 API tests (same pattern as test_year_guardrails)."""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db
from app.core.deps import get_current_user
from app.main import app
from app.models import User


@pytest.fixture
def client():
    engine = create_engine("sqlite+pysqlite:///:memory:", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine, class_=Session)()
    user = User(email="t@test.local", display_name="T", currency="INR")
    session.add(user)
    session.commit()
    app.dependency_overrides[get_db] = lambda: (yield session)
    app.dependency_overrides[get_current_user] = lambda: user
    try:
        yield TestClient(app), session, user
    finally:
        app.dependency_overrides.clear()
        session.close()
        Base.metadata.drop_all(engine)
