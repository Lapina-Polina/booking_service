from django.urls import path
from django.contrib.auth import views as auth_views
from . import views

urlpatterns = [
    path('', views.room_list, name='room_list'),
    path('calendar/', views.calendar_view, name='calendar'),
    path('report/', views.report_view, name='report'),
    path('report/export/', views.export_report_csv, name='export_report_csv'),
    path('booking/<int:booking_id>/calendar/', views.add_to_google_calendar, name='add_to_google_calendar'),

    # API для занятых слотов
    path('api/busy-slots/', views.get_busy_slots, name='get_busy_slots'),

    path('booking/<int:booking_id>/edit/', views.edit_booking, name='edit_booking'),
    path('booking/<int:booking_id>/cancel/', views.cancel_booking, name='cancel_booking'),

    # Авторизация
    path('register/', views.RegisterView.as_view(), name='register'),
    path('login/', auth_views.LoginView.as_view(template_name='bookings/login.html'), name='login'),
    path('logout/', auth_views.LogoutView.as_view(next_page='room_list'), name='logout'),

]