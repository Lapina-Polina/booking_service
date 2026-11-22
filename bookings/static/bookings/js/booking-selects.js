'use strict';

/*
 * Кастомные селекты (ARIA Combobox pattern).
 *
 * Что изменено по сравнению с прошлой версией:
 *  1. Полная ARIA-разметка: combobox связан с listbox через aria-controls,
 *     активный пункт объявляется через aria-activedescendant,
 *     у пунктов есть id, role="option" и aria-selected.
 *  2. У триггера появилось доступное имя (aria-labelledby от <label>
 *     или aria-label от name селекта).
 *  3. Один общий обработчик click на document вместо одного на каждый селект.
 *  4. Tab закрывает список (раньше не закрывал).
 *  5. Home / End в списке.
 *  6. Нативный <select> остаётся в DOM источником значения; aria-hidden
 *     ставится только после успешной сборки кастомного виджета.
 *  7. refreshCustomSelect находит обёртку через реестр, а не nextElementSibling.
 */

let uid = 0;
const registry = new Map(); // id селекта -> { wrapper, trigger, list }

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
    if (!el.id) el.id = `${prefix}-${++uid}`;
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

/**
 * Собирает кастомный селект вокруг уже существующего <select>.
 * Возвращает объект { wrapper, trigger, list } или null.
 */
