/* Правовой справочник: навигация по статьям, частям и пунктам.
   Используются только реальные тексты из docsData и связи из RELATED_NORMS. */
(function () {
  "use strict";
  const modal=document.getElementById("normModal");
  const cards=[...document.querySelectorAll("#page-basis .basis-card[data-norm]")];
  const article=document.getElementById("modalArticle");
  const related=document.getElementById("modalRelated");
  if(!modal||!cards.length||!article||!related||typeof findLegalUnit!=="function") return;

  const docList=JSON.parse(document.getElementById("docsData").textContent);
  const documents=Object.fromEntries(docList.map(d=>[d.id,{...d,text:Array.isArray(d.text)?d.text.join("\n"):String(d.text??"")}]));
  const html=s=>String(s??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
  let activeCard=null,activeNorm=null,sourceItems=[],currentSource=null,activeLineData=[];

  /* Переносим существующие элементы, не удаляя кнопки закрытия и шпаргалки. */
  const card=modal.querySelector(".modal-card");
  const summary=document.getElementById("modalShort");
  const form=document.getElementById("modalFormula");
  const full=document.getElementById("modalOpenDoc");
  const grid=document.createElement("div");
  grid.className="nm-grid";
  const nav=document.createElement("aside");
  nav.className="nm-nav";
  nav.setAttribute("aria-label","Навигация по статьям и пунктам");
  const navArticles=document.createElement("div");
  navArticles.className="nm-nav-articles";
  const navParts=document.createElement("div");
  navParts.className="nm-nav-parts";
  nav.append(navArticles,navParts);
  const content=document.createElement("section");
  content.className="nm-content";
  const sourceHeader=document.createElement("div");
  sourceHeader.className="nm-article-heading";
  const sourceKicker=document.createElement("div");
  sourceKicker.className="nm-article-kicker";
  const sourceTitle=document.createElement("b");
  sourceHeader.append(sourceKicker,sourceTitle);
  const sourceTabs=document.createElement("div");
  sourceTabs.className="nm-source-tabs";
  sourceTabs.setAttribute("aria-label","Нормы, указанные в основании");
  content.append(sourceHeader,sourceTabs,article);
  grid.append(content);
  form.after(grid);
  const relatedWrap=document.createElement("section");
  relatedWrap.className="nm-related-wrap";
  related.parentNode.insertBefore(relatedWrap,related);
  relatedWrap.appendChild(related);
  grid.after(relatedWrap);
  modal.setAttribute("role","dialog");
  modal.setAttribute("aria-modal","true");
  modal.setAttribute("aria-labelledby","modalTitle");

  function expandNumbers(input) {
    const list=[];
    const re=/(\d+(?:\.\d+)*)(?:\s*[–−-]\s*(\d+(?:\.\d+)*))?/g;
    let m;
    while((m=re.exec(String(input||"")))!==null){
      const first=m[1],last=m[2];
      if(!last){list.push(first);continue;}
      const a=first.split("."), b=last.split(".");
      if(a.length!==b.length || a.slice(0,-1).join(".")!==b.slice(0,-1).join(".")){
        list.push(first,last);continue;
      }
      const n=Number(a[a.length-1]),z=Number(b[b.length-1]);
      if(z<n || z-n>20){list.push(first,last);continue;}
      const prefix=a.slice(0,-1);
      for(let i=n;i<=z;i++)list.push([...prefix,i].join("."));
    }
    return [...new Set(list)];
  }
  function referencesFor(x) {
    const label=String(x.r||"");
    const marker=/(?:^|\s)(?:ст\.|п\.)\s*/i.exec(label);
    const candidates=marker?expandNumbers(label.slice(marker.index+marker[0].length).split(/\s+(?:ч\.|п\.)/i)[0]):[];
    const numbers=[...new Set([String(x.a||""),...candidates].filter(Boolean))];
    return numbers.slice(0,22).map(num=>({doc:x.doc,article:num,chapter:x.chapter||"",label:"ст. "+num}));
  }
  function focusReference(x) {
    const str=String(x.r||"");
    const parts=[],points=[];
    for(const m of str.matchAll(/ч\.\s*(\d+(?:\.\d+)?(?:\s*[–−-]\s*\d+(?:\.\d+)?)?)/gi))parts.push(...expandNumbers(m[1]));
    for(const m of str.matchAll(/п\.\s*(\d+(?:\.\d+)?(?:\s*[–−-]\s*\d+(?:\.\d+)?)?)/gi)){
      /* "ПДД п. 4.1" и "ПГО п. 1.20" являются самостоятельными пунктами документа. */
      if(/^(?:ПДД|ПГО)(?=\s|[.,:]|$)/i.test(str))continue;
      points.push(...expandNumbers(m[1]));
    }
    return {parts:new Set(parts),points:new Set(points)};
  }
  function key(item){return [item.doc,item.chapter||"",item.article||""].join(":");}
  function label(item){
    const d=documents[item.doc];
    if(!item.article)return d?.title||item.doc;
    return (d?.category==="Правила проекта"||item.doc==="pdd"?"п. ":"ст. ")+item.article+(item.chapter?" · гл. "+item.chapter:"");
  }
  function makeArticleList(){
    navArticles.innerHTML='<div class="nm-nav-list">'+
      sourceItems.map(item=>'<button type="button" data-nm-source="'+html(key(item))+'" class="'+(currentSource&&key(currentSource)===key(item)?"active":"")+'" aria-pressed="'+(currentSource&&key(currentSource)===key(item))+'">'+html(label(item))+'<small>'+html(documents[item.doc]?.title||item.doc)+'</small></button>').join("")+'</div>';
  }
  function paintSourceTabs(){
    sourceTabs.replaceChildren();
    sourceTabs.hidden=sourceItems.length<2;
    if(sourceTabs.hidden)return;
    for(const item of sourceItems){
      const button=document.createElement("button");
      button.type="button";
      button.className="nm-source-tab"+(currentSource&&key(item)===key(currentSource)?" active":"");
      button.setAttribute("aria-pressed",String(Boolean(currentSource&&key(item)===key(currentSource))));
      button.textContent=label(item);
      button.title=documents[item.doc]?.title||item.doc;
      button.dataset.nmSource=key(item);
      sourceTabs.appendChild(button);
    }
  }
  sourceTabs.addEventListener("click",event=>{
    const button=event.target.closest("[data-nm-source]");
    if(!button)return;
    const target=sourceItems.find(item=>key(item)===button.dataset.nmSource);
    if(target){currentSource=target;paintArticle();}
  });
  function classifyLines(unit,x,item){
    const lines=unit.text.split("\n");
    const target=(item.doc===x.doc && String(item.article)===String(x.a))?focusReference(x):{parts:new Set(),points:new Set()};
    let activePart="";
    return lines.map((line,index)=>{
      const title=index===0;
      const part=!title?line.match(/^(\d+(?:\.\d+)?)\.\s+/):null;
      const point=!title?line.match(/^(\d+(?:\.\d+)?)\)\s+/):null;
      if(part)activePart=part[1];
      const selectedPart=Boolean(part&&target.parts.has(part[1]));
      /* ПДД и ПГО нумеруют саму норму как пункт, а не часть внутри статьи. */
      const unitIsPoint=title && /^(?:ПДД|ПГО)(?=\s|[.,:]|$)/i.test(String(x.r||""))
        && item.doc===x.doc && referencesFor(x).some(ref=>ref.article===String(item.article));
      const selectedPoint=Boolean(unitIsPoint||(point&&target.points.has(point[1])&&(!target.parts.size||target.parts.has(activePart)||!activePart)));
      return {line,index,kind:title?"heading":part?"part":point?"point":"text",number:part?.[1]||point?.[1]||"",selectedPart,selectedPoint,selected:selectedPart||selectedPoint};
    });
  }
  function makePartList(){
    const items=activeLineData.filter(item=>item.kind==="part"||item.kind==="point");
    const note=items.length?"":'<div class="nm-nav-note">Нет пронумерованных частей или пунктов.</div>';
    navParts.innerHTML='<hr class="nm-nav-divider">'+note+
      (items.length?'<div class="nm-nav-list">'+items.map(item=>
        '<button type="button" data-nm-line="'+item.index+'" class="'+(item.selected?"nm-focus":"")+'" title="'+html(item.line)+'">'+
        (item.kind==="point"?"Пункт ":"Часть ")+html(item.number)+
        '<small>'+html(item.line.replace(/^\d+(?:\.\d+)?[.)]\s*/,"").slice(0,70))+'</small></button>'
      ).join("")+'</div>':"");
  }
  function paintArticle(){
    const item=currentSource,doc=documents[item.doc];
    sourceKicker.textContent=(doc?.title||"Документ")+(item.chapter?" · глава "+item.chapter:"");
    sourceTitle.textContent=label(item);
    paintSourceTabs();
    if(!doc){
      article.classList.remove("nm-whole-article");
      article.innerHTML='<div class="nm-article-note">Документ не загружен в памятку.</div>';
      activeLineData=[];makePartList();return;
    }
    const unit=findLegalUnit(doc.text,item.article,item.chapter||"");
    if(!unit){
      const candidates=legalUnits(doc.text).filter(u=>u.num===String(item.article));
      for(const candidate of candidates){
        const option={doc:item.doc,article:String(item.article),chapter:candidate.chapter||""};
        if(!sourceItems.some(existing=>key(existing)===key(option)))sourceItems.push(option);
      }
      paintSourceTabs();
      article.classList.remove("nm-whole-article");
      article.innerHTML='<div class="nm-article-note">'+(candidates.length?"Номер встречается в нескольких главах. Выберите нужную главу выше.":"Норма отсутствует в сохранённой редакции документа. Проверьте номер и источник.")+'</div>';
      activeLineData=[];makePartList();return;
    }
    activeLineData=classifyLines(unit,activeNorm,item);
    const focus=focusReference(activeNorm);
    const isPrimary=item.doc===activeNorm.doc && String(item.article)===String(activeNorm.a);
    const numbered=activeLineData.filter(row=>row.kind==="part"||row.kind==="point");
    const allNumberedSelected=numbered.length>0 && numbered.every(row=>row.selected);
    // Ссылка на всю статью, включая случаи, когда явно перечислены ВСЕ её части.
    const wholeArticle=isPrimary && ((!focus.parts.size&&!focus.points.size) || allNumberedSelected);
    article.classList.toggle("nm-whole-article",wholeArticle);
    article.innerHTML=wholeArticle
      ? '<div class="nm-whole-block">'+html(unit.text)+'</div>'
      : activeLineData.map(row=>
          '<div class="nm-line nm-'+row.kind+(row.selectedPart?" nm-selected":"")+(row.selectedPoint?" nm-selected-point":"")+'" data-nm-index="'+row.index+'">'+html(row.line)+'</div>'
        ).join("");
    const first=wholeArticle?null:(activeLineData.find(r=>r.selectedPoint)||activeLineData.find(r=>r.selectedPart));
    if(first){
      requestAnimationFrame(()=>{
        const target=article.querySelector('[data-nm-index="'+first.index+'"]');
        if(target)article.scrollTop=Math.max(0,target.offsetTop-article.offsetTop-28);
      });
    }else article.scrollTop=0;
  }
  function addSource(item){
    if(!item?.doc||!item?.article)return;
    const normalized={doc:item.doc,article:String(item.article),chapter:item.chapter||"",label:item.label||""};
    if(!sourceItems.some(x=>key(x)===key(normalized)))sourceItems.push(normalized);
    currentSource=sourceItems.find(x=>key(x)===key(normalized));
    paintArticle();
  }
  function renderRelated(){
    const x=activeNorm;
    const norms=[],seen=new Set(sourceItems.map(key));
    const mainArticle=String(x.a||"");
    const table=(typeof RELATED_NORMS!=="undefined"?RELATED_NORMS:{});
    const links=table[typeof relatedKey==="function"?relatedKey(x.doc,mainArticle,x.chapter||""):x.doc+":"+mainArticle]
      || table[x.doc+":"+mainArticle] || [];
    for(const r of links){
      const target={doc:r.doc,article:String(r.article||r.a||""),chapter:r.chapter||"",label:r.label||"",note:r.note||""};
      if(!target.doc||!documents[target.doc])continue;
      if(target.article && seen.has(key(target)))continue;
      const k=key(target);if(seen.has(k))continue;seen.add(k);norms.push(target);
    }
    let out="";
    if(norms.length){
      out+='<div class="nm-related-section"><h4>Связанные нормы</h4><div class="nm-related-list">'+norms.map(r=>
        '<button class="nm-related-link" type="button" data-nm-doc="'+html(r.doc)+'" data-nm-article="'+html(r.article)+'" data-nm-chapter="'+html(r.chapter)+'"><b>'+html(r.label||label(r))+'</b><small>'+html(r.note||documents[r.doc]?.title||"")+'</small></button>'
      ).join("")+'</div></div>';
    }
    if(x.rel)out+='<p class="nm-related-note"><b>Дополнительные ссылки из основания</b> · '+html(x.rel)+'</p>';
    if(x.scenario && window.kutSituationsAuthorized && document.getElementById(x.scenario))out+='<div class="nm-related-section"><h4>Практическая ситуация</h4><div class="nm-related-list"><button type="button" class="nm-related-link" data-local-scenario="'+html(x.scenario)+'">Открыть порядок действий</button></div></div>';
    if(!out)out='<p class="nm-related-note">Дополнительные ссылки не указаны.</p>';
    related.innerHTML=out;
  }
  function openBasisPanel(el){
    let x;try{x=JSON.parse(el.dataset.norm)}catch(_){return;}
    activeCard=el;activeNorm=x;
    /* Сохраняем глобальную текущую норму для функции добавления в шпаргалку. */
    if(typeof currentNorm!=="undefined")currentNorm=x;
    document.getElementById("modalTitle").textContent=x.t||"Основание";
    document.getElementById("modalRef").textContent=(documents[x.doc]?.title||"Документ")+" · "+(x.r||"");
    const refs=typeof normReferences==="function"?normReferences(x):[{doc:x.doc,a:x.a,chapter:x.chapter||""}];
    const pending=refs.some(r=>documents[r.doc]?.reviewRequired);
    summary.textContent=(pending?"Нормативный документ изменился. Пояснение нужно сверить с новой редакцией. ":"")+(x.s||"");
    form.innerHTML=x.f?'<div class="formula"><b>Формулировка</b><p>'+html(x.f)+'</p></div>':"";
    sourceItems=referencesFor(x);
    const primary={doc:x.doc,article:String(x.a||""),chapter:x.chapter||""};
    if(!sourceItems.some(r=>key(r)===key(primary)))sourceItems.unshift(primary);
    /* Показываем ссылки из refs, если они содержатся в сохранённой карточке. */
    for(const r of refs){
      const extra={doc:r.doc,article:String(r.a||r.article||""),chapter:r.chapter||""};
      if(extra.doc&&extra.article&&!sourceItems.some(v=>key(v)===key(extra)))sourceItems.push(extra);
    }
    currentSource=sourceItems.find(r=>key(r)===key(primary))||sourceItems[0];
    paintArticle();
    renderRelated();
    modal.classList.add("open");
    modal.querySelector(".modal-close")?.focus();
  }
  /* Кнопка добавления остаётся прежней по действию, меняется только размер. */
  [...modal.querySelectorAll("button")].filter(button=>/в мою шпаргалку/i.test(button.textContent||"")).forEach(button=>button.classList.add("nm-save-compact"));
  cards.forEach(card=>{card.onclick=()=>openBasisPanel(card);});
  nav.addEventListener("click",e=>{
    const source=e.target.closest("button[data-nm-source]");
    if(source){
      const target=sourceItems.find(item=>key(item)===source.dataset.nmSource);
      if(target){currentSource=target;paintArticle();}
      return;
    }
    const line=e.target.closest("button[data-nm-line]");
    if(line){
      const index=Number(line.dataset.nmLine);
      const node=article.querySelector('[data-nm-index="'+index+'"]');
      if(node){
        article.scrollTop=Math.max(0,node.offsetTop-article.offsetTop-28);
        node.focus?.({preventScroll:true});
        nav.querySelectorAll("[data-nm-line]").forEach(b=>b.classList.toggle("active",b===line));
      }
    }
  });
  related.addEventListener("click",e=>{
    const link=e.target.closest("[data-nm-doc]");
    if(link){
      if(link.dataset.nmArticle)addSource({doc:link.dataset.nmDoc,article:link.dataset.nmArticle,chapter:link.dataset.nmChapter||""});
      else if(typeof openDoc==="function")openDoc(link.dataset.nmDoc);
      return;
    }
    const cardLink=e.target.closest("[data-nm-card]");
    if(cardLink){const target=cards[Number(cardLink.dataset.nmCard)];if(target)openBasisPanel(target);}
  });
  full.onclick=()=>{
    if(!currentSource||typeof openDoc!=="function")return;
    modal.classList.remove("open");
    openDoc(currentSource.doc,currentSource.article,currentSource.chapter||"");
  };
})();


