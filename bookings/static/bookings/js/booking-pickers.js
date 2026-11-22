'use strict';
import { $, fetchJSON } from './utils.js';

let currentBusySlots = [];
let busyAbortCtrl = null;
let selectedDate = new Date();
let selectedStart = null;
let selectedEnd = null;

export function initPickers() {
    const datePicker = $('#date-picker');
    const startPicker = $('#start-picker');
    const endPicker = $('#end-picker');
    const startInput = $('#id_start_time');
    const endInput = $('#id_end_time');
    const roomSelect = $('#id_room');

    if (!datePicker || !startPicker || !endPicker) return;

    startPicker.setAttribute('data-lenis-prevent', 'true');
    endPicker.setAttribute('data-lenis-prevent', 'true');
    datePicker.setAttribute('role', 'group');
    startPicker.setAttribute('role', 'listbox');
    endPicker.setAttribute('role', 'listbox');

    function setRoving(container, activeBtn) {
        container.querySelectorAll('button').forEach(btn => {
            btn.setAttribute('tabindex', btn === activeBtn ? '0' : '-1');
        });
    }

    function moveInGroup(container, dir) {
        const btns = Array.from(container.querySelectorAll('button:not(:disabled)'));
        if (!btns.length) return;
        let idx = btns.indexOf(document.activeElement);
        if (idx === -1) idx = 0;
        let nextIdx = idx + dir;
        if (nextIdx < 0) nextIdx = btns.length - 1;
        if (nextIdx >= btns.length) nextIdx = 0;
        const next = btns[nextIdx];

        if (next) {
            // Фокусируем без скролла
            next.focus({ preventScroll: true });
            setRoving(container, next);

            // Плавный скролл внутри контейнера
            setTimeout(() => {
                const cRect = container.getBoundingClientRect();
                const nRect = next.getBoundingClientRect();
                if (nRect.top < cRect.top || nRect.bottom > cRect.bottom) {
                    container.scrollBy({
                        top: nRect.top - cRect.top - (cRect.height / 2) + (nRect.height / 2),
                        behavior: 'smooth'
                    });
                }
            }, 15); // Микро-задержка для плавности
        }
    }

    datePicker.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowLeft') { e.preventDefault(); moveInGroup(datePicker, -1); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); moveInGroup(datePicker, 1); }
    });

    [startPicker, endPicker].forEach(picker => {
        picker.addEventListener('keydown', (e) => {
            if (e.key === 'ArrowUp') { e.preventDefault(); moveInGroup(picker, -1); }
            else if (e.key === 'ArrowDown') { e.preventDefault(); moveInGroup(picker, 1); }
            else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); document.activeElement?.click(); }
        });
    });

    const parseDate = (s) => { const d = new Date(s); return isNaN(d.getTime()) ? null : d; };
    if (startInput?.value) {
        const p = startInput.value.split('T');
        if (p.length === 2) { const d = parseDate(p[0]); if (d) selectedDate = d; selectedStart = p[1].slice(0, 5); }
    }
    if (endInput?.value) {
        const p = endInput.value.split('T');
        if (p.length === 2) selectedEnd = p[1].slice(0, 5);
    }

    function buildUI() {
        datePicker.innerHTML = '';
        startPicker.innerHTML = '';
        endPicker.innerHTML = '';

        const today = new Date();
        const cur = fmt(selectedDate);

        for (let i = 0; i < 14; i++) {
            const d = new Date(); d.setDate(today.getDate() + i);
            const ds = fmt(d);
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'custom-date-btn' + (ds === cur ? ' active' : '');
            btn.innerHTML = `<small>${i === 0 ? 'СЕГОДНЯ' : days[d.getDay()]}</small><b>${d.getDate()}</b>`;
            btn.onclick = () => {
                selectedDate = d;
                selectedStart = null;
                selectedEnd = null;
                datePicker.querySelectorAll('.custom-date-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                setRoving(datePicker, btn);
                updateTimeSlots();
            };
            datePicker.appendChild(btn);
        }
        setRoving(datePicker, datePicker.querySelector('.active') || datePicker.querySelector('button'));

        for (let h = 8; h <= 22; h++) {
            const ts = String(h).padStart(2, '0') + ':00';
            const bs = document.createElement('button');
            bs.type = 'button';
            bs.className = 'custom-time-btn';
            bs.textContent = ts;
            bs.dataset.hour = h;
            bs.setAttribute('role', 'option');
            bs.onclick = () => {
                if (bs.classList.contains('disabled-slot')) return;
                selectedStart = ts;
                selectedEnd = String(h + 1).padStart(2, '0') + ':00';
                updateUIStates();
                setTimeout(() => {
                    const activeEnd = endPicker.querySelector('.active');
                    if (activeEnd) {
                        const cRect = endPicker.getBoundingClientRect();
                        const aRect = activeEnd.getBoundingClientRect();
                        endPicker.scrollTo({
                            top: endPicker.scrollTop + (aRect.top - cRect.top) - (endPicker.clientHeight / 2) + (activeEnd.clientHeight / 2),
                            behavior: 'smooth'
                        });
                    }
                }, 50);
            };
            startPicker.appendChild(bs);
        }

        for (let h = 9; h <= 23; h++) {
            const ts = String(h).padStart(2, '0') + ':00';
            const be = document.createElement('button');
            be.type = 'button';
            be.className = 'custom-time-btn';
            be.textContent = ts;
            be.dataset.hour = h;
            be.setAttribute('role', 'option');
            be.onclick = () => {
                if (be.classList.contains('disabled-slot')) return;
                selectedEnd = ts;
                updateUIStates();
            };
            endPicker.appendChild(be);
        }

        updateUIStates(true);

        // Выравниваем активный слот по центру в обоих барабанах
        const centerActive = (picker) => {
            const active = picker.querySelector('.active');
            if (!active) return;
            picker.scrollTop = active.offsetTop - (picker.clientHeight - active.offsetHeight) / 2;
        };
        requestAnimationFrame(() => {
            centerActive(startPicker);
            centerActive(endPicker);
        });
    }

    function autoSelectTime() {
        if (selectedStart) return;
        const today = new Date();
        const isToday = selectedDate.toDateString() === today.toDateString();
        const nowHour = today.getHours();
        const minHour = isToday ? Math.max(8, nowHour + 1) : 8;

        for (let h = minHour; h <= 22; h++) {
            if (!isHourBusy(h, 'start')) {
                selectedStart = String(h).padStart(2, '0') + ':00';
                for (let eh = h + 1; eh <= 23 && eh <= h + 4; eh++) {
                    if (!isHourBusy(eh, 'end')) {
                        selectedEnd = String(eh).padStart(2, '0') + ':00';
                        break;
                    }
                }
                return;
            }
        }
    }

    function updateUIStates(scrollToActive = false) {
        const today = new Date();
        const isToday = selectedDate.toDateString() === today.toDateString();
        const nowHour = today.getHours();
        const minHour = isToday ? Math.max(8, nowHour + 1) : 8;
        const sh = selectedStart ? parseInt(selectedStart) : 0;

        startPicker.querySelectorAll('button').forEach(btn => {
            const h = parseInt(btn.dataset.hour);
            const ts = btn.textContent;
            const isActive = ts === selectedStart;
            btn.classList.toggle('active', isActive);
            btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
            const isPast = isToday && h < minHour;
            const isDisabled = isPast || isHourBusy(h, 'start');
            btn.classList.toggle('disabled-slot', isDisabled);
            btn.disabled = isDisabled;
        });

        endPicker.querySelectorAll('button').forEach(btn => {
            const h = parseInt(btn.dataset.hour);
            const ts = btn.textContent;
            const isActive = ts === selectedEnd;
            btn.classList.toggle('active', isActive);
            btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
            const isPast = isToday && h <= nowHour;
            const isBefore = h <= sh;
            const isTooLong = (h - sh) > 4;
            const isBusy = selectedStart ? isHourBusy(h, 'end') : false;
            const isDisabled = isPast || isBefore || isTooLong || isBusy;
            btn.classList.toggle('disabled-slot', isDisabled);
            btn.disabled = isDisabled;
        });

        const activeStart = startPicker.querySelector('.active') || startPicker.querySelector('button:not(:disabled)');
        if (activeStart) setRoving(startPicker, activeStart);
        const activeEnd = endPicker.querySelector('.active') || endPicker.querySelector('button:not(:disabled)');
        if (activeEnd) setRoving(endPicker, activeEnd);

        sync();

        if (scrollToActive) {
            if (activeStart) {
                const cRect = startPicker.getBoundingClientRect();
                const aRect = activeStart.getBoundingClientRect();
                startPicker.scrollTo({ top: startPicker.scrollTop + (aRect.top - cRect.top) - (startPicker.clientHeight / 2) + (activeStart.clientHeight / 2), behavior: 'smooth' });
            }
            if (activeEnd) {
                const cRect = endPicker.getBoundingClientRect();
                const aRect = activeEnd.getBoundingClientRect();
                endPicker.scrollTo({ top: endPicker.scrollTop + (aRect.top - cRect.top) - (endPicker.clientHeight / 2) + (activeEnd.clientHeight / 2), behavior: 'smooth' });
            }
        }
    }

    async function updateTimeSlots() {
        if (!roomSelect || !roomSelect.value) {
            currentBusySlots = [];
            autoSelectTime();
            updateUIStates(true);
            return;
        }
        if (busyAbortCtrl) busyAbortCtrl.abort();
        busyAbortCtrl = new AbortController();

        const ds = fmt(selectedDate);
        const apiUrl = roomSelect.getAttribute('data-url') || '/api/busy-slots/';
        const qs = new URLSearchParams({ room_id: roomSelect.value, date: ds });

        try {
            const data = await fetchJSON(`${apiUrl}?${qs}`, { signal: busyAbortCtrl.signal });
            currentBusySlots = data.busy_slots || [];
            autoSelectTime();
            updateUIStates(true);
        } catch (err) {
            if (err.name === 'AbortError') return;
            currentBusySlots = [];
            autoSelectTime();
            updateUIStates(true);
        }
    }

    if (roomSelect) {
        roomSelect.addEventListener('change', () => {
            selectedStart = null;
            selectedEnd = null;
            updateTimeSlots();
        });
    }

    function isHourBusy(hourInt, mode) {
        return currentBusySlots.some(slot => {
            const [sH, sM] = slot.start.split(':').map(Number);
            const [eH, eM] = slot.end.split(':').map(Number);
            const busyStart = sH + (sM || 0) / 60;
            const busyEnd = eH + (eM || 0) / 60;
            if (mode === 'start') return hourInt < busyEnd && (hourInt + 1) > busyStart;
            const selStart = parseFloat(selectedStart) || 0;
            return selStart < busyEnd && hourInt > busyStart;
        });
    }

    const days = ['ВС', 'ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ'];
    const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;

    function sync() {
        const ds = fmt(selectedDate);
        if (startInput) startInput.value = selectedStart ? `${ds}T${selectedStart}` : '';
        if (endInput) endInput.value = selectedEnd ? `${ds}T${selectedEnd}` : '';
    }

    buildUI();
    updateTimeSlots();
}