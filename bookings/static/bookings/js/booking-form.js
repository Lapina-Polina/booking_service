'use strict';

import { $, $$, fetchJSON } from './utils.js';
import { showToast } from './ui.js';
import { refreshScheduleContent } from './schedule.js';

/*
 * Что изменено по сравнению с прошлой версией:
 *  1. Ошибки полей: убран инлайн-стиль, добавлены классы .field-error /
 *     .field-error--center, role="alert" и aria-invalid на поле.
 *  2. Очистка ошибок снимает aria-invalid.
 *  3. После успешной отправки форма сбрасывается и отправляет событие
 *     'booking:reset' — его должны слушать визуальные пикеры даты и времени,
 *     иначе они остаются с прошлым выбором (рассинхрон с формой).
 *  4. Спиннер: класс .btn-spinner теперь есть в CSS (раньше его не было
 *     и кнопка просто становилась пустой).
 *  5. Группа ошибки времени ищется через closest('.time-picker-col'),
 *     а не через parentElement.
 *  6. Клик по кнопке «Забронировать» в карточке уважает
 *     prefers-reduced-motion.
 */

export function initRoomSelect() {
    const wrapper = $('#custom-room-select');
    const hidden = $('#id_room');
    if (!wrapper || !hidden) return;

    const trigger = wrapper.querySelector('.custom-select-trigger');
    const triggerText = $('#room-trigger-text');
    const list = wrapper.querySelector('.custom-options');
    if (!trigger || !list) return;

    const options = Array.from(list.querySelectorAll('.custom-option'));

    const listId = list.id || 'room-select-list';
    list.id = listId;
    list.setAttribute('role', 'listbox');

    options.forEach((opt, i) => {
        opt.id = opt.id || `${listId}-opt-${i}`;
        opt.setAttribute('role', 'option');
        opt.setAttribute('aria-selected', opt.classList.contains('selected') ? 'true' : 'false');
    });

    let highlightedIndex = -1;

    trigger.setAttribute('tabindex', '0');
    trigger.setAttribute('role', 'combobox');
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-controls', listId);

    const group = wrapper.closest('.form-group');
    const label = group ? group.querySelector('label') : null;
    if (label) {
        if (!label.id) label.id = 'room-select-label';
        trigger.setAttribute('aria-labelledby', label.id);
    }

    if (hidden.value) {
        options.forEach((opt) => {
            const match = opt.dataset.value === hidden.value;
            opt.classList.toggle('selected', match);
            opt.setAttribute('aria-selected', match ? 'true' : 'false');
            if (match && triggerText) triggerText.textContent = opt.textContent;
        });
    }

    function highlight(idx) {
        if (!options.length) return;
        highlightedIndex = Math.max(0, Math.min(options.length - 1, idx));
        options.forEach((o, i) => o.classList.toggle('is-highlighted', i === highlightedIndex));
        const active = options[highlightedIndex];
        if (active) trigger.setAttribute('aria-activedescendant', active.id);
    }

    function openList() {
        wrapper.classList.add('open');
        trigger.setAttribute('aria-expanded', 'true');
        const selectedIdx = options.findIndex((o) => o.classList.contains('selected'));
        highlight(selectedIdx >= 0 ? selectedIdx : 0);
    }

    function closeList(focusTrigger) {
        wrapper.classList.remove('open');
        trigger.setAttribute('aria-expanded', 'false');
        trigger.removeAttribute('aria-activedescendant');
        options.forEach((o) => o.classList.remove('is-highlighted'));
        highlightedIndex = -1;
        if (focusTrigger) trigger.focus({ preventScroll: true });
    }

    function choose(opt) {
        if (!opt) return;
        options.forEach((o) => {
            o.classList.remove('selected');
            o.setAttribute('aria-selected', 'false');
        });
        opt.classList.add('selected');
        opt.setAttribute('aria-selected', 'true');

        hidden.value = opt.dataset.value;
        if (triggerText) triggerText.textContent = opt.textContent;

        closeList(true);
        hidden.dispatchEvent(new Event('change', { bubbles: true }));
    }

    trigger.addEventListener('keydown', (e) => {
        const isOpen = wrapper.classList.contains('open');

        switch (e.key) {
            case 'Enter':
            case ' ':
                e.preventDefault();
                if (isOpen) choose(options[highlightedIndex]);
                else openList();
                break;

            case 'ArrowDown':
                e.preventDefault();
                if (!isOpen) openList();
                else highlight(highlightedIndex + 1);
                break;

            case 'ArrowUp':
                e.preventDefault();
                if (!isOpen) openList();
                else highlight(highlightedIndex - 1);
                break;

            case 'Home':
                if (!isOpen) return;
                e.preventDefault();
                highlight(0);
                break;

            case 'End':
                if (!isOpen) return;
                e.preventDefault();
                highlight(options.length - 1);
                break;

            case 'Escape':
                if (!isOpen) return;
                e.preventDefault();
                closeList(true);
                break;

            case 'Tab':
                if (isOpen) closeList(false);
                break;

            default:
                break;
        }
    });

    options.forEach((opt) => {
        opt.addEventListener('click', () => choose(opt));
        opt.addEventListener('mousemove', () => {
            if (wrapper.classList.contains('open')) {
                highlight(options.indexOf(opt));
            }
        });
    });

    trigger.addEventListener('click', (e) => {
        e.stopPropagation();
        $$('.custom-select-wrapper.open').forEach((w) => {
            if (w === wrapper) return;
            w.classList.remove('open');
            const t = w.querySelector('.custom-select-trigger');
            if (t) t.setAttribute('aria-expanded', 'false');
        });
        if (wrapper.classList.contains('open')) closeList(false);
        else openList();
    });

    document.addEventListener('click', (e) => {
        if (!wrapper.contains(e.target) && wrapper.classList.contains('open')) {
            closeList(false);
        }
    });
}

