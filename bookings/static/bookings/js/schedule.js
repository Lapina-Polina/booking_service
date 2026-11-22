'use strict';
import { $, fetchJSON, fetchText, csrfToken, prefersReducedMotion } from './utils.js';
import { showToast } from './ui.js';

const STATE_TYPE = 'schedule';
let scheduleAbortCtrl = null;
let cancelBound = false;
let pendingCancelForm = null;

/* ============================================================
   ОТМЕНА БРОНИ — подтверждение через <dialog>
   ============================================================ */

function getCancelDialog() {
    return document.getElementById('cancel-dialog');
}

function openCancelDialog(form) {
    const dialog = getCancelDialog();
    const row = form.closest('tr');
    const title = row?.querySelector('[data-booking-title]')?.textContent?.trim();

    // Фолбэк: браузер без поддержки showModal
    if (!dialog || typeof dialog.showModal !== 'function') {
        if (window.confirm(`Отменить бронирование${title ? ` «${title}»` : ''}? Действие нельзя отменить.`)) {
            submitCancel(form);
        }
        return;
    }

    pendingCancelForm = form;
    const titleNode = document.getElementById('cancel-dialog-booking');
    if (titleNode) titleNode.textContent = title || 'Встреча';
    dialog.returnValue = 'cancel';
    dialog.showModal();
    document.getElementById('cancel-dialog-confirm')?.focus();
}

async function submitCancel(form) {
    const btn = form.querySelector('button[type="submit"]');
    const row = form.closest('tr');
    if (!btn || !row) return;

    btn.disabled = true;
    row.classList.add('is-optimistic-removing');

    try {
        const data = await fetchJSON(form.action, {
            method: 'POST',
            headers: { 'X-CSRFToken': csrfToken() },
        });
        if (data.status !== 'success') throw new Error(data.message || 'Не удалось отменить бронь');

        row.classList.add('is-removing');
        setTimeout(() => {
            row.remove();
            if (!$('#bookings-table-body tr:not(.empty-row)')) renderEmpty();
        }, prefersReducedMotion() ? 0 : 260);

        showToast(data.message || 'Бронь отменена', 'success');
    } catch (err) {
        row.classList.remove('is-optimistic-removing', 'is-removing');
        btn.disabled = false;
        showToast(err.message || 'Ошибка отмены', 'error');
    }
}

/**
 * Делегирование на document — привязывается ОДИН раз.
 * Раньше bindCancelForms() вызывался после каждого AJAX-обновления
 * и навешивал обработчик на каждую форму заново.
 */
export function bindCancelForms() {
    if (cancelBound) return;
    cancelBound = true;

    document.addEventListener('submit', (e) => {
        const form = e.target.closest('.cancel-form');
        if (!form) return;
        e.preventDefault();
        openCancelDialog(form);
    });

    document.addEventListener('click', (e) => {
        const dialog = getCancelDialog();
        if (!dialog || e.target.closest('[data-cancel-dialog-close]')) {
            if (dialog?.open) dialog.close('cancel');
        }
    });

    const dialog = getCancelDialog();
    if (dialog) {
        dialog.addEventListener('close', () => {
            if (dialog.returnValue === 'confirm' && pendingCancelForm) {
                submitCancel(pendingCancelForm);
            }
            pendingCancelForm = null;
        });
    }
}

function renderEmpty() {
    const tbody = $('#bookings-table-body');
    if (!tbody) return;

    // Предпочитаем шаблон из разметки, JS-копия — только фолбэк
    const tpl = document.getElementById('empty-schedule-template');
    if (tpl && 'content' in tpl) {
        tbody.replaceChildren(tpl.content.cloneNode(true));
        return;
    }

    tbody.innerHTML = `
        <tr class="empty-row">
            <td colspan="5">
                <div class="premium-empty-state">
                    <div class="premium-empty-icon" aria-hidden="true">
                        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                            <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                            <line x1="16" y1="2" x2="16" y2="6"></line>
                            <line x1="8" y1="2" x2="8" y2="6"></line>
                            <line x1="3" y1="10" x2="21" y2="10"></line>
                        </svg>
                    </div>
                    <h3>На этот день у вас пока нет броней</h3>
                    <p>Самое время запланировать встречу, собрать команду и забронировать переговорную.</p>
                    <a href="#booking-form" class="btn">Забронировать</a>
                </div>
            </td>
        </tr>
    `;
}

/* ============================================================
   НАВИГАЦИЯ ПО ДНЯМ
   ============================================================ */

