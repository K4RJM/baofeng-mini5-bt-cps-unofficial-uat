import {mkdir,copyFile,readFile,writeFile} from 'node:fs/promises';
const files=['Ham-Rx_Classic_1.1.32_UAT.bin','Ham-Rx_Classic_1.1.31_UAT.bin','Ham-Rx_Classic_1.1.30_UAT.bin','Ham-Rx_Classic_1.1.29_UAT.bin','Ham-Rx_Classic_1.1.28_UAT.bin','Ham-Rx_Classic_1.1.27_UAT.bin','Ham-Rx_Classic_1.1.26_UAT.bin','Ham-Rx_Classic_1.1.25_UAT.bin','Ham-Rx_Classic_1.1.24_UAT.bin','Ham-Rx_Classic_1.1.23_UAT.bin','Ham-Rx_Classic_1.1.22_UAT.bin','Ham-Rx_Classic_1.1.21_UAT.bin','Ham-Rx_Classic_1.1.20_UAT.bin','Ham-Rx_Classic_1.1.19_UAT.bin','Ham-Rx_Classic_1.1.18_UAT.bin','Ham-Rx_Classic_1.1.17_UAT.bin','Ham-Rx_Classic_1.1.16_UAT.bin','Ham-Rx_Classic_1.1.15_UAT.bin','Ham-Rx_Classic_1.1.14_UAT.bin','Ham-Rx_Classic_1.1.13_UAT.bin','Ham-Rx_Classic_1.1.12_UAT.bin','Ham-Rx_Classic_1.1.11_UAT.bin','Ham-Rx_Classic_1.1.10_UAT.bin','Ham-Rx_Classic_1.1.9_UAT.bin','Ham-Rx_Classic_1.1.8_UAT.bin','Ham-Rx_Classic_1.1.7_UAT.bin','rdt-import.mjs','docs/RDT-IMPORT.md','csv-import.mjs','docs/CSV-IMPORT.md','image-files.mjs','docs/IMG-COMPATIBILITY.md','index.html','style.css','radio.svg','app.mjs','scripts/mini5-serial.mjs','connection-recovery.mjs','radio-help.mjs','channel-import.mjs','channel-import-ui.mjs','fields.mjs','channels.mjs','dat.mjs','validation.mjs','writer.mjs','radio-encoder.mjs','radio-decoder.mjs','schemas.json','function-options.json','editor-options.json','name-charset.json','defaults.json','read-test/reader.mjs','read-test/memory.mjs','LICENSE','docs/SAFETY.md','docs/KNOWN-LIMITATIONS.md'];
files.push('channel-workspace.mjs','channel-inline-ui.mjs','assets/mini5-blue.png','assets/uv32-blue.jpg','assets/uv32-front.webp','assets/uv32-hamrx.svg','assets/uv32-classic-screen.png','assets/uv32-stock-screen.svg','assets/rt950pro-controls.jpg','assets/bj9000.jpg','assets/favicon.svg');await mkdir('dist/assets',{recursive:true});
await mkdir('dist/scripts',{recursive:true});await mkdir('dist/read-test',{recursive:true});await mkdir('dist/docs',{recursive:true});
files.push('help-layout.css','help-manuals.mjs','docs/document.css');
await mkdir('dist/docs/manuals',{recursive:true});files.push('docs/manuals/ham-rx-cps-user-guide-v20.27.pdf');
await mkdir('dist/vendor/pdfjs',{recursive:true});files.push('docs/manuals/viewer.html','docs/manuals/viewer.css','docs/manuals/viewer.mjs','vendor/pdfjs/pdf.min.mjs','vendor/pdfjs/pdf.worker.min.mjs','vendor/pdfjs/LICENSE','vendor/pdfjs/README.md');
// Only include reader-facing guides. Keep link text when a target is outside this site.
for(const file of files){
 if(file.startsWith('docs/')&&file.endsWith('.md')){
  const guide=await readFile(file,'utf8');
  await writeFile('dist/'+file,guide.replace(/\[([^\]\n]+)\]\(([^)\n]+)\)/g,(link,label,target)=>
   /^(?:https?:|mailto:|#)/i.test(target)||files.includes('docs/'+target.split('#')[0])?link:label));
 }else await copyFile(file,'dist/'+file);
}
await writeFile('dist/.nojekyll','');console.log('GitHub Pages artifact prepared: dist/ ('+files.length+' files)');
