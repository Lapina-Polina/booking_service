import urllib.parse
from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.http import JsonResponse
from django.core.exceptions import ValidationError
from django.db import IntegrityError
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from datetime import timezone as dt_timezone
from django.views.decorators.http import require_POST
from bookings.forms import BookingForm
from bookings.models import Booking
from bookings.services.booking_service import update_booking, cancel_booking as cancel_booking_service
from bookings.views.utils import attach_validation_error

@login_required
def edit_booking(request, booking_id):
    qs = Booking.objects.all() if request.user.is_staff else Booking.objects.filter(user=request.user)
    if request.method != 'POST':
        booking = get_object_or_404(qs, pk=booking_id)
        form = BookingForm(instance=booking, user=request.user)
        return render(request, 'bookings/edit_booking.html', {'form': form, 'booking': booking})

    booking = get_object_or_404(qs, pk=booking_id)
    form = BookingForm(request.POST, instance=booking, user=request.user)
    if not form.is_valid():
        return render(request, 'bookings/edit_booking.html', {'form': form, 'booking': booking})

    try:
        update_booking(
            booking=booking,
            room=form.cleaned_data['room'],
            start_time=form.cleaned_data['start_time'],
            end_time=form.cleaned_data['end_time'],
            title=form.cleaned_data['title']
        )
    except ValidationError as exc:
        attach_validation_error(form, exc)
        return render(request, 'bookings/edit_booking.html', {'form': form, 'booking': booking})
    except IntegrityError:
        form.add_error(None, 'Этот слот только что занял другой пользователь.')
        return render(request, 'bookings/edit_booking.html', {'form': form, 'booking': booking})

    messages.success(request, 'Бронирование обновлено!')
    return redirect(reverse('room_list'))

@login_required
@require_POST
def cancel_booking(request, booking_id):
    qs = Booking.objects.all() if request.user.is_staff else Booking.objects.filter(user=request.user)
    booking = get_object_or_404(qs, pk=booking_id)
    cancel_booking_service(booking=booking)
    msg = f'Бронь «{booking.title or "Встреча"}» отменена.'
    if request.headers.get('x-requested-with') == 'XMLHttpRequest':
        return JsonResponse({'status': 'success', 'message': msg})
    messages.success(request, msg)
    return redirect(reverse('room_list') + '#schedule')

@login_required
def add_to_google_calendar(request, booking_id):
    qs = Booking.objects.all() if request.user.is_staff else Booking.objects.filter(user=request.user)
    booking = get_object_or_404(qs, pk=booking_id)
    start = booking.start_time.astimezone(dt_timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    end = booking.end_time.astimezone(dt_timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    title = urllib.parse.quote(f'Бронь: {booking.room.name}')
    details = urllib.parse.quote(f'Цель встречи: {booking.title or "Встреча"}')
    location = urllib.parse.quote(f'{booking.room.name}, {booking.room.location}')
    url = f'https://calendar.google.com/calendar/render?action=TEMPLATE&text={title}&dates={start}/{end}&details={details}&location={location}'
    return redirect(url)