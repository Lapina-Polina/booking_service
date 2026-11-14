"""
Главная страница: каталог комнат, форма бронирования, расписание.
"""
from datetime import datetime, time as dtime, timedelta

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.core.exceptions import ValidationError
from django.db import IntegrityError
from django.http import JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.utils import timezone
from django.views.decorators.http import require_GET

from bookings.forms import BookingForm
from bookings.models import Amenity, Booking, Room
from bookings.selectors.booking_selectors import (
    get_bookings_for_day,
    get_busy_room_ids,
    get_busy_slots_for_api,
)
from bookings.selectors.room_selectors import get_filtered_rooms
from bookings.services.availability_service import is_fully_booked
from bookings.services.booking_service import create_booking
from bookings.views.utils import attach_validation_error


BOOKING_HORIZON_DAYS = 14
WORK_DAY_START = dtime(8, 0)
WORK_DAY_END = dtime(23, 0)


def room_list(request):
    capacity_range = request.GET.get("capacity_range")
    amenity_ids = request.GET.getlist("amenities")
    rooms = get_filtered_rooms(capacity_range, amenity_ids)
    all_amenities = Amenity.objects.all()

    today = timezone.localdate()
    max_date = today + timedelta(days=BOOKING_HORIZON_DAYS - 1)
    date_str = request.GET.get("date")
    filter_date = today

    if date_str:
        try:
            parsed = datetime.strptime(date_str, "%Y-%m-%d").date()
            if today <= parsed <= max_date:
                filter_date = parsed
            else:
                messages.warning(request, "Дата вне доступного диапазона.")
        except ValueError:
            messages.warning(request, "Некорректный формат даты.")

    start_str = (request.GET.get("start") or "").strip()
    end_str = (request.GET.get("end") or "").strip()
    search_time_active = False
    slot_start = slot_end = None

    if start_str and end_str:
        try:
            combined_start = f"{filter_date:%Y-%m-%d} {start_str}"
            combined_end = f"{filter_date:%Y-%m-%d} {end_str}"
            slot_start = timezone.make_aware(
                datetime.strptime(combined_start, "%Y-%m-%d %H:%M")
            )
            slot_end = timezone.make_aware(
                datetime.strptime(combined_end, "%Y-%m-%d %H:%M")
            )
            if slot_start < slot_end:
                if slot_start <= timezone.now():
                    messages.warning(request, "Выбранное время уже прошло.")
                    start_str = ""
                    end_str = ""
                else:
                    busy_room_ids = get_busy_room_ids(slot_start, slot_end)
                    rooms = rooms.exclude(id__in=busy_room_ids)
                    search_time_active = True
        except ValueError:
            pass

    # Все брони за день (для расчета доступности комнат)
    bookings_qs = get_bookings_for_day(filter_date)

    work_start = timezone.make_aware(datetime.combine(filter_date, WORK_DAY_START))
    work_end = timezone.make_aware(datetime.combine(filter_date, WORK_DAY_END))

    is_auth = request.user.is_authenticated
    is_staff_user = is_auth and request.user.is_staff
    current_user_id = request.user.id if is_auth else None

    bookings_by_room: dict = {}
    for b in bookings_qs:
        owns = is_staff_user or (b.user_id == current_user_id)
        if owns:
            b.title = b.title or "Встреча"
        else:
            b.title = "Занято"
        bookings_by_room.setdefault(b.room_id, []).append(b)

    # Логика бейджа «Занята / Свободна»
    rooms_list = list(rooms)
    now = timezone.now()
    for room in rooms_list:
        room_bookings = bookings_by_room.get(room.id, [])
        if search_time_active:
            room.is_busy = any(
                b.start_time < slot_end and b.end_time > slot_start
                for b in room_bookings
            )
        elif filter_date == today:
            room.is_busy = any(
                b.start_time <= now < b.end_time
                for b in room_bookings
            )
        else:
            room.is_busy = is_fully_booked(room_bookings, work_start, work_end)

    if request.method == "POST":
        if not request.user.is_authenticated:
            if request.headers.get("x-requested-with") == "XMLHttpRequest":
                return JsonResponse({
                    "status": "error",
                    "message": "Войдите, чтобы забронировать.",
                })
            return redirect("login")

        form = BookingForm(
            request.POST,
            user=request.user,
            rooms_queryset=rooms,
        )
        if form.is_valid():
            try:
                create_booking(
                    user=request.user,
                    room=form.cleaned_data["room"],
                    start_time=form.cleaned_data["start_time"],
                    end_time=form.cleaned_data["end_time"],
                    title=form.cleaned_data["title"],
                )
            except ValidationError as exc:
                attach_validation_error(form, exc)
            except IntegrityError:
                form.add_error(None, "Этот слот только что заняли.")

            if not form.errors:
                msg = f"Бронирование создано! {form.cleaned_data['room'].name}"
                if request.headers.get("x-requested-with") == "XMLHttpRequest":
                    return JsonResponse({"status": "success", "message": msg})
                messages.success(request, msg)
                return redirect("room_list")

        if request.headers.get("x-requested-with") == "XMLHttpRequest":
            return JsonResponse({
                "status": "error",
                "errors": {
                    k: [str(e) for e in v] for k, v in form.errors.items()
                },
            })
    else:
        form = BookingForm(user=request.user, rooms_queryset=rooms)

    date_options = []
    for i in range(BOOKING_HORIZON_DAYS):
        day = today + timedelta(days=i)
        date_options.append({
            "value": day.strftime("%Y-%m-%d"),
            "label": day.strftime("%d.%m.%Y"),
            "selected": day == filter_date,
        })

    prev_date = filter_date - timedelta(days=1) if filter_date > today else None
    next_date = filter_date + timedelta(days=1) if filter_date < max_date else None

    now_local = timezone.localtime()
    if filter_date == today:
        min_hour = max(8, now_local.hour + 1)
    else:
        min_hour = 8
    min_hour = min(min_hour, 22)

    start_hours_list = [f"{h:02d}:00" for h in range(min_hour, 23)]
    end_hours_list = [f"{h:02d}:00" for h in range(min_hour + 1, 24)]

    # ФИЛЬТРАЦИЯ ДЛЯ ТАБЛИЦЫ: юзер видит только свои, админ - все
    if is_staff_user:
        user_bookings_for_table = bookings_qs
    elif is_auth:
        user_bookings_for_table = bookings_qs.filter(user=request.user)
    else:
        user_bookings_for_table = bookings_qs.none()

    context = {
        "rooms": rooms_list,
        "bookings": user_bookings_for_table,  # Передаем отфильтрованные брони
        "form": form,
        "all_amenities": all_amenities,
        "selected_amenity_ids": [str(a) for a in amenity_ids],
        "filter_date": filter_date.strftime("%Y-%m-%d"),
        "display_date": filter_date,
        "date_options": date_options,
        "today_date": today.strftime("%Y-%m-%d"),
        "search_start": start_str,
        "search_end": end_str,
        "search_time_active": search_time_active,
        "start_hours": start_hours_list,
        "end_hours": end_hours_list,
        "prev_date": prev_date.strftime("%Y-%m-%d") if prev_date else None,
        "next_date": next_date.strftime("%Y-%m-%d") if next_date else None,
    }
    return render(request, "bookings/room_list.html", context)


@login_required
@require_GET
def get_busy_slots(request):
    room_id = request.GET.get("room_id")
    date_str = request.GET.get("date")

    if not room_id or not date_str:
        return JsonResponse({"error": "Не переданы параметры"}, status=400)

    try:
        room = get_object_or_404(Room, pk=int(room_id))
        target_date = datetime.strptime(date_str, "%Y-%m-%d").date()
    except (ValueError, TypeError):
        return JsonResponse({"error": "Неверные данные"}, status=400)

    return JsonResponse({
        "busy_slots": get_busy_slots_for_api(room, target_date),
    })