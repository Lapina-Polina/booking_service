from django.contrib import admin
from .models import Booking, Room, Amenity


# =====================================================================
# ИНЛАЙН ДЛЯ БРОНИРОВАНИЙ
# Позволяет видеть и редактировать бронирования прямо внутри карточки
# переговорной комнаты. Заказчику будет удобно.
# =====================================================================
class BookingInline(admin.TabularInline):
    model = Booking
    extra = 1
    fields = ('user', 'title', 'start_time', 'end_time', 'status')
    autocomplete_fields = ('user',)  # Автодополнение для выбора пользователя


# =====================================================================
# ОБОРУДОВАНИЕ
# =====================================================================
@admin.register(Amenity)
class AmenityAdmin(admin.ModelAdmin):
    list_display = ('name', 'icon')
    search_fields = ('name',)


# =====================================================================
# ПЕРЕГОВОРНЫЕ КОМНАТЫ
# =====================================================================
@admin.register(Room)
class RoomAdmin(admin.ModelAdmin):
    list_display = ('name', 'capacity', 'location')
    list_filter = ('capacity',)
    search_fields = ('name', 'location')
    filter_horizontal = ('amenities',)  # Удобный выбор оборудования
    inlines = [BookingInline]  # Выводим бронирования прямо в комнате


# =====================================================================
# БРОНИРОВАНИЯ
# =====================================================================
@admin.register(Booking)
class BookingAdmin(admin.ModelAdmin):
    list_display = ('room', 'title', 'start_time', 'end_time', 'status', 'user', 'reminder_sent_at')
    list_filter = ('status', 'room')
    search_fields = ('title', 'user__username')
    date_hierarchy = 'start_time'
    list_select_related = ('room', 'user')
    readonly_fields = ('created_at', 'reminder_sent_at')

    # Автодополнение полей (работает, если в RoomAdmin и UserAdmin задан search_fields)
    autocomplete_fields = ('room', 'user')