from __future__ import annotations

from datetime import datetime, date

from sqlalchemy import Date, DateTime, Enum, Integer, JSON, String, Text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class Appointment(Base):
    __tablename__ = "appointments"

    appointment_id: Mapped[str] = mapped_column(String(36), primary_key=True)
    carrier_id: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    reference: Mapped[str | None] = mapped_column(String(255), nullable=True)
    start: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    end: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    slots: Mapped[int] = mapped_column(Integer, nullable=False)
    door: Mapped[int | None] = mapped_column(Integer, nullable=True)
    status: Mapped[str] = mapped_column(
        Enum("BOOKED", "CANCELLED", name="appointment_status"), nullable=False, default="BOOKED"
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class BookingDayLock(Base):
    """One row per UTC booking date. SELECT ... FOR UPDATE on this row
    serializes all bookings/cancellations for that day (see services/booking.py)."""

    __tablename__ = "booking_day_locks"

    booking_date: Mapped[date] = mapped_column(Date, primary_key=True)


class AiActionLog(Base):
    __tablename__ = "ai_action_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    plan_id: Mapped[str] = mapped_column(String(36), nullable=False, unique=True, index=True)
    user_prompt: Mapped[str] = mapped_column(Text, nullable=False)
    proposed_actions: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    results: Mapped[list | None] = mapped_column(JSON, nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="PROPOSED")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
