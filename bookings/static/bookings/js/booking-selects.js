'use strict';

export function initCustomSelects() {
    document.querySelectorAll('select').forEach(select => {
        if (select.id === 'id_room') return;
        if (select.dataset.skipCustom === '1') return;
        if (select.nextElementSibling?.classList.contains('custom-select-wrapper')) return;

        const wrapper = document.createElement('div');
        wrapper.className = 'custom-select-wrapper';

        const trigger = document.createElement('div');
        trigger.className = 'custom-select-trigger';
        trigger.setAttribute('tabindex', '0');
        trigger.setAttribute('role', 'combobox');
        trigger.setAttribute('aria-haspopup', 'listbox');
        trigger.setAttribute('aria-expanded', 'false');

        const list = document.createElement('div');
        list.className = 'custom-options';
        list.setAttribute('role', 'listbox');

        select.classList.add('visually-hidden');
        select.setAttribute('tabindex', '-1');
        select.setAttribute('aria-hidden', 'true');

        const getLabel = () => {
            const o = select.options[select.selectedIndex];
            return o && o.text ? o.text : 'Выберите';
        };

        trigger.innerHTML = `<span>${getLabel()}</span>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>`;

        Array.from(select.options).forEach((opt, idx) => {
            const el = document.createElement('div');
            el.className = 'custom-option' + (idx === select.selectedIndex ? ' selected' : '');
            el.textContent = opt.text;
            el.setAttribute('tabindex', '-1');
            el.setAttribute('role', 'option');

            el.addEventListener('click', () => {
                select.selectedIndex = idx;
                select.dispatchEvent(new Event('change', { bubbles: true }));
                trigger.querySelector('span').textContent = opt.text;
                list.querySelectorAll('.custom-option').forEach(o => o.classList.remove('selected'));
                el.classList.add('selected');
                wrapper.classList.remove('open');
                trigger.setAttribute('aria-expanded', 'false');
                trigger.focus({ preventScroll: true });
            });
            list.appendChild(el);
        });

        let highlightedIndex = -1;
        function highlight(idx) {
            const opts = Array.from(list.querySelectorAll('.custom-option'));
            opts.forEach((o, i) => o.classList.toggle('is-highlighted', i === idx));
            highlightedIndex = idx;

            if (idx >= 0 && opts[idx]) {
                setTimeout(() => {
                    const cRect = list.getBoundingClientRect();
                    const oRect = opts[idx].getBoundingClientRect();
                    if (oRect.top < cRect.top || oRect.bottom > cRect.bottom) {
                        list.scrollBy({
                            top: oRect.top - cRect.top - (cRect.height / 2) + (oRect.height / 2),
                            behavior: 'smooth'
                        });
                    }
                }, 15);
            }
        }

        trigger.addEventListener('keydown', (e) => {
            const isOpen = wrapper.classList.contains('open');
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                if (isOpen && highlightedIndex >= 0) {
                    const opts = Array.from(list.querySelectorAll('.custom-option'));
                    opts[highlightedIndex].click();
                } else {
                    wrapper.classList.add('open');
                    trigger.setAttribute('aria-expanded', 'true');
                    highlight(select.selectedIndex >= 0 ? select.selectedIndex : 0);
                }
            } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                if (!isOpen) {
                    wrapper.classList.add('open');
                    trigger.setAttribute('aria-expanded', 'true');
                    highlight(0);
                } else {
                    const opts = Array.from(list.querySelectorAll('.custom-option'));
                    highlight(Math.min(opts.length - 1, highlightedIndex + 1));
                }
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                if (!isOpen) {
                    wrapper.classList.add('open');
                    trigger.setAttribute('aria-expanded', 'true');
                    highlight(0);
                } else {
                    highlight(Math.max(0, highlightedIndex - 1));
                }
            } else if (e.key === 'Escape' && isOpen) {
                e.preventDefault();
                wrapper.classList.remove('open');
                trigger.setAttribute('aria-expanded', 'false');
                highlight(-1);
            }
        });

        trigger.addEventListener('click', (e) => {
            e.stopPropagation();
            document.querySelectorAll('.custom-select-wrapper.open').forEach(w => { if (w !== wrapper) w.classList.remove('open'); });
            wrapper.classList.toggle('open');
            trigger.setAttribute('aria-expanded', wrapper.classList.contains('open'));
            if (wrapper.classList.contains('open')) highlight(select.selectedIndex >= 0 ? select.selectedIndex : 0);
        });

        document.addEventListener('click', (e) => {
            if (!wrapper.contains(e.target)) {
                wrapper.classList.remove('open');
                trigger.setAttribute('aria-expanded', 'false');
            }
        });

        select.parentNode.insertBefore(wrapper, select.nextSibling);
        wrapper.appendChild(trigger);
        wrapper.appendChild(list);
    });
}

export function refreshCustomSelect(select) {
    const wrapper = select.nextElementSibling;

    // Защита: если обертка не найдена, просто выходим
    if (!wrapper || !wrapper.classList.contains('custom-select-wrapper')) return;

    const triggerSpan = wrapper.querySelector('.custom-select-trigger span');
    const list = wrapper.querySelector('.custom-options');
    if (!triggerSpan || !list) return;

    const selectedOpt = select.options[select.selectedIndex];
    triggerSpan.textContent = (selectedOpt && selectedOpt.value) ? selectedOpt.text : 'Время';

    list.innerHTML = '';
    Array.from(select.options).forEach((opt, idx) => {
        if (!opt.value) return; // Пропускаем placeholder "Время"

        const el = document.createElement('div');
        el.className = 'custom-option' + (opt.selected ? ' selected' : '');
        el.textContent = opt.text;
        el.setAttribute('tabindex', '-1');
        el.setAttribute('role', 'option');

        if (opt.disabled) {
            el.style.opacity = '0.3';
            el.style.pointerEvents = 'none';
        } else {
            el.addEventListener('click', () => {
                select.selectedIndex = idx;
                select.dispatchEvent(new Event('change', { bubbles: true }));
                triggerSpan.textContent = opt.text;
                list.querySelectorAll('.custom-option').forEach(o => o.classList.remove('selected'));
                el.classList.add('selected');
                wrapper.classList.remove('open');
                wrapper.querySelector('.custom-select-trigger').focus({ preventScroll: true });
            });
        }
        list.appendChild(el);
    });
}