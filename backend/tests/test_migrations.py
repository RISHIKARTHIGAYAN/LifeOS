import asyncio
import os
from pathlib import Path

from alembic.config import Config
from sqlalchemy import inspect, text
from sqlalchemy.ext.asyncio import create_async_engine

from alembic import command
from tests.conftest import TEST_DATABASE_URL, resolve_isolated_test_database_url


async def _reset_schema(database_url: str) -> None:
    resolve_isolated_test_database_url()
    engine = create_async_engine(database_url)
    try:
        async with engine.begin() as conn:
            active_db = (await conn.execute(text("SELECT current_database()"))).scalar_one()
            if active_db != "lifeos_test":
                raise RuntimeError(
                    f"Refusing to reset schema on non-test database: {active_db!r}"
                )
            await conn.execute(text("DROP SCHEMA public CASCADE"))
            await conn.execute(text("CREATE SCHEMA public"))
    finally:
        await engine.dispose()


async def _fetch_table_names(database_url: str) -> set[str]:
    engine = create_async_engine(database_url)
    try:
        async with engine.connect() as conn:
            return await conn.run_sync(
                lambda sync_conn: set(inspect(sync_conn).get_table_names())
            )
    finally:
        await engine.dispose()


def test_alembic_upgrade_and_downgrade_clean_database() -> None:
    backend_dir = Path(__file__).resolve().parents[1]
    alembic_cfg = Config(str(backend_dir / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(backend_dir / "alembic"))

    os.environ["DATABASE_URL"] = TEST_DATABASE_URL
    from app.core.config import get_settings

    get_settings.cache_clear()

    asyncio.run(_reset_schema(TEST_DATABASE_URL))

    command.upgrade(alembic_cfg, "head")
    tables_after_upgrade = asyncio.run(_fetch_table_names(TEST_DATABASE_URL))
    expected_tables = {
        "users",
        "user_preferences",
        "audit_logs",
        "bills",
        "bill_payments",
        "tasks",
        "reminders",
        "background_jobs",
        "documents",
        "document_extractions",
        "events",
        "notifications",
        "push_subscriptions",
        "refresh_tokens",
        "auth_action_tokens",
    }
    assert expected_tables.issubset(tables_after_upgrade)

    command.downgrade(alembic_cfg, "base")
    tables_after_downgrade = asyncio.run(_fetch_table_names(TEST_DATABASE_URL))
    assert expected_tables.isdisjoint(tables_after_downgrade)
