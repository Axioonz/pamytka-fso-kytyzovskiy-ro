/* Проверка справочника без сторонних пакетов.
   Запуск: node tests/legal-reference.test.js
   Ссылки проверяются по сохранённой базе, а не по живому форуму. */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const decode=s=>String(s).replace(/&quot;|&amp;|&#39;|&lt;|&gt;/g,
  x=>({'&quot;':'"','&amp;':'&','&#39;':"'",'&lt;':'<','&gt;':'>'}[x]));

function readDocs(html){
  const m=html.match(/<script\b[^>]*\bid="docsData"[^>]*>([\s\S]*?)<\/script>/i);
  assert(m,'Не найден docsData');
  return JSON.parse(m[1]).map(d=>({...d,text:Array.isArray(d.text)?d.text.join('\n'):String(d.text??'')}));
}
function readApi(html){
  const a=html.indexOf('function cleanLegalDisplayText(');
  const b=html.indexOf('function legalUnits(',a);
  const c=html.indexOf('function normReferences(',b);
  assert(a>=0&&b>a&&c>b,'Не найден код разбора статей');
  return vm.runInNewContext(html.slice(a,b)+'\n'+html.slice(b,c)+
    '\n({cleanLegalDisplayText,cleanRulesDisplayText,legalUnits,legalUnitCandidates})');
}
function compileScripts(html,label){
  let count=0,m;
  const re=/<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  while((m=re.exec(html))){
    if(/application\/json/i.test(m[1])||!m[2].trim())continue;
    assert.doesNotThrow(()=>new vm.Script(m[2]),label+': ошибка JavaScript');
    count++;
  }
  return count;
}
function auditPage(filename){
  const html=read(filename),docs=readDocs(html),api=readApi(html);
  const map=Object.fromEntries(docs.map(d=>[d.id,d]));
  assert.equal(Object.keys(map).length,docs.length,filename+': повторяются документы');
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(ids.length,new Set(ids).size,filename+': повторяются HTML id');
  let units=0;
  for(const d of docs){
    const original=api.legalUnits(d.text);
    const display=d.category==='Правила проекта'?api.cleanRulesDisplayText(d.text):api.cleanLegalDisplayText(d.text);
    const shown=api.legalUnits(display);
    const keys=list=>list.map(x=>x.chapter+'/'+x.num).join('\n');
    assert.equal(keys(original),keys(shown),filename+': нарушена нумерация '+d.id);
    for(const u of original)
      assert(api.legalUnitCandidates(d.text,u.num,u.chapter).length,filename+': не найдена '+u.num);
    units+=original.length;
  }
  return {html,docs,map,api,units,scriptCount:compileScripts(html,filename)};
}
const main=auditPage('index.html');
const preview=auditPage('glass-preview.html');
for(const doc of main.docs){
  const copy=preview.map[doc.id];
  assert(copy,'В предварительном интерфейсе отсутствует документ '+doc.id);
  assert.equal(copy.text,doc.text,'Устаревший текст документа в предварительном интерфейсе: '+doc.id);
  assert.equal(copy.sourceCheckedAt,doc.sourceCheckedAt,
    'Не совпадает дата проверки документа: '+doc.id);
  assert.equal(copy.reviewRequired,doc.reviewRequired,
    'Не совпадает отметка о необходимости сверки: '+doc.id);
}
const overlay=read('js/правовой-справочник.js');
assert.doesNotThrow(()=>new vm.Script(overlay),'Ошибка JavaScript в правовом справочнике');
assert.equal((overlay.match(/Array\.isArray\(d\.text\)/g)||[]).length,2,
  'Оба окна должны читать массивы строк как текст');
assert(overlay.includes('nm-source-tabs'),'Нет переключения между статьями');
assert(read('css/правовой-справочник.css').includes('.nm-source-tabs'),'Нет стилей переключения');

const parser=vm.runInNewContext(overlay.slice(overlay.indexOf('function expandNumbers(input)'),
  overlay.indexOf('function focusReference(x)'))+'\n({referencesFor})');
const cards=[...main.html.matchAll(/<button\b[^>]*\bdata-norm="([^"]*)"[^>]*>/g)]
  .map(m=>JSON.parse(decode(m[1])));
const previewCards=[...preview.html.matchAll(/<button\\b[^>]*\\bdata-norm="([^"]*)"[^>]*>/g)]
  .map(m=>JSON.parse(decode(m[1])));
assert.deepEqual(previewCards,cards,'Карточки правового справочника в предпросмотре и основной версии расходятся');
const sourceRegistry=JSON.parse(read('source-register.json'));
assert.equal(sourceRegistry.length,main.docs.length,'Реестр источников охватывает не все документы');
assert.deepEqual(sourceRegistry.map(d=>d.id).sort(),main.docs.map(d=>d.id).sort(),
  'Идентификаторы реестра источников и нормативной базы различаются');
