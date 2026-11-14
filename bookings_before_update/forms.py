from django import forms
from django.contrib.auth.forms import UserCreationForm
from django.contrib.auth import get_user_model
from .models import Booking

User = get_user_model()


class BookingForm(forms.ModelForm):
    class Meta:
        model = Booking
        fields = ['room', 'title', 'start_time', 'end_time']
        widgets = {
            'start_time': forms.DateTimeInput(attrs={'type': 'datetime-local'}, format='%Y-%m-%dT%H:%M'),
            'end_time': forms.DateTimeInput(attrs={'type': 'datetime-local'}, format='%Y-%m-%dT%H:%M'),
        }

    def __init__(self, *args, **kwargs):
        self.user = kwargs.pop('user', None)
        rooms_queryset = kwargs.pop('rooms_queryset', None)
        super().__init__(*args, **kwargs)

        for field in self.fields.values():
            field.widget.attrs.setdefault('class', 'form-control')

        self.fields['title'].required = False
        self.fields['title'].widget.attrs['placeholder'] = 'Например: Обсуждение проекта'

        if rooms_queryset is not None:
            self.fields['room'].queryset = rooms_queryset

        if self.user and self.user.is_authenticated and not self.instance.pk:
            self.instance.user = self.user

        self.fields['room'].widget.attrs['data-url'] = '/api/busy-slots/'


class RegisterForm(UserCreationForm):
    """Форма регистрации со стилизованными полями и обязательным Email."""

    # ДОБАВЛЯЕМ ПОЛЕ EMAIL
    email = forms.EmailField(required=True, label='Email', help_text='Нужен для уведомлений о бронях')

    class Meta:
        model = User
        fields = ('username', 'email', 'password1', 'password2')

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        for name, field in self.fields.items():
            field.widget.attrs['class'] = 'input-field'
            field.help_text = ''