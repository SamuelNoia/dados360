import path from 'node:path';
import { writeTemplateFile } from '../src/excel.js';

const output = path.resolve(process.argv[2] ?? 'templates/modelo-importacao.xlsx');
const bytes = await writeTemplateFile(output);
console.log(`[template] ${output} (${bytes} bytes)`);
