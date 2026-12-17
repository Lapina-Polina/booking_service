"""
Представления отчётов: HTML-страница статистики и экспорт в CSV.

Доступ только для staff. Обычному пользователю показывается flash-ошибка
и редирект на главную (не 403), чтобы не раскрывать существование
страницы аналитики.
"""
import csv

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.http import HttpResponse
from django.shortcuts import redirect, render
from django.views.decorators.http import require_GET

from bookings.selectors.report_selectors import get_room_usage_stats

def _csv_safe(value):
    """Защита от CSV-инъекций: Excel исполняет ячейки с = + - @ и табом."""
    text = str(value)
    if text[:1] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + text
    return text



@login_required
@require_GET
def report_view(request):
    """
    HTML-страница аналитики за текущий месяц.

    Данные — get_room_usage_stats() с дефолтным периодом (с начала
    текущего месяца по первый день следующего). Шаблон
    bookings/report.html принимает список словарей с ключами
    room_name / booking_count / total_hours.
    """
    if not request.user.is_staff:
        messages.error(request, "У вас нет прав для просмотра аналитики.")
        return redirect("room_list")

    return render(
        request,
        "bookings/report.html",
        {"report_data": get_room_usage_stats()},
    )


@login_required
@require_GET
def export_report_csv(request):
    """
    Экспорт отчёта за текущий месяц в CSV.

    Технические детали:
      - content_type='text/csv; charset=utf-8-sig' — Python при кодировании
        ответа использует кодек utf-8-sig, который добавляет BOM в начало
        файла. Excel без BOM не распознаёт UTF-8 и показывает русский
        текст кракозябрами.
      - delimiter=';' — стандарт для русской локали Excel (в русской
        версии запятая — десятичный разделитель, а не разделитель колонок).
      - filename в Content-Disposition — задаёт имя файла при скачивании.
    """
    if not request.user.is_staff:
        messages.error(request, "У вас нет прав для выгрузки отчётов.")
        return redirect("room_list")

    response = HttpResponse(content_type="text/csv; charset=utf-8-sig")
    response["Content-Disposition"] = 'attachment; filename="core_report.csv"'

    writer = csv.writer(response, delimiter=";")
    writer.writerow(["Переговорная", "Количество броней", "Всего часов"])

    for row in get_room_usage_stats():
        writer.writerow([
            _csv_safe(row["room_name"]),
            row["booking_count"],
            row["total_hours"],
        ])

    return response