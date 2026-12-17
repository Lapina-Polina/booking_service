"""
Представления аутентификации: регистрация.

Логин и логаут — стандартные django.contrib.auth.views, подключаются
напрямую в bookings/urls.py. Здесь только регистрация.
"""
from django.contrib import messages
from django.contrib.auth import views as auth_views
from django.core.cache import cache
from django.shortcuts import redirect
from django.urls import reverse_lazy
from django.views.generic import CreateView

from bookings.forms import RegisterForm


def _client_ip(request):
    """IP клиента с учётом reverse proxy (nginx)."""
    xff = request.META.get("HTTP_X_FORWARDED_FOR")
    if xff:
        return xff.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR", "")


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


class ThrottledLoginView(auth_views.LoginView):
    """Вход с лимитом неудачных попыток: 5 за 5 минут на IP."""

    MAX_ATTEMPTS = 5
    WINDOW = 300

    def post(self, request, *args, **kwargs):
        key = f"login_fail:{_client_ip(request)}"
        if cache.get(key, 0) >= self.MAX_ATTEMPTS:
            messages.error(
                request,
                "Слишком много неудачных попыток входа. Попробуйте через 5 минут.",
            )
            return redirect(request.get_full_path())
        response = super().post(request, *args, **kwargs)
        if request.user.is_authenticated:
            cache.delete(key)
        else:
            cache.set(key, cache.get(key, 0) + 1, self.WINDOW)
        return response
