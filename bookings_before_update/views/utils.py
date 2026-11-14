"""
Вспомогательные функции для views.
"""


def attach_validation_error(form, exc):
    """Прикрепляет ошибки Django ValidationError к форме.

    Используем `error_dict` (есть только у словарных ValidationError),
    а не `message_dict` (есть у всех, но у строковых пустой).
    """
    if hasattr(exc, "error_dict"):
        for field, errors in exc.message_dict.items():
            target = None if field == "__all__" else field
            for message in errors:
                form.add_error(target, message)
    else:
        for message in exc.messages:
            form.add_error(None, message)