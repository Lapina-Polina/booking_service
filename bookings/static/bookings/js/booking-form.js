'use strict';

/* ================================================================
   booking-form.js — выбор комнаты и отправка формы
   ----------------------------------------------------------------
   ВЛАДЕЛЕЦ: .room-pick, #booking-form-ajax.
   Функции initRoomSelect здесь больше нет: в разметке комнату
   выбирают карточки .room-pick__item, и второй обработчик только
   дублировал события change.
   ================================================================ */

import { $, $$, fetchJSON } from './utils.js';
import { showToast } from './ui.js';
import { refreshScheduleContent } from './schedule.js';

/* ============================================================
   ВЫБОР КОМНАТЫ
   ============================================================ */
export function initRoomPick() {
    const pick = $('#room-pick');
    if (!pick || pick.dataset.bound === '1') return;
    pick.dataset.bound = '1';

    const items = Array.from(pick.querySelectorAll('.room-pick__item'));
    /* .booking-form вместо #booking-form-ajax: тот же виджет нужен
       и на главной, и на странице редактирования (там форма без id). */
    const select = document.querySelector('.booking-form select[name="room"]');
    const triggerText = $('#room-trigger-text');

    function apply(id) {
        if (!id) return;
        const sid = String(id);

        items.forEach((el) => {
            const on = el.dataset.roomId === sid;
            el.classList.toggle('is-active', on);
            el.setAttribute('aria-checked', on ? 'true' : 'false');
            el.setAttribute('tabindex', on ? '0' : '-1');
        });

        if (select && select.value !== sid) {
            select.value = sid;
            select.dispatchEvent(new Event('change', { bubbles: true }));
        }

        if (triggerText) {
            const name = pick.querySelector(
                '.room-pick__item[data-room-id="' + sid + '"] .room-pick__name'
            );
            if (name) triggerText.textContent = name.textContent.trim();
        }
    }

    items.forEach((el) => {
        el.addEventListener('click', () => apply(el.dataset.roomId));

        /* Стрелки внутри радиогруппы */
        el.addEventListener('keydown', (e) => {
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' &&
                e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
            e.preventDefault();

            const dir = (e.key === 'ArrowDown' || e.key === 'ArrowRight') ? 1 : -1;
            const idx = items.indexOf(el);
            const next = items[(idx + dir + items.length) % items.length];
            if (next) {
                apply(next.dataset.roomId);
                next.focus({ preventScroll: true });
            }
        });
    });

    /* Кнопка «Забронировать» в карточке комнаты выбирает её здесь */
    $$('.btn-book-room').forEach((btn) => {
        if (btn.dataset.pickBound === '1') return;
        btn.dataset.pickBound = '1';
        btn.addEventListener('click', () => apply(btn.dataset.roomId));
    });

    /* Форма сброшена после успешной брони */
    document.addEventListener('booking:reset', () => {
        items.forEach((el) => {
            el.classList.remove('is-active');
            el.setAttribute('aria-checked', 'false');
            el.setAttribute('tabindex', '-1');
        });
        if (triggerText) triggerText.textContent = 'Выберите переговорную';
    });

    /* Комната пришла с сервера (редактирование брони) */
    if (select && select.value) apply(select.value);
}

/* ============================================================
   КНОПКИ «ЗАБРОНИРОВАТЬ» В КАРТОЧКАХ
   Скролл делает якорь + Lenis (или браузер). Здесь — только фокус,
   иначе страницу тянут два механизма одновременно.
   ============================================================ */
export function initBookButtons() {
    $$('.btn-book-room').forEach((btn) => {
        if (btn.dataset.bound === '1') return;
        btn.dataset.bound = '1';

        btn.addEventListener('click', () => {
            const target = $('#booking-form');
            if (!target) return;

            const heading = target.querySelector('.booking__title') || target.querySelector('h2');
            if (!heading) return;

            if (!heading.id) heading.id = 'booking-form-title';
            heading.setAttribute('tabindex', '-1');
            heading.focus({ preventScroll: true });
        });
    });
}

/* ============================================================
   ОТПРАВКА ФОРМЫ
   ============================================================ */
