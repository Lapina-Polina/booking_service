'use strict';
import { $, $$, fetchJSON } from './utils.js';
import { showToast } from './ui.js';
import { refreshScheduleContent } from './schedule.js';

export function initRoomSelect() {
    const wrapper = $('#custom-room-select');
    const hidden = $('#id_room');
    if (!wrapper || !hidden) return;
    const trigger = wrapper.querySelector('.custom-select-trigger');
    const triggerText = $('#room-trigger-text');
    const list = wrapper.querySelector('.custom-options');
    const options = list.querySelectorAll('.custom-option');

    let highlightedIndex = -1;
    trigger.setAttribute('tabindex', '0');
    trigger.setAttribute('role', 'combobox');
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');

    if (hidden.value) {
        options.forEach(opt => {
            if (opt.dataset.value === hidden.value) {
                opt.classList.add('selected');
                if (triggerText) triggerText.textContent = opt.textContent;
            }
        });
    }

    function highlight(idx) {
        options.forEach((o, i) => o.classList.toggle('is-highlighted', i === idx));
        highlightedIndex = idx;
    }

    function openList() {
        wrapper.classList.add('open');
        trigger.setAttribute('aria-expanded', 'true');
        const selectedIdx = Array.from(options).findIndex(o => o.classList.contains('selected'));
        highlight(selectedIdx >= 0 ? selectedIdx : 0);
    }

    function closeList() {
        wrapper.classList.remove('open');
        trigger.setAttribute('aria-expanded', 'false');
        highlight(-1);
    }

    trigger.addEventListener('keydown', (e) => {
        const isOpen = wrapper.classList.contains('open');
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            if (isOpen && highlightedIndex >= 0) options[highlightedIndex].click();
            else openList();
        } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (!isOpen) openList();
            else highlight(Math.min(options.length - 1, highlightedIndex + 1));
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (!isOpen) openList();
            else highlight(Math.max(0, highlightedIndex - 1));
        } else if (e.key === 'Escape' && isOpen) {
            e.preventDefault();
            closeList();
        } else if (e.key === 'Tab' && isOpen) {
            closeList();
        }
    });

    options.forEach(opt => {
        opt.addEventListener('click', () => {
            options.forEach(o => o.classList.remove('selected'));
            opt.classList.add('selected');
            hidden.value = opt.dataset.value;
            if (triggerText) triggerText.textContent = opt.textContent;
            closeList();
            trigger.focus({ preventScroll: true });
            hidden.dispatchEvent(new Event('change', { bubbles: true }));
        });
    });

    trigger.addEventListener('click', (e) => {
        e.stopPropagation();
        $$('.custom-select-wrapper.open').forEach(w => { if (w !== wrapper) w.classList.remove('open'); });
        if (wrapper.classList.contains('open')) closeList();
        else openList();
    });

    document.addEventListener('click', (e) => {
        if (!wrapper.contains(e.target) && wrapper.classList.contains('open')) closeList();
    });
}

export function initBookButtons() {
    $$('.btn-book-room').forEach(btn => {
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
                wrapper.querySelectorAll('.custom-option').forEach(opt => {
                    const match = opt.dataset.value === roomId;
                    opt.classList.toggle('selected', match);
                    if (match && triggerText) {
                        // Принудительно обновляем текст триггера
                        triggerText.textContent = opt.textContent.trim();
                    }
                });
            }

            // Плавно скроллим к форме
            $('#booking-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
    });
}

export function initBookingForm() {
    const form = $('#booking-form-ajax');
    if (!form) return;

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = form.querySelector('button[type="submit"]');
        if (!btn) return;

        const orig = btn.textContent;
        btn.disabled = true;
        btn.innerHTML = '<span class="btn-spinner"></span>Отправка…';

        clearErrors(form);

        try {
            const res = await fetchJSON(window.location.href, { method: 'POST', body: new FormData(form) });

            if (res.status === 'success') {
                showToast(res.message || 'Бронирование создано!', 'success');

                if (window.location.pathname.includes('edit')) {
                    setTimeout(() => { window.location.href = '/'; }, 1000);
                    return;
                }

                await refreshScheduleContent();
                form.reset();

                const triggerText = $('#room-trigger-text');
                const wrapper = $('#custom-room-select');
                if (triggerText) triggerText.textContent = 'Выберите переговорную';
                if (wrapper) wrapper.querySelectorAll('.custom-option').forEach(opt => opt.classList.remove('selected'));

            } else {
                handleErrors(form, res);
            }
        } catch (err) {
            const body = err.body;
            if (body && body.errors) handleErrors(form, body);
            else showToast('Ошибка сети. Попробуйте еще раз.', 'error');
        } finally {
            btn.disabled = false;
            btn.textContent = orig;
        }
    });

    form.querySelectorAll('input, select').forEach(input => {
        input.addEventListener('input', () => {
            const group = input.closest('.form-group');
            if (group) {
                group.classList.remove('has-error');
                const errorText = group.querySelector('.field-error');
                if (errorText) errorText.remove();
            }
        });
    });
}

function clearErrors(form) {
    form.querySelectorAll('.form-group').forEach(g => g.classList.remove('has-error'));
    form.querySelectorAll('.field-error').forEach(e => e.remove());
}

function handleErrors(form, data) {
    const globalMessages = [];
    const fieldErrors = data.errors || {};

    Object.keys(fieldErrors).forEach(fieldName => {
        const messages = fieldErrors[fieldName];

        if (fieldName === 'non_field_errors' || fieldName === '__all__') {
            globalMessages.push(...messages);
            return;
        }

        if (fieldName === 'start_time') {
            const dateGroup = form.querySelector('.time-error-group');
            if (dateGroup) {
                dateGroup.classList.add('has-error');
                if (!dateGroup.querySelector('.field-error')) {
                    const errorSpan = document.createElement('span');
                    errorSpan.className = 'field-error';
                    errorSpan.style.marginTop = '8px';
                    errorSpan.textContent = 'Ошибка в дате или времени начала';
                    dateGroup.appendChild(errorSpan);
                }
            } else {
                globalMessages.push(...messages);
            }
            return;
        }

        if (fieldName === 'end_time') {
            const endGroup = form.querySelector('#end-picker')?.parentElement;
            if (endGroup) {
                endGroup.classList.add('has-error');
                if (!endGroup.querySelector('.field-error')) {
                    const errorSpan = document.createElement('span');
                    errorSpan.className = 'field-error';
                    errorSpan.style.display = 'block';
                    errorSpan.style.textAlign = 'center';
                    errorSpan.textContent = 'Некорректное время окончания';
                    endGroup.appendChild(errorSpan);
                }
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

        let group = input.closest('.form-group') || input.parentElement;
        group.classList.add('has-error');

        const errorSpan = document.createElement('span');
        errorSpan.className = 'field-error';
        errorSpan.textContent = messages[0];
        group.appendChild(errorSpan);
    });

    if (data.message && globalMessages.length === 0) {
        globalMessages.push(data.message);
    }

    if (globalMessages.length > 0) {
        showToast(globalMessages[0], 'error');
    }
}