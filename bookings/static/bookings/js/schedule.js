'use strict';

/* ================================================================
   schedule.js — расписание моих броней
   ----------------------------------------------------------------
   ВЛАДЕЛЕЦ: #schedule-content, <dialog> отмены брони.

   ПЕРЕЛИСТЫВАНИЕ ДНЯ:
   Старый день уезжает в сторону и растворяется, новый приезжает
   с противоположной стороны и проявляется. Направление зависит
   от того, куда листаем: вперёд — влево, назад — вправо.

   ПОЧЕМУ ПОДВИСАЛО (исправлено здесь):
   • Высота анимировалась ПОСЛЕ слайда: 420 + 340 = 760 мс,
     плюс время сети. Субъективно — «зависло».
     Теперь слайд и высота идут ОДНОВРЕМЕННО: 400 мс всего.
   • В конце стоял второй `el.innerHTML = html` — контент
     заново парсился и перерисовывался, отсюда рывок на финише.
     Теперь старый слой просто удаляется, а новый становится
     обычным содержимым: перепарсинга нет вообще.
   • `will-change` оставался на слоях — браузер держал лишние
     слои в памяти. Теперь снимается вместе со слоем.

   ПРОЧЕЕ (сохранено):
   • Отмена брони через <dialog>, клик по подложке закрывает.
   • is-optimistic-removing снимается при is-removing.
   • Если сервер вернул страницу без #schedule-content — блок
     не остаётся в состоянии загрузки.
   • refreshScheduleContent со своим AbortController.
   ================================================================ */

import { $, fetchJSON, fetchText, csrfToken, prefersReducedMotion } from './utils.js';
import { showToast } from './ui.js';

const STATE_TYPE = 'schedule';

/* Длительности. Слайд и высота — одна длительность, идут параллельно. */
const SLIDE_MS = 400;
const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)'; // ease-out-expo

let scheduleAbortCtrl = null;
let refreshAbortCtrl = null;
let cancelBound = false;
let pendingCancelForm = null;
let swapping = false;

/* ============================================================
   ОТМЕНА БРОНИ
   ============================================================ */

function getCancelDialog() {
    return document.getElementById('cancel-dialog');
}

function openCancelDialog(form) {
    const dialog = getCancelDialog();
    const row = form.closest('tr');
    const title = row && row.querySelector('[data-booking-title]')
        ? row.querySelector('[data-booking-title]').textContent.trim()
        : '';

    if (!dialog || typeof dialog.showModal !== 'function') {
        if (window.confirm('Отменить бронирование' + (title ? ' «' + title + '»' : '') + '? Действие нельзя отменить.')) {
            submitCancel(form);
        }
        return;
    }

    pendingCancelForm = form;
    const titleNode = document.getElementById('cancel-dialog-booking');
    if (titleNode) titleNode.textContent = title || 'Встреча';
    dialog.returnValue = 'cancel';
    dialog.showModal();
    const confirmBtn = document.getElementById('cancel-dialog-confirm');
    if (confirmBtn) confirmBtn.focus();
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

        if (data.status !== 'success') {
            throw new Error(data.message || 'Не удалось отменить бронь');
        }

        row.classList.remove('is-optimistic-removing');
        row.classList.add('is-removing');

        setTimeout(() => {
            row.remove();
            const tbody = $('#bookings-table-body');
            if (tbody && !tbody.querySelector('tr:not(.empty-row)')) renderEmpty();
        }, prefersReducedMotion() ? 0 : 280);

        showToast(data.message || 'Бронь отменена', 'success');
    } catch (err) {
        row.classList.remove('is-optimistic-removing', 'is-removing');
        btn.disabled = false;
        showToast(err.message || 'Ошибка отмены', 'error');
    }
}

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
        if (!dialog || !dialog.open) return;

        if (e.target.closest('[data-cancel-dialog-close]')) {
            e.preventDefault();
            dialog.close('cancel');
        }
    });

    const dialog = getCancelDialog();
    if (dialog) {
        dialog.addEventListener('click', (e) => {
            if (e.target === dialog) dialog.close('cancel');
        });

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

    const tpl = document.getElementById('empty-schedule-template');
    if (tpl && 'content' in tpl) {
        tbody.replaceChildren(tpl.content.cloneNode(true));
        return;
    }

    tbody.innerHTML =
        '<tr class="empty-row"><td colspan="5">' +
        '<div class="premium-empty-state">' +
        '<div class="premium-empty-icon" aria-hidden="true">' +
        '<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">' +
        '<rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>' +
        '<line x1="16" y1="2" x2="16" y2="6"></line>' +
        '<line x1="8" y1="2" x2="8" y2="6"></line>' +
        '<line x1="3" y1="10" x2="21" y2="10"></line>' +
        '</svg></div>' +
        '<h3>На этот день у вас пока нет броней</h3>' +
        '<p>Самое время запланировать встречу, собрать команду и забронировать переговорную.</p>' +
        '<a href="#booking-form" class="btn">Забронировать</a>' +
        '</div></td></tr>';
}