/* Просмотр правовых норм во всплывающем окне поверх текущего раздела. */
(() => {
  "use strict";
  const docsNode=document.getElementById("docsData");
  if(!docsNode || typeof findLegalUnit!=="function" || typeof legalUnits!=="function")return;
  const documents=Object.fromEntries(JSON.parse(docsNode.textContent).map(d=>[d.id,{...d,text:Array.isArray(d.text)?d.text.join("\n"):String(d.text??"")}]));
  const escapeHtml=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const numberPattern=/^\d+(?:\.\d+)*$/;
  const overlay=document.createElement("div");
  overlay.className="inline-law-overlay";
  overlay.hidden=true;
  const viewer=document.createElement("section");
  viewer.className="inline-law-viewer";
  viewer.setAttribute("role","dialog");
  viewer.setAttribute("aria-modal","true");
  viewer.setAttribute("aria-labelledby","inlineLawTitle");
  viewer.tabIndex=-1;
  overlay.appendChild(viewer);
  document.body.appendChild(overlay);
  let lastTrigger=null,entries=[],active=0;

  function closeViewer(){
    overlay.hidden=true;
    document.body.classList.remove("inline-law-open");
    const previous=lastTrigger;
    lastTrigger=null;
    if(previous?.isConnected)previous.focus({preventScroll:true});
  }
  overlay.addEventListener("click",e=>{
    if(e.target===overlay)closeViewer();
  });
  document.addEventListener("keydown",e=>{
    if(overlay.hidden)return;
    if(e.key==="Escape"){
      e.preventDefault();
      e.stopImmediatePropagation();
      closeViewer();
      return;
    }
    if(e.key!=="Tab")return;
    const controls=[...viewer.querySelectorAll('button:not([disabled]),a[href],[tabindex]:not([tabindex="-1"])')]
      .filter(el=>el.getClientRects().length);
    if(!controls.length){e.preventDefault();viewer.focus();return;}
    const first=controls[0],last=controls[controls.length-1];
    if(e.shiftKey && (document.activeElement===first || document.activeElement===viewer)){
      e.preventDefault();last.focus();
    }else if(!e.shiftKey && document.activeElement===last){
      e.preventDefault();first.focus();
    }else if(!viewer.contains(document.activeElement)){
      e.preventDefault();first.focus();
    }
  },true);

  function expandRange(start,end){
    if(!end)return [start];
    const a=start.split("."),b=end.split(".");
    if(a.length!==b.length || a.slice(0,-1).join(".")!==b.slice(0,-1).join("."))return [start,end];
    const x=Number(a.at(-1)),y=Number(b.at(-1));
    if(!Number.isInteger(x)||!Number.isInteger(y)||y<x||y-x>15)return [start,end];
    return Array.from({length:y-x+1},(_,i)=>[...a.slice(0,-1),String(x+i)].join("."));
  }
  function readNumbers(label){
    const match=String(label||"").match(/(?:^|[\s,(])(?:ст(?:атья|атьи|атью)?\.?|п(?:ункт|ункты)?\.?)\s*(\d+(?:\.\d+)*(?:\s*(?:[,;–−—-]|\sи\s)\s*\d+(?:\.\d+)*)*)/i);
    if(!match)return [];
    const nums=[];
    for(const m of match[1].matchAll(/(\d+(?:\.\d+)*)(?:\s*[–−—-]\s*(\d+(?:\.\d+)*))?/g))nums.push(...expandRange(m[1],m[2]));
    return [...new Set(nums)];
  }
  function selectionFor(button,doc){
    const label=button.textContent||"";
    const part=button.dataset.part||label.match(/(?:^|[\s,(])ч(?:асть)?\.?\s*(\d+(?:\.\d+)*)/i)?.[1]||"";
    // В правилах проекта «п. 12.4» обозначает саму норму, а не пункт внутри статьи.
    const point=button.dataset.point||(doc?.category!=="Правила проекта" && /(?:^|[\s,(])ст(?:атья|атьи|атью)?\.?\s*\d/i.test(label)
      ? label.match(/(?:^|[\s,(])п(?:ункт)?\.?\s*(\d+(?:\.\d+)*)/i)?.[1]||"" : "");
    return {part:String(part),point:String(point)};
  }
  function references(button,doc){
    const explicit=button.dataset.article||button.dataset.cart||button.dataset.territoryArticle||"";
    const nums=[...new Set([explicit,...readNumbers(button.textContent)].filter(Boolean))];
    const chapter=button.dataset.chapter||button.dataset.cchap||"";
    const allUnits=legalUnits(doc.text);
    const seen=new Set(),out=[];
    const appendUnit=(num,unit)=>{
      const key=unit.chapter+":"+num;
      if(!seen.has(key)){seen.add(key);out.push({num,chapter:unit.chapter||"",unit});}
    };
    for(const num of nums){
      if(!numberPattern.test(num))continue;
      const all=allUnits.filter(u=>u.num===num);
      const candidates=all.filter(u=>!chapter||u.chapter===chapter.toUpperCase());
      if(!candidates.length){
        // Не подменяем указанную главу другой: предлагаем выбор только пользователю.
        out.push({num,chapter,missing:true,hasAlternatives:all.length>0});
        for(const unit of all)appendUnit(num,unit);
      }else{
        if(candidates.length>1)
          out.push({num,chapter,choose:true});
        for(const unit of candidates)appendUnit(num,unit);
      }
    }
    return out.slice(0,18);
  }
  function lineMarker(text){
    const s=text.trim();
    const part=s.match(/^(?:ч\.\s*|часть\s+)(\d+(?:\.\d+)*)\b/i);
    const numbered=s.match(/^(\d+(?:\.\d+)*)([.)])\s+/);
    const letter=s.match(/^([а-яёa-z])\)\s+/i);
    return {
      part:part?.[1]||(numbered?.[2]==="."?numbered[1]:""),
      point:numbered?.[2]===")"?numbered[1]:(letter?.[1]||""),
      boundary:Boolean(part||numbered||letter)
    };
  }
  function content(entry){
    const doc=documents[entry.doc],ref=entry.ref,selection=entry.selection;
    if(!ref.unit){
      const message=ref.choose?"Этот номер встречается в нескольких главах. Выберите нужную вкладку выше.":ref.hasAlternatives?"В указанной главе норма не найдена. Выберите другую главу во вкладках выше.":"Норма отсутствует в сохранённой редакции документа. Проверьте номер и источник.";
      return '<p class="inline-law-empty">'+escapeHtml(message)+'</p>';
    }
    const raw=doc.category==="Правила проекта"
      ?cleanRulesDisplayText(ref.unit.text)
      :cleanLegalDisplayText(ref.unit.text);
    const lines=raw.split("\n");
    const targeted=Boolean(selection.part||selection.point);
    if(!targeted)return '<div class="inline-law-whole">'+escapeHtml(raw)+'</div>';
    let part="",point="",found=false;
    const rows=lines.map((line,index)=>{
      const marker=index?lineMarker(line):{part:"",point:"",boundary:false};
      if(marker.part)part=marker.part;
      if(marker.point)point=marker.point;
      else if(marker.boundary)point="";
      // Когда указан пункт, подсвечиваем только его. Часть задаёт контекст.
      const matches=selection.point
        ?point===selection.point && (!selection.part||part===selection.part)
        :part===selection.part;
      if(matches)found=true;
      return '<div class="inline-law-line'+(matches?' inline-law-selected':'')+'">'+escapeHtml(line||" ")+'</div>';
    }).join("");
    return (found?"":'<p class="inline-law-warning">Указанная часть или пункт не найдены. Показан полный текст нормы.</p>')+rows;
  }
  function render(){
    const current=entries[active],doc=documents[current.doc],ref=current.ref;
    const sub=(doc?.category==="Правила проекта"?"п. ":"ст. ")+ref.num+(ref.chapter?" · гл. "+ref.chapter:"");
    const tabs=entries.length>1?'<div class="inline-law-tabs" role="tablist" aria-label="Ссылки на нормы">'+entries.map((e,i)=>
      '<button type="button" data-inline-tab="'+i+'" class="'+(i===active?"active":"")+'" role="tab" aria-selected="'+(i===active)+'">'+
      escapeHtml((documents[e.doc]?.category==="Правила проекта"?"п. ":"ст. ")+e.ref.num+(e.ref.chapter?" · гл. "+e.ref.chapter:""))+'</button>').join("")+'</div>':"";
    viewer.innerHTML='<div class="inline-law-head"><div><small>ПРАВОВАЯ НОРМА</small><h4 id="inlineLawTitle">'+escapeHtml(doc?.title||current.doc)+'</h4><span>'+escapeHtml(sub)+'</span></div><button type="button" class="inline-law-close" data-inline-close aria-label="Закрыть статью">×</button></div>'+
      tabs+(doc?.reviewRequired?'<p class="inline-law-warning">Документ требует повторной сверки.</p>':"")+
      '<div class="inline-law-body">'+content(current)+'</div>';
    viewer.querySelector("[data-inline-close]").addEventListener("click",closeViewer);
    viewer.querySelectorAll("[data-inline-tab]").forEach(tab=>tab.addEventListener("click",()=>{
      active=Number(tab.dataset.inlineTab);render();
      viewer.querySelector(".inline-law-body").scrollTop=0;
    }));
  }
  document.addEventListener("click",e=>{
    const button=e.target.closest(".open-doc[data-doc], [data-cdoc][data-cart], [data-territory-article]");
    if(!button || button.closest("#page-laws, #normModal, .inline-law-viewer"))return;
    const page=button.closest(".page");
    if(!page)return;
    const id=button.dataset.doc||button.dataset.cdoc||(button.hasAttribute("data-territory-article")?"territory":"");
    const doc=documents[id];
    if(!doc)return;
    const refs=references(button,doc);
    // Ссылки на документ без конкретной нормы продолжают открывать «Законодательство».
    if(!refs.length)return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const select=selectionFor(button,doc);
    entries=refs.map(ref=>({doc:id,ref,selection:select}));
    active=0;lastTrigger=button;
    overlay.hidden=false;
    document.body.classList.add("inline-law-open");
    render();
    viewer.querySelector("[data-inline-close]").focus({preventScroll:true});
  },true);
})();
