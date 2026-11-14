"""
Представления аутентификации: регистрация.

Логин и логаут — стандартные django.contrib.auth.views, подключаются
напрямую в bookings/urls.py. Здесь только регистрация.
"""
from django.urls import reverse_lazy
from django.views.generic import CreateView

from bookings.forms import RegisterForm


class RegisterView(CreateView):
    """
    Регистрация нового пользователя.

    CreateView сам создаёт форму, валидирует и сохраняет объект через
    form.save(). RegisterForm (forms.py) — это UserCreationForm с
    дополнительными проверками.

    После успешной регистрации — редирект на /login/ (success_url).
    Автоматический вход не выполняется намеренно: пользователь вводит
    пароль ещё раз и запоминает его. Это стандартный и понятный UX
    для корпоративных систем.

    Если понадобится авто-вход после регистрации — переопределить
    form_valid() и вызвать django.contrib.auth.login() перед super().
    """

    form_class = RegisterForm
    template_name = "bookings/register.html"
    success_url = reverse_lazy("login")