/* ============================================================
   НАВИГАЦИЯ ПО ДНЯМ
   ============================================================ */

export function bindScheduleNav() {
    if (bindScheduleNav.bound) return;
    bindScheduleNav.bound = true;

    document.addEventListener('click', (e) => {
        const link = e.target.closest('.segmented-nav__btn[data-date], .segmented-nav__action[data-date]');
        if (!link) return;
        if (link.matches('[aria-disabled="true"], .is-disabled')) return;

        const newDate = link.getAttribute('data-date');
        if (!newDate) return;

        e.preventDefault();
        const url = new URL(window.location.href);
        url.searchParams.set('date', newDate);
        loadSchedule(url.toString(), { push: true, date: newDate });
    });
}

/* ============================================================
   ПЛАВНАЯ ЗАМЕНА КОНТЕНТА
   ------------------------------------------------------------
   1. Контейнер фиксируется по высоте старого дня.
   2. Старое содержимое уезжает в абсолютный слой.
   3. Новое кладётся вторым слоем поверх.
   4. Слайд и изменение высоты — ОДНОВРЕМЕННО, одна длительность.
   5. Старый слой удаляется, новый становится обычным контентом.
      Второго innerHTML нет — контент не парсится повторно.
   ============================================================ */

const LAYER = 'position:absolute;top:0;left:0;width:100%;' +
    'pointer-events:none;will-change:transform,opacity;';

function animateSwap(el, html, direction) {
    /* direction: 1 — вперёд (влево), -1 — назад (вправо) */
    if (prefersReducedMotion()) {
        el.innerHTML = html;
        el.removeAttribute('aria-busy');
        el.classList.remove('is-loading');
        if (window.lenis) window.lenis.resize();
        return Promise.resolve();
    }

    const oldHeight = el.offsetHeight;
    const shift = 26; // px, насколько далеко уезжает слой

    el.style.position = 'relative';
    el.style.height = oldHeight + 'px';
    el.style.overflow = 'hidden';
    el.setAttribute('aria-busy', 'true');

    /* Старое содержимое — в слой */
    const oldLayer = document.createElement('div');
    oldLayer.style.cssText = LAYER;
    while (el.firstChild) oldLayer.appendChild(el.firstChild);
    el.appendChild(oldLayer);

    /* Новое содержимое — в слой */
    const newLayer = document.createElement('div');
    newLayer.style.cssText = LAYER + 'opacity:0;';
    newLayer.innerHTML = html;
    el.appendChild(newLayer);

    /* Один замер — дальше только transform и opacity */
    const newHeight = newLayer.offsetHeight;

    const oldOut = oldLayer.animate(
        [
            { transform: 'translate3d(0,0,0)', opacity: 1 },
            { transform: 'translate3d(' + (-shift * direction) + 'px,0,0)', opacity: 0 },
        ],
        { duration: SLIDE_MS, easing: EASE, fill: 'forwards' }
    );

    const newIn = newLayer.animate(
        [
            { transform: 'translate3d(' + (shift * direction) + 'px,0,0)', opacity: 0 },
            { transform: 'translate3d(0,0,0)', opacity: 1 },
        ],
        { duration: SLIDE_MS, easing: EASE, fill: 'forwards' }
    );

    /* Высота — параллельно со слайдом, не после.
       Раньше здесь было 420 + 340 мс подряд, из-за этого «зависало». */
    const grow = el.animate(
        [
            { height: oldHeight + 'px' },
            { height: newHeight + 'px' },
        ],
        { duration: SLIDE_MS, easing: EASE, fill: 'forwards' }
    );

    return newIn.finished.catch(() => {}).then(() => {
        oldOut.cancel();
        newIn.cancel();
        grow.cancel();

        /* Старый слой удаляем, новый становится обычным содержимым.
           Никакого повторного innerHTML — нет перепарсинга и вспышки. */
        if (oldLayer.parentNode === el) el.removeChild(oldLayer);
        newLayer.removeAttribute('style');

        el.style.height = newHeight + 'px';
        el.style.overflow = '';
        el.style.position = '';
        el.removeAttribute('aria-busy');
        el.classList.remove('is-loading');

        /* Высота → auto, затем сообщаем Lenis новую высоту документа.
           Оба действия — в следующем кадре, чтобы не ловить layout дважды. */
        requestAnimationFrame(() => {
            el.style.height = '';
            if (window.lenis) window.lenis.resize();
        });
    });
}