export function bindScheduleNav() {
    if (bindScheduleNav.bound) return;
    bindScheduleNav.bound = true;

    document.addEventListener('click', (e) => {
        const link = e.target.closest('.segmented-nav__btn[data-date], .segmented-nav__action[data-date]');
        if (!link || link.matches('[aria-disabled="true"], .is-disabled')) return;

        const newDate = link.getAttribute('data-date');
        if (!newDate) return;

        e.preventDefault();
        const url = new URL(window.location.href);
        url.searchParams.set('date', newDate);
        loadSchedule(url.toString(), { push: true });
    });
}

/* ============================================================
   ЗАГРУЗКА РАСПИСАНИЯ
   ============================================================ */

function startLoading(el) {
    const h = el.offsetHeight;
    el.style.height = `${h}px`;
    el.style.overflow = 'hidden';
    el.setAttribute('aria-busy', 'true');
    if (!prefersReducedMotion()) {
        el.style.transition = 'opacity .25s ease, transform .25s ease';
        el.style.opacity = '0';
        el.style.transform = 'translateY(8px)';
    }
}

function finishLoading(el, startHeight) {
    if (prefersReducedMotion()) {
        el.style.height = '';
        el.style.overflow = '';
        el.removeAttribute('aria-busy');
        return;
    }

    el.style.height = 'auto';
    const endHeight = el.offsetHeight;
    el.style.height = `${startHeight}px`;
    el.style.transition = 'none';
    el.style.transform = 'translateY(-8px)';
    void el.offsetWidth; // сброс стилей перед анимацией

    requestAnimationFrame(() => {
        el.style.transition = 'opacity .4s ease, transform .4s cubic-bezier(0.16, 1, 0.3, 1), height .4s cubic-bezier(0.16, 1, 0.3, 1)';
        el.style.opacity = '1';
        el.style.transform = 'translateY(0)';
        el.style.height = `${endHeight}px`;
    });

    setTimeout(() => {
        el.style.height = '';
        el.style.overflow = '';
        el.style.transition = '';
        el.style.transform = '';
        el.style.opacity = '';
        el.removeAttribute('aria-busy');
    }, 450);
}

function abortLoading(el) {
    el.style.height = '';
    el.style.overflow = '';
    el.style.transition = '';
    el.style.transform = '';
    el.style.opacity = '';
    el.removeAttribute('aria-busy');
}

export async function loadSchedule(url, { push } = {}) {
    if (scheduleAbortCtrl) scheduleAbortCtrl.abort();
    const myCtrl = new AbortController();
    scheduleAbortCtrl = myCtrl;

    const current = $('#schedule-content');
    if (!current) return;

    const startHeight = current.offsetHeight;
    startLoading(current);

    try {
        const html = await fetchText(url, { signal: myCtrl.signal });
        if (myCtrl.signal.aborted) return;

        const doc = new DOMParser().parseFromString(html, 'text/html');
        const fresh = doc.getElementById('schedule-content');
        if (!fresh) return;

        // Двойной rAF вместо магического setTimeout(250)
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        if (myCtrl.signal.aborted) return;

        current.innerHTML = fresh.innerHTML;
        finishLoading(current, startHeight);

        bindCancelForms();
        bindScheduleNav();
        if (push) history.pushState({ type: STATE_TYPE, url }, '', url);
    } catch (err) {
        if (err.name !== 'AbortError') {
            abortLoading(current);
            window.location.href = url;
        }
    }
}

export async function refreshScheduleContent() {
    const current = $('#schedule-content');
    if (!current) return;

    const startHeight = current.offsetHeight;
    startLoading(current);

    try {
        const html = await fetchText(window.location.href);
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const fresh = doc.getElementById('schedule-content');
        if (!fresh) return;

        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));

        current.innerHTML = fresh.innerHTML;
        finishLoading(current, startHeight);

        bindCancelForms();
        bindScheduleNav();
    } catch (_) {
        abortLoading(current);
    }
}

/* ============================================================
   ИНИЦИАЛИЗАЦИЯ
   ============================================================ */

export function initSchedule() {
    bindScheduleNav();
    bindCancelForms();

    if (initSchedule.popBound) return;
    initSchedule.popBound = true;

    // Обрабатываем «Назад» только если состояние создал этот модуль.
    // Раньше schedule.js и search.js одновременно грузили страницу.
    window.addEventListener('popstate', (e) => {
        if (e.state?.type !== STATE_TYPE) return;
        loadSchedule(window.location.href, { push: false });
    });
}