export function initBookingForm() {
    const form = $('#booking-form-ajax');
    if (!form || form.dataset.bound === '1') return;
    form.dataset.bound = '1';

    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        const btn = form.querySelector('button[type="submit"]');
        if (!btn || btn.disabled) return;

        const originalHtml = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = '<span class="btn-spinner" aria-hidden="true"></span>Отправка…';

        clearErrors(form);

        try {
            const res = await fetchJSON(window.location.href, {
                method: 'POST',
                body: new FormData(form),
            });

            if (res.status === 'success') {
                showToast(res.message || 'Бронирование создано!', 'success');

                if (window.location.pathname.indexOf('edit') !== -1) {
                    setTimeout(() => { window.location.href = '/'; }, 1000);
                    return;
                }

                await refreshScheduleContent();
                form.reset();
                resetRoomTrigger();

                /* Пикеры даты/времени строятся в JS — сообщаем им о сбросе */
                document.dispatchEvent(new CustomEvent('booking:reset'));
            } else {
                handleErrors(form, res);
            }
        } catch (err) {
            const body = err && err.body;
            if (body && body.errors) handleErrors(form, body);
            else if (err && err.isTimeout) showToast('Сервер не ответил. Попробуйте ещё раз.', 'error');
            else showToast('Ошибка сети. Попробуйте ещё раз.', 'error');
        } finally {
            btn.disabled = false;
            btn.innerHTML = originalHtml;
        }
    });

    form.querySelectorAll('input, select').forEach((input) => {
        input.addEventListener('input', () => clearFieldError(input));
        input.addEventListener('change', () => clearFieldError(input));
    });
}

function resetRoomTrigger() {
    const triggerText = $('#room-trigger-text');
    if (triggerText) triggerText.textContent = 'Выберите переговорную';
}

function clearFieldError(input) {
    const group = input.closest('.form-group');
    if (!group) return;
    group.classList.remove('has-error');
    const errorText = group.querySelector('.field-error');
    if (errorText) errorText.remove();
    input.removeAttribute('aria-invalid');
}

function clearErrors(form) {
    form.querySelectorAll('.form-group').forEach((g) => g.classList.remove('has-error'));
    form.querySelectorAll('.time-picker-col').forEach((g) => g.classList.remove('has-error'));
    form.querySelectorAll('.field-error').forEach((el) => el.remove());
    form.querySelectorAll('[aria-invalid="true"]').forEach((el) => el.removeAttribute('aria-invalid'));
}

function appendError(group, text, extraClass) {
    if (!group || !text) return;
    group.classList.add('has-error');
    if (group.querySelector('.field-error')) return;

    const span = document.createElement('span');
    span.className = 'field-error' + (extraClass ? ' ' + extraClass : '');
    span.setAttribute('role', 'alert');
    span.textContent = text;
    group.appendChild(span);
}

function handleErrors(form, data) {
    const globalMessages = [];
    const fieldErrors = (data && data.errors) || {};

    Object.keys(fieldErrors).forEach((fieldName) => {
        const messages = fieldErrors[fieldName] || [];
        if (!messages.length) return;

        if (fieldName === 'non_field_errors' || fieldName === '__all__') {
            globalMessages.push(messages[0]);
            return;
        }

        if (fieldName === 'start_time') {
            const group = form.querySelector('.time-error-group');
            if (group) appendError(group, messages[0] || 'Ошибка в дате или времени начала');
            else globalMessages.push(messages[0]);
            return;
        }

        if (fieldName === 'end_time') {
            const endPicker = form.querySelector('#end-picker');
            const group = endPicker ? endPicker.closest('.time-picker-col') : null;
            if (group) appendError(group, messages[0] || 'Некорректное время окончания', 'field-error--center');
            else globalMessages.push(messages[0]);
            return;
        }

        const input = form.querySelector('[name="' + fieldName + '"]');
        if (!input) {
            globalMessages.push(messages[0]);
            return;
        }

        const group = input.closest('.form-group') || input.parentElement;
        input.setAttribute('aria-invalid', 'true');
        appendError(group, messages[0]);
    });

    if (data && data.message && globalMessages.length === 0) {
        globalMessages.push(data.message);
    }

    if (globalMessages.length > 0) {
        showToast(globalMessages[0], 'error');
    }
}
