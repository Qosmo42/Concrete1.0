import test from 'node:test';
import assert from 'node:assert/strict';
import { inputField } from '../../resources/js/components/forms.js';

class Element extends EventTarget {
    attributes = {};
    children = [];
    setAttribute(name, value) { this.attributes[name] = String(value); }
    append(...children) { this.children.push(...children); }
    get textContent() { return this.children.map(child => typeof child === 'string' ? child : child.textContent).join(''); }
    set textContent(value) { this.children = [value]; }
    get selectedOptions() { return this.children.filter(child => child.attributes?.selected !== undefined); }
    get value() { return this.selectedOptions[0]?.attributes.value ?? ''; }
    set value(value) {
        for (const option of this.children) {
            delete option.attributes.selected;
            if (option.attributes.value === value) option.setAttribute('selected', '');
        }
    }
}

test('decorated select preserves native selection and change events while synchronizing the visible label', () => {
    const original = globalThis.document;
    globalThis.document = { createElement: () => new Element(), createElementNS: () => new Element() };
    try {
        const options = [['first', 'Program pertama'], ['second', 'Nama program panjang yang tetap tersedia secara lengkap']];
        const field = inputField('program', 'Program', { options, value: 'first', leadingIcon: 'filter' });
        const trigger = field.node.children[1];
        const label = trigger.children[1];
        assert.equal(trigger.children.at(-1), field.input);
        assert.equal(label.textContent, options[0][1]);
        assert.equal(field.input.attributes.name, 'program');
        assert.equal(field.node.children[0].attributes.for, field.input.attributes.id);
        assert.equal(field.input.attributes['aria-describedby'], field.error.attributes.id);
        let changes = 0;
        field.input.addEventListener('change', () => changes++);
        field.input.value = 'second';
        field.input.dispatchEvent(new Event('change'));
        assert.equal(label.textContent, options[1][1]);
        assert.equal(field.input.value, 'second');
        assert.equal(changes, 1);
        const plain = inputField('program', 'Program', { options, value: 'first' });
        assert.equal(plain.node.children[1], plain.input);
    } finally {
        if (original === undefined) delete globalThis.document; else globalThis.document = original;
    }
});
