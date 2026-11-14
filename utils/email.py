# utils/email.py
from django.core.mail import send_mail
from django.urls import reverse
from django.utils.http import urlsafe_base64_encode
from django.utils.encoding import force_bytes
from .tokens import email_verification_token


def send_verification_email(request, user):
    uidb64 = urlsafe_base64_encode(force_bytes(user.pk))
    token = email_verification_token.make_token(user)

    # Ссылка на страницу активации
    activation_url = request.build_absolute_uri(
        reverse('activate', kwargs={'uidb64': uidb64, 'token': token})
    )

    subject = 'Подтверждение регистрации в CORE'
    message = f'''Здравствуйте, {user.username}!

Спасибо за регистрацию на платформе CORE.
Пожалуйста, подтвердите ваш email, перейдя по ссылке ниже:

{activation_url}

Если вы не регистрировались на сайте, просто проигнорируйте это письмо.
'''
    send_mail(subject, message, None, [user.email])