/* ============================================================
   ЗАГРУЗКА
   ============================================================ */

function parseDateParam(url) {
    try {
        return new Date(new URL(url, location.href).searchParams.get('date') || '').getTime() || 0;
    } catch (_) {
        return 0;
    }
}

function currentDateParam() {
    try {
        return new Date(new URL(location.href).searchParams.get('date') || '').getTime() || 0;
    } catch (_) {
        return 0;
    }
}

export async function loadSchedule(url, { push, date } = {}) {
    const current = $('#schedule-content');
    if (!current) return;

    /* Быстрые клики по стрелкам: не наслаиваем слои */
    if (swapping) return;
    swapping = true;

    if (scheduleAbortCtrl) scheduleAbortCtrl.abort();
    const myCtrl = new AbortController();
    scheduleAbortCtrl = myCtrl;

    /* Направление: по дате из ссылки. Если не передали — по URL. */
    const from = currentDateParam();
    const to = date ? new Date(date).getTime() : parseDateParam(url);
    const direction = to && from && to < from ? -1 : 1;

    current.classList.add('is-loading');

    try {
        const html = await fetchText(url, { signal: myCtrl.signal });
        if (myCtrl.signal.aborted) { swapping = false; return; }

        const doc = new DOMParser().parseFromString(html, 'text/html');
        const fresh = doc.getElementById('schedule-content');

        if (!fresh) {
            current.classList.remove('is-loading');
            swapping = false;
            window.location.href = url;
            return;
        }

        await animateSwap(current, fresh.innerHTML, direction);

        bindCancelForms();
        bindScheduleNav();
        if (push) history.pushState({ type: STATE_TYPE, url }, '', url);
    } catch (err) {
        if (err.name !== 'AbortError') {
            current.classList.remove('is-loading');
            window.location.href = url;
        }
    } finally {
        swapping = false;
    }
}

export async function refreshScheduleContent() {
    const current = $('#schedule-content');
    if (!current) return;

    if (refreshAbortCtrl) refreshAbortCtrl.abort();
    const myCtrl = new AbortController();
    refreshAbortCtrl = myCtrl;

    current.classList.add('is-loading');

    try {
        const html = await fetchText(window.location.href, { signal: myCtrl.signal });
        if (myCtrl.signal.aborted) return;

        const doc = new DOMParser().parseFromString(html, 'text/html');
        const fresh = doc.getElementById('schedule-content');

        if (!fresh) {
            current.classList.remove('is-loading');
            return;
        }

        /* После брони день не меняется — просто проявляем */
        await animateSwap(current, fresh.innerHTML, 1);

        bindCancelForms();
        bindScheduleNav();
    } catch (err) {
        if (err.name !== 'AbortError') current.classList.remove('is-loading');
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

    window.addEventListener('popstate', (e) => {
        if (!e.state || e.state.type !== STATE_TYPE) return;
        loadSchedule(window.location.href, { push: false });
    });
}
