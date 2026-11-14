"""
HTTP-представления для бронирований: редактирование, отмена,
экспорт в Google Calendar.

Тонкие views: вся бизнес-логика — в bookings/services/booking_service.py,
здесь только разбор запроса, вызов сервиса и формирование ответа.
"""
import urllib.parse
from datetime import timezone as dt_timezone

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.core.exceptions import ValidationError
from django.db import IntegrityError
from django.http import JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.views.decorators.http import require_POST

from bookings.forms import BookingForm
from bookings.models import Booking
from bookings.services.booking_service import (
    cancel_booking as cancel_booking_service,
    update_booking,
)
from bookings.views.utils import attach_validation_error


def _get_user_bookings(user):
    """
    QuerySet броней, доступных пользователю: staff — все, иначе только свои.

    Используется во всех view этого модуля для единообразной проверки прав.
    Отсутствие чужой брони в QuerySet автоматически даёт 404 через
    get_object_or_404 — не 403, чтобы не раскрывать существование чужой
    записи.
    """
    if user.is_staff:
        return Booking.objects.all()
    return Booking.objects.filter(user=user)


@login_required
def edit_booking(request, booking_id):
    """
    GET — показывает форму редактирования брони.
    POST — сохраняет изменения.

    При конфликте расписания (ValidationError от сервиса или
    IntegrityError от ExclusionConstraint в БД) возвращает ту же форму
    с ошибкой, а не 500.
    """
    booking = get_object_or_404(_get_user_bookings(request.user), pk=booking_id)

    if request.method != "POST":
        form = BookingForm(instance=booking, user=request.user)
        return render(
            request,
            "bookings/edit_booking.html",
            {"form": form, "booking": booking},
        )

    form = BookingForm(request.POST, instance=booking, user=request.user)
    if not form.is_valid():
        return render(
            request,
            "bookings/edit_booking.html",
            {"form": form, "booking": booking},
        )

    try:
        update_booking(
            booking=booking,
            room=form.cleaned_data["room"],
            start_time=form.cleaned_data["start_time"],
            end_time=form.cleaned_data["end_time"],
            title=form.cleaned_data["title"],
        )
    except ValidationError as exc:
        attach_validation_error(form, exc)
        return render(
            request,
            "bookings/edit_booking.html",
            {"form": form, "booking": booking},
        )
    except IntegrityError:
        form.add_error(
            None, "Этот слот только что занял другой пользователь."
        )
        return render(
            request,
            "bookings/edit_booking.html",
            {"form": form, "booking": booking},
        )

    messages.success(request, "Бронирование обновлено!")
    return redirect("room_list")


@login_required
@require_POST
def cancel_booking(request, booking_id):
    """
    Отменяет бронь (soft delete через сервис).

    Два формата ответа:
      - AJAX (заголовок X-Requested-With: XMLHttpRequest) → JSON;
      - обычный POST → redirect на главную + flash-сообщение.

    Идемпотентна: повторная отмена не падает (сервис сам делает no-op).
    """
    booking = get_object_or_404(_get_user_bookings(request.user), pk=booking_id)
    cancel_booking_service(booking=booking)

    title = booking.title or "Встреча"
    msg = f"Бронь «{title}» отменена."

    if request.headers.get("x-requested-with") == "XMLHttpRequest":
        return JsonResponse({"status": "success", "message": msg})

    messages.success(request, msg)
    return redirect(reverse("room_list") + "#schedule")


@login_required
def add_to_google_calendar(request, booking_id):
    """
    Редиректит на Google Calendar с предзаполненной формой события.

    Не обращается к Google API — просто формирует URL, по которому
    пользователь кликает. Время передаётся в UTC (формат
    YYYYMMDDTHHMMSSZ, суффикс Z = UTC); Google Calendar сам покажет
    событие в часовом поясе браузера пользователя.

    Используется через GET (ссылка в шаблоне).
    """
    booking = get_object_or_404(_get_user_bookings(request.user), pk=booking_id)

    start = (
        booking.start_time.astimezone(dt_timezone.utc)
        .strftime("%Y%m%dT%H%M%SZ")
    )
    end = (
        booking.end_time.astimezone(dt_timezone.utc)
        .strftime("%Y%m%dT%H%M%SZ")
    )

    event_title = booking.title or "Встреча"
    text = urllib.parse.quote(f"Бронь: {booking.room.name}")
    details = urllib.parse.quote(f"Цель встречи: {event_title}")
    location = urllib.parse.quote(
        f"{booking.room.name}, {booking.room.location}"
    )

    url = (
        "https://calendar.google.com/calendar/render"
        f"?action=TEMPLATE"
        f"&text={text}"
        f"&dates={start}/{end}"
        f"&details={details}"
        f"&location={location}"
    )
    return redirect(url)