(function(scope){
  'use strict';
  const money=n=>new Intl.NumberFormat('es-ES',{style:'currency',currency:'EUR'}).format(n/100);
  function cents(value){
    const raw=String(value).trim().replace(',','.');
    if(!/^\d+(?:\.\d{1,2})?$/.test(raw))throw Error('Introduce importes positivos con un máximo de dos decimales.');
    const n=Math.round(Number(raw)*100);if(!Number.isSafeInteger(n)||n>100000000)throw Error('El importe es demasiado alto.');return n;
  }
  function calculate(lines,shipping){
    if(!lines.length)throw Error('Añade al menos un producto al presupuesto.');
    const amounts=lines.map(line=>{const q=Number(line.quantity);if(!Number.isSafeInteger(q)||q<1||q>100000)throw Error('Las cantidades deben ser unidades enteras entre 1 y 100.000.');return cents(line.price)*q;});
    const subtotal=amounts.reduce((a,b)=>a+b,0),delivery=cents(shipping);
    if(!Number.isSafeInteger(subtotal+delivery))throw Error('El total es demasiado alto.');
    return {amounts,subtotal,shipping:delivery,total:subtotal+delivery};
  }
  function mount({document,getCatalog,storage,clipboard,print}){
    const $=id=>document.getElementById(id),node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
    let owner=null,lines=[];
    const message=text=>{$('quoteMessage').textContent=text;};
    const draft=()=>({client:$('quoteClient').value,notes:$('quoteNotes').value,shipping:$('quoteShipping').value,lines});
    function persist(){if(!owner)return;try{storage?.setItem('dev3d-quote-v1:'+owner,JSON.stringify(draft()));$('quoteStorage').textContent=storage?'Borrador guardado solo en este navegador.':'El borrador no se puede guardar en este navegador.';}catch{$('quoteStorage').textContent='No se pudo guardar el borrador en este navegador. Copia el resumen antes de salir.';}}
    function summary(){
      const result=calculate(lines,$('quoteShipping').value);
      return ['DEV3D Studio · Presupuesto',$('quoteClient').value.trim()?'Cliente: '+$('quoteClient').value.trim():'',...lines.map((line,i)=>line.name+' · '+line.quantity+' uds. × '+money(cents(line.price))+' = '+money(result.amounts[i])),'Productos: '+money(result.subtotal),'Envío: '+money(result.shipping),'TOTAL A COBRAR: '+money(result.total),$('quoteNotes').value.trim()].filter(Boolean).join('\n');
    }
    function printDocument(result){
      const sheet=$('quotePrintText');sheet.replaceChildren();if(!result)return;
      const block=(tag,cls,text)=>{const n=node(tag,text);n.className=cls;return n;};
      const header=block('header','quote-document-header'),brand=block('div','quote-document-brand'),logo=node('img');
      logo.src='logo-header.svg';logo.alt='DEV3D Studio';logo.width=116;logo.height=102;
      brand.append(logo,block('p','quote-document-tagline','Diseño e impresión 3D'));
      const heading=block('div','quote-document-heading');heading.append(node('h1','Presupuesto'),node('p',new Intl.DateTimeFormat('es-ES',{day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Madrid'}).format(new Date())));
      header.append(brand,heading);sheet.append(header);
      const client=$('quoteClient').value.trim();
      if(client){const recipient=block('section','quote-document-client');recipient.append(node('h2','Preparado para'),node('p',client));sheet.append(recipient);}
      const table=block('table','quote-document-table'),caption=node('caption','Detalle de productos'),thead=node('thead'),titles=node('tr');
      for(const label of ['Producto','Unidades','Precio / ud.','Importe']){const th=node('th',label);th.scope='col';titles.append(th);}
      thead.append(titles);const tbody=node('tbody');
      lines.forEach((line,i)=>{const row=node('tr'),name=node('td');name.append(node('strong',line.name));if(line.reference)name.append(node('small',line.reference));row.append(name,node('td',line.quantity),node('td',money(cents(line.price))),node('td',money(result.amounts[i])));tbody.append(row);});
      table.append(caption,thead,tbody);sheet.append(table);
      const ending=block('div','quote-document-ending'),notes=block('section','quote-document-notes');
      if($('quoteNotes').value.trim())notes.append(node('h2','Notas y condiciones'),node('p',$('quoteNotes').value.trim()));
      const totals=block('dl','quote-document-totals');
      for(const [label,key] of [['Productos','subtotal'],['Envío','shipping'],['Total del presupuesto','total']]){const row=node('div');if(key==='total')row.className='quote-document-grand';row.append(node('dt',label),node('dd',money(result[key])));totals.append(row);}
      ending.append(notes,totals);sheet.append(ending);
      const footer=block('footer','quote-document-footer');footer.append(node('strong','DEV3D Studio'),node('span','www.dev3dstudio.es'),node('span','WhatsApp · 678 746 953'));sheet.append(footer);
    }
    function totals(){
      let result;try{result=calculate(lines,$('quoteShipping').value);message('');}catch(error){message(error.message);}
      for(const [id,key] of [['quoteSubtotal','subtotal'],['quoteDelivery','shipping'],['quoteTotal','total']])$(id).textContent=result?money(result[key]):'—';
      $('quoteCopy').disabled=$('quotePrint').disabled=!result;
      printDocument(result);
      [...$('quoteLines').children].forEach((row,i)=>{row.querySelector('output').textContent=result?money(result.amounts[i]):'—';});
      persist();
    }
    function render(){
      $('quoteLines').replaceChildren();
      $('quoteEmpty').hidden=lines.length>0;
      lines.forEach((line,index)=>{
        const row=node('div');row.className='quote-line';
        const title=node('div');title.append(node('strong',line.name));
        if(line.reference)title.append(node('small',line.reference));
        if(!getCatalog().products[line.id])title.append(node('small','Producto retirado del catálogo; se conserva el precio del borrador.'));
        row.append(title);
        for(const [key,label,min,step] of [['quantity','Unidades','1','1'],['price','Precio final / ud. (€)','0','0.01']]){
          const field=node('label',label),input=node('input');input.type='number';input.min=min;input.step=step;input.value=line[key];input.inputMode=key==='quantity'?'numeric':'decimal';input.setAttribute('aria-label',label+' de '+line.name);
          input.oninput=()=>{line[key]=input.value;totals();};field.append(input);row.append(field);
        }
        const output=node('output');output.setAttribute('aria-label','Importe de '+line.name);row.append(output);
        const remove=node('button','Quitar');remove.type='button';remove.className='secondary';remove.setAttribute('aria-label','Quitar '+line.name);remove.onclick=()=>{lines.splice(index,1);render();};row.append(remove);$('quoteLines').append(row);
      });totals();
    }
    function sync(){
      const selected=$('quoteProduct').value,{products,wholesale}=getCatalog(),trade=$('quoteTariff').value==='trade';
      const query=$('quoteSearch').value.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
      const options=Object.entries(products).filter(([id,p])=>[p.nombre,p.referencia,p.categoria].join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().includes(query)).sort((a,b)=>String(a[1].nombre).localeCompare(String(b[1].nombre),'es')).map(([id,p])=>{
        const price=trade?wholesale[id]?.precio:p.precio,available=price!==undefined&&price!==null&&Number.isFinite(Number(price))&&Number(price)>=0;
        const option=node('option',p.nombre+' · '+(available?money(Math.round(Number(price)*100)):'Sin precio mayorista'));option.value=id;option.disabled=!available;return option;
      });
      $('quoteProduct').replaceChildren(...options);
      const valid=options.find(o=>o.value===selected&&!o.disabled)||options.find(o=>!o.disabled);$('quoteProduct').value=valid?.value||'';
      $('quoteAdd').disabled=!valid;
      $('quoteCatalogStatus').textContent=options.length?'':query?'No hay productos que coincidan con la búsqueda.':'Todavía no hay productos en el catálogo.';
    }
    $('quoteAdd').onclick=()=>{
      if(!owner)return;
      const id=$('quoteProduct').value,{products,wholesale}=getCatalog(),p=products[id],trade=$('quoteTariff').value==='trade',price=trade?wholesale[id]?.precio:p?.precio;
      if(!p||price===undefined||price===null)return;
      if(lines.length>=100){message('El presupuesto admite hasta 100 líneas.');return;}
      lines.push({id,name:String(p.nombre),reference:String(p.referencia||''),quantity:'1',price:Number(price).toFixed(2)});render();
      $('quoteLines').lastElementChild?.querySelector('input')?.focus();
    };
    $('quoteSearch').oninput=sync;$('quoteTariff').onchange=sync;
    for(const id of ['quoteClient','quoteNotes','quoteShipping'])$(id).oninput=totals;
    $('quoteCopy').onclick=async()=>{const uid=owner;try{const text=summary();if(!clipboard()?.writeText)throw Error();await clipboard().writeText(text);if(owner===uid)message('Resumen copiado. Ya puedes pegarlo en el mensaje al cliente.');}catch{if(owner===uid){$('quoteCopyText').value=summary();$('quoteCopyText').hidden=false;$('quoteCopyText').focus();$('quoteCopyText').select?.();message('Selecciona y copia el resumen de este campo.');}}};
    $('quotePrint').onclick=async()=>{try{printDocument(calculate(lines,$('quoteShipping').value));await document.fonts?.ready;const logo=$('quotePrintText').querySelector('img');if(logo?.decode)await logo.decode().catch(()=>{});print();}catch(error){message(error.message);}};
    $('quoteNew').onclick=()=>{$('quoteResetDialog').showModal();};
    $('quoteResetCancel').onclick=()=>$('quoteResetDialog').close();
    $('quoteResetConfirm').onclick=()=>{lines=[];for(const id of ['quoteClient','quoteNotes'])$(id).value='';$('quoteShipping').value='0.00';$('quoteCopyText').hidden=true;$('quoteResetDialog').close();render();};
    return {sync,session(uid){owner=uid;lines=[];for(const id of ['quoteClient','quoteNotes'])$(id).value='';$('quoteShipping').value='0.00';$('quoteCopyText').value='';$('quoteCopyText').hidden=true;$('quoteResetDialog').close();
      if(uid)try{const saved=JSON.parse(storage?.getItem('dev3d-quote-v1:'+uid)||'null');if(saved&&Array.isArray(saved.lines)&&saved.lines.length<=100&&saved.lines.every(l=>l&&['id','name','reference','price','quantity'].every(k=>typeof l[k]==='string'&&l[k].length<=500))){lines=saved.lines;for(const [id,key] of [['quoteClient','client'],['quoteNotes','notes'],['quoteShipping','shipping']])if(typeof saved[key]==='string')$(id).value=saved[key];}}catch{message('No se pudo recuperar el borrador.');}
      render();sync();
    }};
  }
  const api={cents,calculate,mount};if(typeof module==='object'&&module.exports)module.exports=api;else scope.CATALOGO_QUOTES=api;
})(typeof window==='object'?window:globalThis);
