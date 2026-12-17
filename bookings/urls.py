"""
Корневые URL приложения bookings.

Порядок важен только для пересекающихся путей: сначала более
специфичные (`report/export/`, `booking/<id>/cancel/`), потом более
общие. Все имена (`name=...`) используются в `{% url %}` шаблонов,
в `reverse()` и `redirect()` во views — при переименовании нужно
обновить везде.
"""
from django.contrib.auth import views as auth_views
from django.urls import path

from .views.auth_views import ThrottledLoginView

from .views import (
    auth_views as reg_views,
    booking_views,
    calendar_views,
    report_views,
    room_views,
)


# Стандартные Django-view для логина/логаута. Вынесены в константы,
# чтобы при необходимости кастомизации (form_class, redirect_authenticated_user,
# extra_context) правка была в одном месте, а не в списке urlpatterns.
login_view = ThrottledLoginView.as_view(template_name="bookings/login.html")
logout_view = auth_views.LogoutView.as_view(next_page="room_list")


urlpatterns = [
    # --- Публичные страницы ---
    path("", room_views.room_list, name="room_list"),
    path("calendar/", calendar_views.calendar_view, name="calendar"),

    # --- Отчёты (только staff, проверка в view) ---
    path("report/", report_views.report_view, name="report"),
    path(
        "report/export/",
        report_views.export_report_csv,
        name="export_report_csv",
    ),

    # --- Действия с конкретной бронью ---
    path(
        "booking/<int:booking_id>/edit/",
        booking_views.edit_booking,
        name="edit_booking",
    ),
    path(
        "booking/<int:booking_id>/cancel/",
        booking_views.cancel_booking,
        name="cancel_booking",
    ),
    path(
        "booking/<int:booking_id>/calendar/",
        booking_views.add_to_google_calendar,
        name="add_to_google_calendar",
    ),

    # --- AJAX-эндпоинт для подсветки занятых слотов ---
    path(
        "api/busy-slots/",
        room_views.get_busy_slots,
        name="get_busy_slots",
    ),

    # --- Аутентификация ---
    path("register/", reg_views.RegisterView.as_view(), name="register"),
    path("login/", login_view, name="login"),
    path("logout/", logout_view, name="logout"),
]