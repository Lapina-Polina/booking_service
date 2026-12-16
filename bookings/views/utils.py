"""
Вспомогательные функции для views.

Здесь только то, что используется в нескольких views — чтобы не
дублировать логику в booking_views.py, room_views.py и т.д.
"""


def attach_validation_error(form, exc):
    """
    Прикрепляет ошибки Django ValidationError к форме.

    Используется, когда сервис (bookings/services/booking_service.py)
    поднимает ValidationError с бизнес-правилами, а view должен показать
    их пользователю в форме, а не как 500.

    Обрабатывает два формата Django ValidationError:
      1. exc.message_dict — {field_name: [msg1, msg2, ...]}
         (например, {"start_time": ["Нельзя бронировать в прошлом."]})
      2. exc.messages — [msg1, msg2, ...] (ошибки без привязки к полю,
         например, из ValidationError("Комната уже занята."))

    Поле "__all__" в message_dict трактуется как «ошибка формы в целом»
    и передаётся в add_error(None, ...) — Django кладёт её в
    non_field_errors (то, что в шаблоне показывается над полями).

    Если поля с таким именем в форме нет, Django сам положит ошибку в
    non_field_errors — так что безопасно передавать любые имена.

    Args:
        form: forms.Form или forms.ModelForm.
        exc: django.core.exceptions.ValidationError из сервисного слоя.
    """
    if hasattr(exc, "message_dict"):
        for field, errors in exc.message_dict.items():
            # "__all__" от Django = «ошибка всей формы», а не поля.
            target = None if field == "__all__" or field not in form.fields else field
            for message in errors:
                form.add_error(target, message)
    else:
        for message in exc.messages:
            form.add_error(None, message)