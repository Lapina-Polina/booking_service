from django.db import transaction
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated, IsAuthenticatedOrReadOnly
from rest_framework.response import Response

from bookings.models import Booking, Room

from .serializers import BookingSerializer, RoomSerializer


class RoomViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = Room.objects.all().order_by('capacity', 'name')
    serializer_class = RoomSerializer
    permission_classes = [IsAuthenticatedOrReadOnly]


class BookingViewSet(viewsets.ModelViewSet):
    serializer_class = BookingSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        if user.is_staff:
            return Booking.objects.all().select_related('room', 'user')
        return Booking.objects.filter(user=user).select_related('room', 'user')

    def perform_create(self, serializer):
        room = serializer.validated_data['room']
        with transaction.atomic():
            Room.objects.select_for_update().get(pk=room.pk)
            serializer.save(user=self.request.user)

    def perform_update(self, serializer):
        room = serializer.validated_data.get('room', serializer.instance.room)
        with transaction.atomic():
            Room.objects.select_for_update().get(pk=room.pk)
            serializer.save()

    @action(detail=True, methods=['post'])
    def cancel(self, request, pk=None):
        with transaction.atomic():
            booking = self.get_object()
            if booking.status == Booking.STATUS_CANCELLED:
                return Response(
                    {'status': 'cancelled', 'message': 'Бронь уже отменена.'},
                    status=status.HTTP_200_OK,
                )
            booking.status = Booking.STATUS_CANCELLED
            booking.save(update_fields=['status'])
        return Response(
            {'status': 'cancelled',
             'message': f'Бронь «{booking.title or "Встреча"}» отменена.'},
            status=status.HTTP_200_OK,
        )

    def destroy(self, request, *args, **kwargs):
        booking = self.get_object()
        if booking.status == Booking.STATUS_CANCELLED:
            return Response(status=status.HTTP_204_NO_CONTENT)
        booking.status = Booking.STATUS_CANCELLED
        booking.save(update_fields=['status'])
        return Response(status=status.HTTP_204_NO_CONTENT)