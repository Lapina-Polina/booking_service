from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from bookings.models import Booking, Room


class RoomSerializer(serializers.ModelSerializer):
    class Meta:
        model = Room
        fields = ['id', 'name', 'capacity', 'location', 'description', 'image']
        read_only_fields = fields


class BookingSerializer(serializers.ModelSerializer):
    user = serializers.ReadOnlyField(source='user.username')

    class Meta:
        model = Booking
        fields = ['id', 'room', 'title', 'start_time', 'end_time', 'status', 'user']
        read_only_fields = ['id', 'status', 'user']

    def validate(self, attrs):
        # ЖЕСТКИЙ ФИКС: собираем объект из текущих данных + измененных полей (PATCH/PUT)
        if self.instance is not None:
            instance = Booking(
                room=attrs.get('room', self.instance.room),
                title=attrs.get('title', self.instance.title),
                start_time=attrs.get('start_time', self.instance.start_time),
                end_time=attrs.get('end_time', self.instance.end_time),
                status=self.instance.status,  # ВАЖНО: сохраняем статус (например, cancelled)
                user=self.instance.user,
            )
            instance.pk = self.instance.pk
            instance._state.adding = False
        else:
            instance = Booking(**attrs)
            instance.user = self.context['request'].user

        try:
            instance.clean()
        except DjangoValidationError as e:
            if hasattr(e, 'message_dict'):
                raise serializers.ValidationError(e.message_dict)
            raise serializers.ValidationError(e.messages)

        return attrs

    def create(self, validated_data):
        try:
            return super().create(validated_data)
        except DjangoValidationError as e:
            if hasattr(e, 'message_dict'):
                raise serializers.ValidationError(e.message_dict)
            raise serializers.ValidationError(e.messages)

    def update(self, instance, validated_data):
        try:
            return super().update(instance, validated_data)
        except DjangoValidationError as e:
            if hasattr(e, 'message_dict'):
                raise serializers.ValidationError(e.message_dict)
            raise serializers.ValidationError(e.messages)