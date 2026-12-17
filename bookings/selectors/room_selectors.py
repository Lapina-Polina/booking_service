"""
Селекторы комнат.

Слой только для чтения: подготовка QuerySet'ов для отображения в
шаблонах и API. Никаких операций записи и бизнес-логики.
"""
from bookings.models import Room


def get_filtered_rooms(capacity_range=None, amenity_ids=None):
    """
    Возвращает QuerySet комнат с фильтрацией по вместимости и оборудованию.

    Args:
        capacity_range: str | None. Один из вариантов:
            - "small"  — до 4 человек включительно (capacity <= 4);
            - "medium" — от 5 до 8 включительно (4 < capacity <= 8);
            - "large"  — более 8 человек (capacity > 8).
            Любое другое значение (включая None) — без фильтра по вместимости.
        amenity_ids: list[int] | None. ID оборудования. Если передан
            непустой список, остаются только комнаты, у которых есть
            ВСЕ указанные удобства (логика "И"). None или [] — без фильтра.

    Returns:
        QuerySet[Room], отсортированный по (capacity, name).

    Notes:
        - prefetch_related("amenities") — чтобы при рендере карточки
          комнаты не было N+1 на бейджах оборудования.
        - Цикл по amenity_ids вместо __in обеспечивает логику "И"
          (комната должна иметь каждое из выбранных удобств).
    """
    rooms = (
        Room.objects
        .order_by("capacity", "name")
        .prefetch_related("amenities")
    )

    # Фильтр по оборудованию (Логика "И" — должны быть ВСЕ выбранные)
    if amenity_ids:
        # id приходят из GET как строки: '?amenities=1&amenities=abc'
        # должно мусор отбрасывать, а не падать с ValueError (500).
        cleaned = []
        for raw in amenity_ids:
            try:
                cleaned.append(int(raw))
            except (TypeError, ValueError):
                continue
        for amenity_id in cleaned:
            rooms = rooms.filter(amenities__id=amenity_id)
        if cleaned:
            rooms = rooms.distinct()

    # Фильтр по вместимости
    if capacity_range == "small":
        rooms = rooms.filter(capacity__lte=4)
    elif capacity_range == "medium":
        rooms = rooms.filter(capacity__gt=4, capacity__lte=8)
    elif capacity_range == "large":
        rooms = rooms.filter(capacity__gt=8)

    return rooms