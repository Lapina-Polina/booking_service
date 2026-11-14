"""
Селекторы комнат.
"""
from bookings.models import Room


def get_filtered_rooms(capacity_range=None, amenity_ids=None):
    """QuerySet комнат с фильтрацией по вместимости и оборудованию (AND)."""
    rooms = (
        Room.objects
        .order_by("capacity", "name")
        .prefetch_related("amenities")
    )

    if amenity_ids:
        for amenity_id in amenity_ids:
            rooms = rooms.filter(amenities__id=amenity_id)

    if capacity_range == "small":
        rooms = rooms.filter(capacity__lte=4)
    elif capacity_range == "medium":
        rooms = rooms.filter(capacity__gt=4, capacity__lte=8)
    elif capacity_range == "large":
        rooms = rooms.filter(capacity__gt=8)

    return rooms