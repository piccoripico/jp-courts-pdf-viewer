// Derived from the compiled selection map, not a second handwritten list.
import { writeFileSync } from 'node:fs';
import { fonts } from '../../extension/js/support/support.js';
writeFileSync(new URL('../../extension/font-options.json', import.meta.url), JSON.stringify(fonts, null, 2) + '\n');
