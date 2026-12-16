'use strict';

/* ================================================================
   booking-selects.js — кастомные селекты (ARIA Combobox)
   ----------------------------------------------------------------
   ВЛАДЕЛЕЦ: .custom-select-wrapper в форме поиска.
   Поле комнаты (id_room) пропускается: там карточки .room-pick.

   ЧТО ИСПРАВЛЕНО:
   • Один рендер списка (render) для сборки и обновления. Раньше
     refreshCustomSelect выбрасывал placeholder, индексы съезжали
     на единицу, и Enter выбирал соседний час.
   • Выбор по индексу с проверкой границ и disabled — и мышью,
     и клавиатурой одинаково.
   • Прокрутка внутри списка (scrollTop), а не scrollIntoView:
     страница больше не прыгает при открытии селекта у нижнего края.
   • Делегирование на список: два обработчика на виджет вместо
     двух на каждый пункт.
   ================================================================ */

let uid = 0;
const registry = new Map();

let docClickBound = false;

function bindDocClick() {
    if (docClickBound) return;
    docClickBound = true;

    document.addEventListener('click', (e) => {
        document.querySelectorAll('.custom-select-wrapper.open').forEach((w) => {
            if (w.contains(e.target)) return;
            w.classList.remove('open');
            const trigger = w.querySelector('.custom-select-trigger');
            if (trigger) trigger.setAttribute('aria-expanded', 'false');
        });
    });
}

function ensureId(el, prefix) {
    if (!el.id) el.id = prefix + '-' + (++uid);
    return el.id;
}

function labelFor(select, wrapper) {
    const group = wrapper.closest('.form-group');
    const label = group ? group.querySelector('label') : null;

    if (label && label.textContent.trim()) {
        return { attr: 'aria-labelledby', value: ensureId(label, 'cs-label') };
    }
    if (select.name) {
        return { attr: 'aria-label', value: select.name.replace(/_/g, ' ') };
    }
    return null;
}

