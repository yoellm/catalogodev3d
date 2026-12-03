(function(scope){
  'use strict';
  const money=n=>new Intl.NumberFormat('es-ES',{style:'currency',currency:'EUR'}).format(n/100);
  function printName(client,date=new Date()){
    const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
    const part=key=>parts.find(p=>p.type===key).value;
    const name=String(client||'').replace(/[<>:"/\\|?*\u0000-\u001f]/g,' ').replace(/\s+/g,' ').trim().slice(0,80).replace(/[. ]+$/,'');
    return ['Presupuesto DEV3D',name,part('year')+'-'+part('month')+'-'+part('day')].filter(Boolean).join(' - ');
  }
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
  // Paq Premium domicilio, Zona 3: bases sin IVA de la tarifa facilitada por el propietario.
  const zone3Rates=[355,373,405,437,454,567,725];
  // Tabla oficial de Correos (límites en €/l). No extrapolar ni redondear un precio entre tramos.
  const fuelBands=[[0,92,0],[93,97,2],[98,102,2.5],[103,107,3],[108,112,3.3],[113,117,3.8],[118,122,4.3],[123,127,5],[128,132,5.5],[133,137,6],[138,142,6.5],[143,147,7],[148,152,7.6],[153,157,8.2],[158,162,8.8],[163,167,9.4],[168,172,10],[173,177,10.6],[178,182,11.2],[183,187,11.8],[188,192,12.4],[193,197,13],[198,202,13.6],[203,207,14.2],[208,212,14.8],[213,217,15.4],[218,222,16],[223,227,16.6],[228,232,17.2],[233,237,17.8],[238,242,18.4],[243,247,19],[248,252,19.6],[253,257,20.2],[258,262,20.8]];
  const dieselReferences={'2026-10':{price:'1.8943',checked:'2026-12-01',source:'https://www.miteco.gob.es/content/dam/miteco/es/energia/files-1/petroleo/Informes/InformesMensuales/DatosBibliotecaConsumer/2026/Octubre%202026.pdf#page=38'}};
  function referenceMonth(month){
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month)))throw Error('Indica el mes del envío.');
    const [year,m]=month.split('-').map(Number),index=year*12+m-3;
    return Math.floor(index/12)+'-'+String(index%12+1).padStart(2,'0');
  }
  function currentMonth(){const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit'}).formatToParts(new Date());return parts.find(p=>p.type==='year').value+'-'+parts.find(p=>p.type==='month').value;}
  function monthLabel(month){return new Intl.DateTimeFormat('es-ES',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T00:00:00Z'));}
  function fuelFromPrice(price){
    const raw=String(price).trim().replace(',','.');
    if(!/^\d+(?:\.\d{1,4})?$/.test(raw))throw Error('Indica la media mensual del diésel con impuestos (hasta cuatro decimales).');
    const value=Math.round(Number(raw)*10000),band=fuelBands.find(([from,to])=>value>=from*100&&value<=to*100);
    if(!band)throw Error('El precio no está dentro de un tramo publicado. Introduce el porcentaje confirmado por Correos en el modo manual.');
    return band[2];
  }
  function zone3Shipping(band,additionalKg,fuelPercent){
    let base;
    if(band==='extra'){
      const kg=Number(additionalKg);if(!Number.isInteger(kg)||kg<1||kg>1000)throw Error('Indica los kg adicionales facturados sobre 15 kg (unidades enteras).');
      base=725+32*kg;
    }else{if(!/^[0-6]$/.test(String(band)))throw Error('Selecciona el tramo de peso del envío.');base=zone3Rates[Number(band)];}
    if(String(fuelPercent).trim()==='')throw Error('Falta el suplemento de combustible de Correos. Indica el porcentaje de tu tarifa o factura.');
    const rate=cents(fuelPercent);if(rate>10000)throw Error('Revisa el suplemento de combustible (entre 0 y 100 %).');
    const fuel=Math.round(base*rate/10000),vat=Math.round((base+fuel)*21/100);
    return {base,fuel,vat,total:base+fuel+vat,fuelPercent:rate/100};
  }
  function mount({document,getCatalog,storage,clipboard,print}){
    const $=id=>document.getElementById(id),node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
    let owner=null,lines=[];
    const message=text=>{$('quoteMessage').textContent=text;};
    const shippingFields=['quoteShippingMode','quoteShippingBand','quoteShippingExtra','quoteFuel','quoteFuelMethod','quoteShippingMonth','quoteDieselPrice'];
    const draft=()=>({client:$('quoteClient').value,notes:$('quoteNotes').value,shipping:$('quoteShipping').value,shippingSettings:Object.fromEntries(shippingFields.map(id=>[id,$(id).value])),lines});
    function shippingDescription(detail){return ['Correos · Paq Premium domicilio · Zona 3','Tarifa sin IVA: '+money(detail.base),detail.reference?'Diésel de referencia: '+detail.reference:'','Combustible ('+detail.fuelPercent.toLocaleString('es-ES')+' %): '+money(detail.fuel),'IVA del envío (21 %): '+money(detail.vat)].filter(Boolean).join('\n');}
    function loadDieselReference(){let known;try{known=dieselReferences[referenceMonth($('quoteShippingMonth').value)];}catch{}$('quoteDieselPrice').value=known?.price||'';}
    function fuelSettings(){
      const byPrice=$('quoteFuelMethod').value==='table';$('quoteDieselOptions').hidden=!byPrice;$('quoteFuel').readOnly=byPrice;
      $('quoteFuelReference').textContent='';$('quoteDieselSource').hidden=true;
      if(!byPrice)return;
      const month=referenceMonth($('quoteShippingMonth').value),known=dieselReferences[month];
      $('quoteFuelReference').textContent='Mes de referencia: '+monthLabel(month)+' (dos meses antes del envío).';
      if(known&&$('quoteDieselPrice').value===known.price){$('quoteFuelReference').textContent+=' Media del MITECO verificada el '+known.checked+'.';$('quoteDieselSource').href=known.source;$('quoteDieselSource').hidden=false;}
      else $('quoteFuelReference').textContent+=' Introduce la media oficial con impuestos de ese mes; no se descarga automáticamente.';
      try{$('quoteFuel').value=String(fuelFromPrice($('quoteDieselPrice').value));}catch(error){$('quoteFuel').value='';throw error;}
    }
    function quoteCalculation(){
      let detail;
      if($('quoteShippingMode').value==='zone3'){
        fuelSettings();
        detail=zone3Shipping($('quoteShippingBand').value,$('quoteShippingExtra').value,$('quoteFuel').value);
        if($('quoteFuelMethod').value==='table')detail.reference=$('quoteDieselPrice').value.replace('.',',')+' €/l · '+monthLabel(referenceMonth($('quoteShippingMonth').value));
        $('quoteShipping').value=(detail.total/100).toFixed(2);
      }
      const result=calculate(lines,$('quoteShipping').value);if(detail)result.shippingDetails=detail;return result;
    }
    function persist(){if(!owner)return;try{storage?.setItem('dev3d-quote-v1:'+owner,JSON.stringify(draft()));$('quoteStorage').textContent=storage?'Borrador guardado solo en este navegador.':'El borrador no se puede guardar en este navegador.';}catch{$('quoteStorage').textContent='No se pudo guardar el borrador en este navegador. Copia el resumen antes de salir.';}}
    function summary(){
      const result=quoteCalculation();
      return ['DEV3D Studio · Presupuesto',$('quoteClient').value.trim()?'Cliente: '+$('quoteClient').value.trim():'',...lines.map((line,i)=>line.name+' · '+line.quantity+' uds. × '+money(cents(line.price))+' = '+money(result.amounts[i])),'Productos: '+money(result.subtotal),result.shippingDetails?shippingDescription(result.shippingDetails):'','Envío: '+money(result.shipping),'TOTAL A COBRAR: '+money(result.total),$('quoteNotes').value.trim()].filter(Boolean).join('\n');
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
      if(result.shippingDetails)notes.append(node('h2','Desglose del envío'),node('p',shippingDescription(result.shippingDetails)));
      const totals=block('dl','quote-document-totals');
      for(const [label,key] of [['Productos','subtotal'],['Envío','shipping'],['Total del presupuesto','total']]){const row=node('div');if(key==='total')row.className='quote-document-grand';row.append(node('dt',label),node('dd',money(result[key])));totals.append(row);}
      ending.append(notes,totals);sheet.append(ending);
      const footer=block('footer','quote-document-footer');footer.append(node('strong','DEV3D Studio'),node('span','www.dev3dstudio.es'),node('span','WhatsApp · 678 746 953'));sheet.append(footer);
    }
    function totals(){
      const automatic=$('quoteShippingMode').value==='zone3';
      $('quoteShippingOptions').hidden=!automatic;$('quoteShippingExtraLabel').hidden=$('quoteShippingBand').value!=='extra';$('quoteShipping').readOnly=automatic;
      $('quoteShippingBreakdown').textContent='';
      let result;try{result=quoteCalculation();message('');if(result.shippingDetails)$('quoteShippingBreakdown').textContent=shippingDescription(result.shippingDetails);}catch(error){message(error.message);if(automatic)$('quoteShipping').value='';}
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
    for(const id of ['quoteShippingMode','quoteShippingBand'])$(id).onchange=totals;
    for(const id of ['quoteShippingExtra','quoteFuel'])$(id).oninput=totals;
    $('quoteFuelMethod').onchange=totals;
    $('quoteShippingMonth').onchange=()=>{loadDieselReference();totals();};
    $('quoteDieselPrice').oninput=totals;
    $('quoteCopy').onclick=async()=>{const uid=owner;try{const text=summary();if(!clipboard()?.writeText)throw Error();await clipboard().writeText(text);if(owner===uid)message('Resumen copiado. Ya puedes pegarlo en el mensaje al cliente.');}catch{if(owner===uid){$('quoteCopyText').value=summary();$('quoteCopyText').hidden=false;$('quoteCopyText').focus();$('quoteCopyText').select?.();message('Selecciona y copia el resumen de este campo.');}}};
    $('quotePrint').onclick=async()=>{let originalTitle;try{printDocument(quoteCalculation());await document.fonts?.ready;const logo=$('quotePrintText').querySelector('img');if(logo?.decode)await logo.decode().catch(()=>{});originalTitle=document.title;document.title=printName($('quoteClient').value);print();}catch(error){message(error.message);}finally{if(originalTitle!==undefined)document.title=originalTitle;}};
    $('quoteNew').onclick=()=>{$('quoteResetDialog').showModal();};
    $('quoteResetCancel').onclick=()=>$('quoteResetDialog').close();
    $('quoteResetConfirm').onclick=()=>{lines=[];for(const id of ['quoteClient','quoteNotes'])$(id).value='';$('quoteShippingMode').value='manual';$('quoteShipping').value='0.00';$('quoteShippingMonth').value=currentMonth();loadDieselReference();$('quoteCopyText').hidden=true;$('quoteResetDialog').close();render();};
    return {sync,session(uid){owner=uid;lines=[];for(const id of ['quoteClient','quoteNotes'])$(id).value='';$('quoteShipping').value='0.00';$('quoteCopyText').value='';$('quoteCopyText').hidden=true;$('quoteResetDialog').close();
      $('quoteShippingMode').value='manual';$('quoteShippingBand').value='0';$('quoteShippingExtra').value='1';$('quoteFuel').value='';
      $('quoteFuelMethod').value='table';$('quoteShippingMonth').value=currentMonth();loadDieselReference();$('quoteFuelReference').textContent='';$('quoteDieselSource').hidden=true;
      if(uid)try{const saved=JSON.parse(storage?.getItem('dev3d-quote-v1:'+uid)||'null');if(saved&&Array.isArray(saved.lines)&&saved.lines.length<=100&&saved.lines.every(l=>l&&['id','name','reference','price','quantity'].every(k=>typeof l[k]==='string'&&l[k].length<=500))){lines=saved.lines;for(const [id,key] of [['quoteClient','client'],['quoteNotes','notes'],['quoteShipping','shipping']])if(typeof saved[key]==='string')$(id).value=saved[key];}}catch{message('No se pudo recuperar el borrador.');}
      if(uid)try{const settings=JSON.parse(storage?.getItem('dev3d-quote-v1:'+uid)||'null')?.shippingSettings;if(settings){if(!settings.quoteFuelMethod&&settings.quoteFuel)$('quoteFuelMethod').value='manual';for(const id of shippingFields)if(typeof settings[id]==='string'&&settings[id].length<30)$(id).value=settings[id];}}catch{}
      render();sync();
    }};
  }
  const api={cents,calculate,zone3Shipping,fuelFromPrice,referenceMonth,printName,mount};if(typeof module==='object'&&module.exports)module.exports=api;else scope.CATALOGO_QUOTES=api;
})(typeof window==='object'?window:globalThis);
