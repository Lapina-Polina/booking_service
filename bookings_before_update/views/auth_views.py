"""
Представления аутентификации: регистрация и активация аккаунта.
"""
from django.urls import reverse_lazy
from django.views.generic import CreateView
from django.shortcuts import redirect
from django.contrib import messages
from django.utils.http import urlsafe_base64_decode
from django.utils.encoding import force_str
from django.contrib.auth import get_user_model

from bookings.forms import RegisterForm
from utils.email import send_verification_email
from utils.tokens import email_verification_token

User = get_user_model()


class RegisterView(CreateView):
    """
    Регистрация нового пользователя.
    По умолчанию аккаунт создается неактивным (is_active=False).
    На почту отправляется ссылка для активации.
    """
    form_class = RegisterForm
    template_name = "bookings/register.html"
    success_url = reverse_lazy("login")

    def form_valid(self, form):
        # 1. Сохраняем пользователя, но пока не в БД
        user = form.save(commit=False)

        # 2. Отключаем возможность входа до подтверждения почты
        user.is_active = False
        user.save()

        # 3. Отправляем письмо со ссылкой
        send_verification_email(self.request, user)

        # 4. Показываем сообщение
        messages.success(self.request, 'Аккаунт создан. Мы отправили ссылку для активации на вашу почту.')
        return super().form_valid(form)


def activate(request, uidb64, token):
    """
    Активация аккаунта по ссылке из письма.
    """
    try:
        uid = force_str(urlsafe_base64_decode(uidb64))
        user = User.objects.get(pk=uid)
    except (TypeError, ValueError, OverflowError, User.DoesNotExist):
        user = None

    if user is not None and email_verification_token.check_token(user, token):
        if not user.is_active:
            user.is_active = True
            user.save(update_fields=['is_active'])
            messages.success(request, 'Email успешно подтверждён! Теперь вы можете войти.')
        else:
            messages.info(request, 'Этот аккаунт уже был активирован ранее.')
    else:
        messages.error(request, 'Ссылка активации недействительна или устарела.')

    return redirect('login')