function buildSelect(select) {
    const existing = select.parentNode && select.parentNode.querySelector(
        `.custom-select-wrapper[data-for="${select.id}"]`
    );
    if (existing) return registry.get(select.id) || null;

    select.id = select.id || `cs-native-${++uid}`;

    const wrapper = document.createElement('div');
    wrapper.className = 'custom-select-wrapper';
    wrapper.dataset.for = select.id;

    const trigger = document.createElement('div');
    trigger.className = 'custom-select-trigger';
    trigger.setAttribute('tabindex', '0');
    trigger.setAttribute('role', 'combobox');
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-controls', '');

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

    const readLabel = () => {
        const opt = select.options[select.selectedIndex];
        return opt && opt.text ? opt.text : 'Выберите';
    };
    valueEl.textContent = readLabel();

    let highlighted = -1;

    function options() {
        return Array.from(list.querySelectorAll('.custom-option'));
    }

    function paintSelection() {
        options().forEach((el, i) => {
            const isSel = i === select.selectedIndex;
            el.classList.toggle('selected', isSel);
            el.setAttribute('aria-selected', isSel ? 'true' : 'false');
        });
    }

    function highlight(idx) {
        const opts = options();
        if (!opts.length) return;
        highlighted = Math.max(0, Math.min(opts.length - 1, idx));

        opts.forEach((el, i) => {
            const on = i === highlighted;
            el.classList.toggle('is-highlighted', on);
            if (on) trigger.setAttribute('aria-activedescendant', el.id);
        });

        const el = opts[highlighted];
        if (!el) return;
        const cRect = list.getBoundingClientRect();
        const oRect = el.getBoundingClientRect();
        if (oRect.top < cRect.top || oRect.bottom > cRect.bottom) {
            el.scrollIntoView({ block: 'nearest' });
        }
    }

    function open() {
        wrapper.classList.add('open');
        trigger.setAttribute('aria-expanded', 'true');
        highlight(select.selectedIndex >= 0 ? select.selectedIndex : 0);
    }

    function close(focusTrigger) {
        wrapper.classList.remove('open');
        trigger.setAttribute('aria-expanded', 'false');
        trigger.removeAttribute('aria-activedescendant');
        options().forEach((el) => el.classList.remove('is-highlighted'));
        highlighted = -1;
        if (focusTrigger) trigger.focus({ preventScroll: true });
    }

    function choose(idx) {
        if (idx < 0) return;
        select.selectedIndex = idx;
        select.dispatchEvent(new Event('change', { bubbles: true }));
        valueEl.textContent = readLabel();
        paintSelection();
        close(true);
    }

    Array.from(select.options).forEach((opt, idx) => {
        const el = document.createElement('div');
        el.className = 'custom-option';
        el.id = `${list.id}-opt-${idx}`;
        el.textContent = opt.text;
        el.setAttribute('role', 'option');
        el.setAttribute('aria-selected', idx === select.selectedIndex ? 'true' : 'false');
        if (idx === select.selectedIndex) el.classList.add('selected');

        if (opt.disabled) {
            el.setAttribute('aria-disabled', 'true');
        } else {
            el.addEventListener('click', () => choose(idx));
            el.addEventListener('mousemove', () => {
                if (wrapper.classList.contains('open')) highlight(idx);
            });
        }

        list.appendChild(el);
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
                highlight(options().length - 1);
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

    // Нативный select остаётся значением формы, но убирается из tab-порядка.
    select.classList.add('visually-hidden');
    select.setAttribute('tabindex', '-1');

    select.parentNode.insertBefore(wrapper, select.nextSibling);
    wrapper.appendChild(trigger);
    wrapper.appendChild(list);

    // Скрываем нативный select от скринридера только теперь, когда
    // кастомный виджет полностью собран и размечен.
    select.setAttribute('aria-hidden', 'true');

    const api = { wrapper, trigger, list };
    registry.set(select.id, api);
    return api;
}

export function initCustomSelects() {
    bindDocClick();

    document.querySelectorAll('select').forEach((select) => {
        if (select.id === 'id_room') return;                 // свой виджет в разметке
        if (select.dataset.skipCustom === '1') return;
        if (select.dataset.customReady === '1') return;       // идемпотентность

        select.id = select.id || `cs-native-${++uid}`;
        if (select.dataset.customReady === '1') return;

        const api = buildSelect(select);
        if (api) select.dataset.customReady = '1';
    });
}

export function refreshCustomSelect(select) {
    if (!select) return;

    let api = registry.get(select.id);

    if (!api) {
        // Резервный поиск по data-атрибуту (например, если обёртка переехала в DOM)
        const wrapper = select.parentNode
            ? select.parentNode.querySelector(`.custom-select-wrapper[data-for="${select.id}"]`)
            : null;
        if (!wrapper) return;
        api = { wrapper, trigger: wrapper.querySelector('.custom-select-trigger'), list: wrapper.querySelector('.custom-options') };
        registry.set(select.id, api);
    }

    const { wrapper, trigger, list } = api;
    if (!trigger || !list) return;

    const valueEl = trigger.querySelector('.custom-select-value');
    const selected = select.options[select.selectedIndex];
    if (valueEl) {
        valueEl.textContent = selected && selected.value ? selected.text : 'Время';
    }

    trigger.setAttribute('aria-expanded', 'false');
    trigger.removeAttribute('aria-activedescendant');
    wrapper.classList.remove('open');

    list.innerHTML = '';

    Array.from(select.options).forEach((opt, idx) => {
        if (!opt.value) return; // пропускаем placeholder

        const el = document.createElement('div');
        el.className = 'custom-option' + (opt.selected ? ' selected' : '');
        el.id = `${list.id}-opt-${idx}`;
        el.textContent = opt.text;
        el.setAttribute('role', 'option');
        el.setAttribute('aria-selected', opt.selected ? 'true' : 'false');

        if (opt.disabled) {
            el.setAttribute('aria-disabled', 'true');
        } else {
            el.addEventListener('click', () => {
                select.selectedIndex = idx;
                select.dispatchEvent(new Event('change', { bubbles: true }));
                if (valueEl) valueEl.textContent = opt.text;
                list.querySelectorAll('.custom-option').forEach((o) => {
                    o.classList.remove('selected');
                    o.setAttribute('aria-selected', 'false');
                });
                el.classList.add('selected');
                el.setAttribute('aria-selected', 'true');
                wrapper.classList.remove('open');
                trigger.setAttribute('aria-expanded', 'false');
                trigger.focus({ preventScroll: true });
            });
        }

        list.appendChild(el);
    });
}