export function initBookButtons() {
    $$('.btn-book-room').forEach((btn) => {
        if (btn.dataset.bound === '1') return;
        btn.dataset.bound = '1';

        btn.addEventListener('click', (e) => {
            e.preventDefault();

            const roomId = btn.getAttribute('data-room-id');
            const hidden = $('#id_room');
            const wrapper = $('#custom-room-select');
            if (!roomId || !hidden) return;

            hidden.value = roomId;
            hidden.dispatchEvent(new Event('change', { bubbles: true }));

            if (wrapper) {
                const triggerText = $('#room-trigger-text');
                wrapper.querySelectorAll('.custom-option').forEach((opt) => {
                    const match = opt.dataset.value === roomId;
                    opt.classList.toggle('selected', match);
                    opt.setAttribute('aria-selected', match ? 'true' : 'false');
                    if (match && triggerText) triggerText.textContent = opt.textContent.trim();
                });
            }

            const target = $('#booking-form');
            if (!target) return;

            const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });

            // Переносим фокус на заголовок формы, чтобы скринридер понял контекст
            const heading = target.querySelector('h2');
            if (heading) {
                if (!heading.id) heading.id = 'booking-form-title';
                heading.setAttribute('tabindex', '-1');
                heading.focus({ preventScroll: true });
            }
        });
    });
}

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

                if (window.location.pathname.includes('edit')) {
                    setTimeout(() => { window.location.href = '/'; }, 1000);
                    return;
                }

                await refreshScheduleContent();
                form.reset();
                resetRoomTrigger();

                // Пикеры даты/времени строятся в JS — сообщаем им о сбросе
                document.dispatchEvent(new CustomEvent('booking:reset'));
            } else {
                handleErrors(form, res);
            }
        } catch (err) {
            const body = err && err.body;
            if (body && body.errors) handleErrors(form, body);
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
    const wrapper = $('#custom-room-select');
    if (triggerText) triggerText.textContent = 'Выберите переговорную';
    if (wrapper) {
        wrapper.querySelectorAll('.custom-option').forEach((opt) => {
            opt.classList.remove('selected');
            opt.setAttribute('aria-selected', 'false');
        });
    }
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
    if (!group) return;
    group.classList.add('has-error');
    if (group.querySelector('.field-error')) return;

    const span = document.createElement('span');
    span.className = 'field-error' + (extraClass ? ` ${extraClass}` : '');
    span.setAttribute('role', 'alert');
    span.textContent = text;
    group.appendChild(span);
}

function handleErrors(form, data) {
    const globalMessages = [];
    const fieldErrors = (data && data.errors) || {};

    Object.keys(fieldErrors).forEach((fieldName) => {
        const messages = fieldErrors[fieldName] || [];

        if (fieldName === 'non_field_errors' || fieldName === '__all__') {
            globalMessages.push(...messages);
            return;
        }

        if (fieldName === 'start_time') {
            const dateGroup = form.querySelector('.time-error-group');
            if (dateGroup) {
                appendError(dateGroup, 'Ошибка в дате или времени начала');
            } else {
                globalMessages.push(...messages);
            }
            return;
        }

        if (fieldName === 'end_time') {
            const endGroup = form.querySelector('#end-picker')?.closest('.time-picker-col');
            if (endGroup) {
                appendError(endGroup, 'Некорректное время окончания', 'field-error--center');
            } else {
                globalMessages.push(messages[0]);
            }
            return;
        }

        const input = form.querySelector(`[name="${fieldName}"]`);
        if (!input) {
            globalMessages.push(...messages);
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