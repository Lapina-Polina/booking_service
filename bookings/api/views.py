"""REST API: комнаты и бронирования.

Все записи идут через bookings.services.booking_service единый путь
для web и API (блокировки, транзакции, перевод IntegrityError в 400).
"""
from datetime import datetime

from django.core.exceptions import ValidationError as DjangoValidationError
from django.utils import timezone

from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError as DRFValidationError
from rest_framework.permissions import IsAuthenticated, IsAuthenticatedOrReadOnly
from rest_framework.response import Response

from bookings.models import Booking, Room
from bookings.services.booking_service import (
    cancel_booking,
    create_booking,
    update_booking,
)

from rest_framework_simplejwt.views import TokenObtainPairView

from .serializers import BookingSerializer, RoomSerializer
from .throttles import LoginRateThrottle


def _as_drf_error(exc: DjangoValidationError):
    """
    Django ValidationError → DRF 400.

    Нужно потому, что из perform_create() DRF не конвертирует
    django.core.exceptions.ValidationError он долетел бы как 500.
    """
    if hasattr(exc, 'message_dict'):
        raise DRFValidationError(exc.message_dict) from exc
    raise DRFValidationError(exc.messages) from exc


class RoomViewSet(viewsets.ReadOnlyModelViewSet):
    """Каталог комнат + поиск свободных на интервал."""

    serializer_class = RoomSerializer
    permission_classes = [IsAuthenticatedOrReadOnly]

    def get_queryset(self):
        qs = (
            Room.objects
            .prefetch_related('amenities')
            .order_by('capacity', 'name')
        )
        params = self.request.query_params

        capacity_min = params.get('capacity_min')
        if capacity_min and capacity_min.isdigit():
            qs = qs.filter(capacity__gte=int(capacity_min))

        amenities = params.get('amenities')
        if amenities:
            ids = [int(x) for x in amenities.split(',') if x.strip().isdigit()]
            for amenity_id in ids:
                qs = qs.filter(amenities__id=amenity_id)

        date_str, start_str, end_str = (
            params.get('date'), params.get('start'), params.get('end')
        )
        if date_str and start_str and end_str:
            try:
                tz = timezone.get_current_timezone()
                start = timezone.make_aware(
                    datetime.fromisoformat(f'{date_str}T{start_str}'), tz
                )
                end = timezone.make_aware(
                    datetime.fromisoformat(f'{date_str}T{end_str}'), tz
                )
            except ValueError:
                raise DRFValidationError(
                    {'date': 'Ожидается date=YYYY-MM-DD, start/end=HH:MM.'}
                )
            if end <= start:
                raise DRFValidationError(
                    {'end': 'Время окончания должно быть позже начала.'}
                )
            busy_rooms = Booking.objects.filter(
                status=Booking.STATUS_ACTIVE,
                start_time__lt=end,
                end_time__gt=start,
            ).values('room_id')
            qs = qs.exclude(id__in=busy_rooms)

        return qs.distinct()


class BookingViewSet(viewsets.ModelViewSet):
    """CRUD бронирований. Все записи — через сервисный слой."""

    serializer_class = BookingSerializer
    permission_classes = [IsAuthenticated]

    # Базовый queryset нужен drf-spectacular: по нему выводится модель
    # и тип path-параметра id. В рантайме используется get_queryset() ниже —
    # там ограничение по правам (staff видит все, остальные только свои).
    queryset = Booking.objects.all()

    def get_queryset(self):
        qs = Booking.objects.select_related('room', 'user')
        if self.request.user.is_staff:
            return qs
        return qs.filter(user=self.request.user)

    def perform_create(self, serializer):
        data = serializer.validated_data
        try:
            serializer.instance = create_booking(
                user=self.request.user,
                room=data['room'],
                start_time=data['start_time'],
                end_time=data['end_time'],
                title=data.get('title'),
            )
        except DjangoValidationError as exc:
            _as_drf_error(exc)

    def perform_update(self, serializer):
        data = serializer.validated_data
        try:
            serializer.instance = update_booking(
                booking=serializer.instance,
                user=self.request.user,
                room=data.get('room'),
                start_time=data.get('start_time'),
                end_time=data.get('end_time'),
                title=data.get('title'),
            )
        except DjangoValidationError as exc:
            _as_drf_error(exc)

    @action(detail=True, methods=['post'])
    def cancel(self, request, pk=None):
        booking = cancel_booking(self.get_object())
        return Response(
            {
                'status': 'cancelled',
                'message': f'Бронь «{booking.title or "Встреча"}» отменена.',
            },
            status=status.HTTP_200_OK,
        )

    def destroy(self, request, *args, **kwargs):
        cancel_booking(self.get_object())
        return Response(status=status.HTTP_204_NO_CONTENT)


class ThrottledTokenObtainPairView(TokenObtainPairView):
    """Выдача JWT с лимитом 5/мин на IP (scope='login') — антибрутфорс."""

    throttle_classes = [LoginRateThrottle]
