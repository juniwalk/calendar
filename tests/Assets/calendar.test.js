const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const source = fs.readFileSync(path.join(__dirname, '../../assets/calendar.js'), 'utf8');

function createCalendar(options = {}) {
	const dom = new JSDOM('<div id="calendar"><div id="calendar-timeGrid"></div></div>');
	const control = dom.window.document.querySelector('#calendar');
	const requests = [];
	const instances = [];
	const naja = {
		snippetHandler: { addEventListener() {} },
		addEventListener() {},
		makeRequest(...request) {
			requests.push(request);
		},
		uiHandler: { bindUI() {} },
	};

	const context = vm.createContext({
		bootstrap: { Popover: { getOrCreateInstance: () => ({ dispose() {} }) } },
		config: { isLoaded: false },
		Cookies: { remove() {}, set() {} },
		document: dom.window.document,
		Event: dom.window.Event,
		FullCalendar: {
			Calendar: class {
				constructor(element, config) {
					this.element = element;
					this.config = config;
					this.setOptions = {};
					instances.push(this);
				}

				render() {}
				setOption(name, value) { this.setOptions[name] = value; }
				refetchEvents() {}
			},
		},
		location: dom.window.location,
		naja,
		setInterval() {},
		window: dom.window,
	});

	vm.runInContext(`${source}\nglobalThis.CalendarExtension = CalendarExtension;`, context);

	new context.CalendarExtension(control, {}, {
		dateClick: '/click',
		eventDrop: '/drop',
		eventResize: '/resize',
		sources: ['/events'],
		...options,
	}).initialize(naja);

	return { dom, instance: instances[0], requests };
}

test('initializes FullCalendar with prefixed request parameters and event requests', () => {
	const { instance, requests } = createCalendar();

	assert.deepEqual(instance.config.eventSources, ['/events']);
	assert.equal(instance.config.timeZoneParam, 'calendar-timeZone');
	assert.equal(instance.config.startParam, 'calendar-start');
	assert.equal(instance.config.endParam, 'calendar-end');

	instance.config.dateClick({ allDay: true, dateStr: '2026-12-03' });
	instance.config.eventDrop({
		event: {
			extendedProps: { source: 'work' },
			allDay: false,
			startStr: '2026-12-03T09:00:00',
			id: '42',
		},
	});
	instance.config.eventResize({
		event: {
			extendedProps: { source: 'work' },
			allDay: false,
			endStr: '2026-12-03T10:00:00',
			id: '42',
		},
	});

	assert.equal(requests.length, 3);
	assert.equal(requests[0][0], 'GET');
	assert.equal(requests[0][1], '/click');
	assert.deepEqual({ ...requests[0][2] }, {
		'calendar-allDay': 1,
		'calendar-start': '2026-12-03',
	});
	assert.equal(requests[1][1], '/drop');
	assert.deepEqual({ ...requests[1][2] }, {
		'calendar-type': 'work',
		'calendar-allDay': 0,
		'calendar-start': '2026-12-03T09:00:00',
		'calendar-id': '42',
	});
	assert.equal(requests[2][1], '/resize');
	assert.deepEqual({ ...requests[2][2] }, {
		'calendar-type': 'work',
		'calendar-allDay': 0,
		'calendar-end': '2026-12-03T10:00:00',
		'calendar-id': '42',
	});
});

test('does not send date click requests when the capability is denied', () => {
	const { instance, requests } = createCalendar({
		capabilities: { 'calendar.click': false },
	});

	instance.config.dateClick({ allDay: false, dateStr: '2026-12-03' });

	assert.equal(requests.length, 0);
});

test('disables event dragging and resizing when their capabilities are denied', () => {
	const { instance } = createCalendar({
		capabilities: {
			'event.drop': false,
			'event.resize': false,
		},
	});

	assert.equal(instance.setOptions.eventStartEditable, false);
	assert.equal(instance.setOptions.eventDurationEditable, false);
});