function buildSelect(select) {
    const parent = select.parentNode;
    if (!parent) return null;

    const existing = parent.querySelector('.custom-select-wrapper[data-for="' + select.id + '"]');

    if (existing) {
        /* Уже собран — переиспользуем, а не строим второй рядом */
        const cached = registry.get(select.id);
        if (cached) return cached;

        const wrapper = existing;
        const trigger = wrapper.querySelector('.custom-select-trigger');
        const list = wrapper.querySelector('.custom-options');
        if (trigger && list) {
            const api = { wrapper, trigger, list };
            registry.set(select.id, api);
            return api;
        }
        existing.remove();
    }

    select.id = select.id || 'cs-native-' + (++uid);

    const wrapper = document.createElement('div');
    wrapper.className = 'custom-select-wrapper';
    wrapper.dataset.for = select.id;

    const trigger = document.createElement('div');
    trigger.className = 'custom-select-trigger';
    trigger.setAttribute('tabindex', '0');
    trigger.setAttribute('role', 'combobox');
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');

    const list = document.createElement('div');
    list.className = 'custom-options';
    list.setAttribute('role', 'listbox');
    list.id = ensureId(list, 'cs-list');

    trigger.setAttribute('aria-controls', list.id);

    const named = labelFor(select, wrapper);
    if (named) trigger.setAttribute(named.attr, named.value);

    trigger.innerHTML =
        '<span class="custom-select-value"></span>' +
        '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
        'stroke-width="2" aria-hidden="true" focusable="false">' +
        '<polyline points="6 9 12 15 18 9"></polyline></svg>';

    const valueEl = trigger.querySelector('.custom-select-value');

    let highlighted = -1;

    function placeholderText() {
        const first = select.options[0];
        if (first && !first.value) return first.text || 'Выберите';
        return 'Выберите';
    }

    function readLabel() {
        const opt = select.options[select.selectedIndex];
        return opt && opt.value ? opt.text : placeholderText();
    }

    function paintValue() {
        if (valueEl) valueEl.textContent = readLabel();
    }

    /* ---------- ЕДИНЫЙ РЕНДЕР ----------
       Индекс элемента в списке === индекс в select.options.
       Placeholder не выбрасывается, поэтому соответствие
       никогда не съезжает. */
    function render() {
        list.innerHTML = '';

        Array.from(select.options).forEach((opt, idx) => {
            const el = document.createElement('div');
            el.className = 'custom-option';
            el.id = list.id + '-opt-' + idx;
            el.dataset.index = String(idx);
            el.textContent = opt.text;
            el.setAttribute('role', 'option');
            el.setAttribute('aria-selected', idx === select.selectedIndex ? 'true' : 'false');
            if (idx === select.selectedIndex) el.classList.add('selected');

            if (opt.disabled) {
                el.setAttribute('aria-disabled', 'true');
                el.classList.add('is-disabled');
            }

            list.appendChild(el);
        });

        highlighted = -1;
        paintValue();
    }

    function optionEls() {
        return Array.from(list.querySelectorAll('.custom-option'));
    }

    function highlight(idx) {
        const els = optionEls();
        if (!els.length) return;

        highlighted = Math.max(0, Math.min(els.length - 1, idx));

        els.forEach((el, i) => {
            const on = i === highlighted;
            el.classList.toggle('is-highlighted', on);
            if (on) trigger.setAttribute('aria-activedescendant', el.id);
        });

        /* Прокрутка ТОЛЬКО внутри списка — страница не двигается */
        const active = els[highlighted];
        if (!active) return;

        const listTop = list.scrollTop;
        const listBottom = listTop + list.clientHeight;
        const itemTop = active.offsetTop;
        const itemBottom = itemTop + active.offsetHeight;

        if (itemTop < listTop) list.scrollTop = itemTop;
        else if (itemBottom > listBottom) list.scrollTop = itemBottom - list.clientHeight;
    }

    function open() {
        if (select.disabled) return;
        wrapper.classList.add('open');
        trigger.setAttribute('aria-expanded', 'true');
        highlight(select.selectedIndex >= 0 ? select.selectedIndex : 0);
    }

    function close(focusTrigger) {
        wrapper.classList.remove('open');
        trigger.setAttribute('aria-expanded', 'false');
        trigger.removeAttribute('aria-activedescendant');
        optionEls().forEach((el) => el.classList.remove('is-highlighted'));
        highlighted = -1;
        if (focusTrigger) trigger.focus({ preventScroll: true });
    }

    function choose(idx) {
        const opt = select.options[idx];
        if (!opt || opt.disabled) return;

        select.selectedIndex = idx;
        select.dispatchEvent(new Event('change', { bubbles: true }));
        paintValue();

        optionEls().forEach((el, i) => {
            const on = i === idx;
            el.classList.toggle('selected', on);
            el.setAttribute('aria-selected', on ? 'true' : 'false');
        });

        close(true);
    }

    /* ---------- Делегирование на список ---------- */
    list.addEventListener('click', (e) => {
        const el = e.target.closest('.custom-option');
        if (!el) return;
        choose(Number(el.dataset.index));
    });

    list.addEventListener('mousemove', (e) => {
        if (!wrapper.classList.contains('open')) return;
        const el = e.target.closest('.custom-option');
        if (!el) return;
        highlight(Number(el.dataset.index));
    });

    trigger.addEventListener('click', (e) => {
        e.stopPropagation();

        document.querySelectorAll('.custom-select-wrapper.open').forEach((w) => {
            if (w === wrapper) return;
            w.classList.remove('open');
            const t = w.querySelector('.custom-select-trigger');
            if (t) t.setAttribute('aria-expanded', 'false');
        });

        if (wrapper.classList.contains('open')) close(false);
        else open();
    });

    trigger.addEventListener('keydown', (e) => {
        const isOpen = wrapper.classList.contains('open');

        switch (e.key) {
            case 'Enter':
            case ' ':
                e.preventDefault();
                if (isOpen) choose(highlighted);
                else open();
                break;

            case 'ArrowDown':
                e.preventDefault();
                if (!isOpen) open();
                else highlight(highlighted + 1);
                break;

            case 'ArrowUp':
                e.preventDefault();
                if (!isOpen) open();
                else highlight(highlighted - 1);
                break;

            case 'Home':
                if (!isOpen) return;
                e.preventDefault();
                highlight(0);
                break;

            case 'End':
                if (!isOpen) return;
                e.preventDefault();
                highlight(optionEls().length - 1);
                break;

            case 'Escape':
                if (!isOpen) return;
                e.preventDefault();
                close(true);
                break;

            case 'Tab':
                if (isOpen) close(false);
                break;

            default:
                break;
        }
    });

    /* Нативный select остаётся значением формы, но вне tab-порядка */
    select.classList.add('visually-hidden');
    select.setAttribute('tabindex', '-1');

    parent.insertBefore(wrapper, select.nextSibling);
    wrapper.appendChild(trigger);
    wrapper.appendChild(list);

    select.setAttribute('aria-hidden', 'true');

    render();

    const api = { wrapper, trigger, list, render };
    registry.set(select.id, api);
    return api;
}

export function initCustomSelects() {
    bindDocClick();

    document.querySelectorAll('select').forEach((select) => {
        if (select.id === 'id_room') return;          /* свой виджет в разметке */
        if (select.dataset.skipCustom === '1') return;
        if (select.dataset.customReady === '1') return;

        select.id = select.id || 'cs-native-' + (++uid);

        const api = buildSelect(select);
        if (api) select.dataset.customReady = '1';
    });
}

export function refreshCustomSelect(select) {
    if (!select) return;

    let api = registry.get(select.id);

    if (!api) {
        const wrapper = select.parentNode
            ? select.parentNode.querySelector('.custom-select-wrapper[data-for="' + select.id + '"]')
            : null;

        if (!wrapper) return;

        api = {
            wrapper,
            trigger: wrapper.querySelector('.custom-select-trigger'),
            list: wrapper.querySelector('.custom-options'),
        };
        registry.set(select.id, api);
    }

    if (!api.trigger || !api.list) return;

    api.wrapper.classList.remove('open');
    api.trigger.setAttribute('aria-expanded', 'false');
    api.trigger.removeAttribute('aria-activedescendant');

    if (typeof api.render === 'function') {
        api.render();
        return;
    }

    /* Ветка для wrapper, собранного старой версией */
    const valueEl = api.trigger.querySelector('.custom-select-value');
    const selected = select.options[select.selectedIndex];
    if (valueEl) valueEl.textContent = selected && selected.value ? selected.text : 'Время';
}