let checked=0;
function check(ref,context){
  const doc=main.map[ref.doc];
  assert(doc,context+': неизвестный документ '+ref.doc);
  const num=String(ref.article||ref.a||'');
  if(!num)return;
  const found=main.api.legalUnitCandidates(doc.text,num,ref.chapter||'');
  assert.equal(found.length,1,context+': не найдена однозначно '+ref.doc+' '+num+' гл.'+(ref.chapter||''));
  checked++;
}
for(const card of cards){
  check({doc:card.doc,a:card.a,chapter:card.chapter||''},card.t);
  for(const ref of parser.referencesFor(card))check(ref,card.t);
  for(const ref of card.refs||[])check(ref,card.t);
}
const start=main.html.indexOf('const RELATED_NORMS =');
const end=main.html.indexOf('\n      };',start);
assert(start>=0&&end>start,'Нет таблицы связанных норм');
const related=vm.runInNewContext(main.html.slice(start,end+'\n      };'.length)+'\nRELATED_NORMS');
for(const [key,links] of Object.entries(related))
  for(const r of links)check(r,'Связанные нормы '+key);
let staticLinks=0;
for(const m of main.html.matchAll(/<(?:button|a|div|span)\b([^>]*\b(?:data-doc|data-cdoc|data-territory-article)="[^"]*"[^>]*)>/gi)){
  const a=m[1],get=k=>a.match(new RegExp('\\b'+k+'="([^"]*)"'))?.[1]||'';
  const ref={doc:get('data-doc')||get('data-cdoc')||(get('data-territory-article')?'territory':''),
    article:get('data-article')||get('data-cart')||get('data-territory-article'),
    chapter:get('data-chapter')||get('data-cchap')};
  if(!ref.doc||!ref.article||ref.doc.includes('$'+'{')||ref.article.includes('$'+'{'))continue;
  check(ref,'HTML-ссылка');
  staticLinks++;
}
// Цитаты в сохранённой HTML-выгрузке ситуаций должны совпадать с текстами
// действующей локальной базы, включая номера и главы. Живой форум здесь не проверяется.
const situationsHtml=read('situations.updated.html');
const citationPattern=/<details class="scenario-article"><summary>([\s\S]*?)<\/summary><div class="scenario-article-body"><pre>([\s\S]*?)<\/pre>/g;
const scenarioCitations=[...situationsHtml.matchAll(citationPattern)];
assert(scenarioCitations.length>0,'Выгрузка ситуаций не содержит цитат');
const normalized=s=>String(s).replace(/[\s\u00a0]+/g,' ').trim();
for(const [index,entry] of scenarioCitations.entries()){
  const title=decode(entry[1]),saved=decode(entry[2]);
  const docId=title.includes('территориях')?'territory':
    title.includes('ФСО РО')?'fso':
    title.includes('КоАП')?'koap':
    title.includes('УК РО')?'uk':
    title.includes('Процессуальный')?'pk':null;
  assert(docId,'Неизвестный источник цитаты '+(index+1)+': '+title);
  const number=title.match(/ст\.\s*(\d+(?:\.\d+)*)/i)?.[1];
  const chapter=title.match(/гл\.\s*([IVXLCDM]+)/i)?.[1]||'';
  assert(number,'В цитате нет номера статьи: '+title);
  const found=main.api.legalUnitCandidates(main.map[docId].text,number,chapter);
  assert.equal(found.length,1,'Неоднозначная ссылка в ситуации: '+title);
  assert.equal(normalized(saved),normalized(found[0].text),'Устаревший текст в ситуации: '+title);
}
const scenarioNavigation=read('js/административные-ситуации.js');
const jumpHandler=scenarioNavigation.slice(scenarioNavigation.lastIndexOf('document.addEventListener("click", event =>'));
assert(jumpHandler.includes('if (!card) return;') && jumpHandler.includes('window.showPage("situations")'),
  'Переход из справочника к ситуации должен открывать закрытый раздел после проверки доступа');
console.log('В выгрузке ситуаций сверено '+scenarioCitations.length+' дословных выдержек.');

console.log('Основной раздел: '+main.docs.length+' документов, '+main.units+' норм, '+
  cards.length+' карточек, '+checked+' проверенных ссылок, из них '+staticLinks+' из HTML.');
console.log('Предварительный раздел: '+preview.docs.length+' документов, '+preview.units+' норм.');
console.log('Проверено '+(main.scriptCount+preview.scriptCount+1)+' скриптов, HTML id не повторяются.');
