window.__z=ms=>new Promise(r=>setTimeout(r,ms));
window.__O=JSON.parse(sessionStorage.getItem('__O'));
window.__NP={'49712362403':[409545,435686,449000],'48762367385':[409545,435686,449000],'52712299636':[407913,433950,449000],'56006714144':[910860,969000,969000],'40680180547':[910860,969000,969000]};
window.__cur=()=>__O.findIndex(s=>location.pathname.endsWith('/session/'+s.i));
window.__q=async(p,b)=>{const u=new URL(performance.getEntriesByType('resource').map(r=>r.name).find(x=>/api\/mkt\/cmt/.test(x)));u.pathname=p;const r=await fetch(u,{method:'POST',credentials:'include',headers:{'content-type':'application/json;charset=UTF-8'},body:JSON.stringify(b)});return r.json()};
window.__refresh=async()=>{for(const o of __O){if(!o.res||!Object.values(o.res).some(v=>v[4]&&!/Disetujui|Ditolak/.test(v[4])))continue;const j=await __q('/api/mkt/cmt/nominated/nominated_entity_list',{session_id:o.i,entity_type:[2],entity_tab:0,page_num:1,page_size:20});for(const e of j.data?.entity_list_data?.recruiting_entities||j.data?.recruiting_entities||[])for(const m of e.product.models)if(o.res[m.model_id]&&+m.nominate_status===30)o.res[m.model_id][4]='Disetujui'}sessionStorage.setItem('__O',JSON.stringify(__O))};
window.__prep=async()=>{await __refresh();
  const i=__cur(),s=__O[i];if(i<0)return 'sesi tidak dikenal';
  await __tab('Menunggu Didaftarkan');
  const own={};for(const [p,m] of Object.entries(s.rec))for(const k of Object.keys(m))own[k]=p;
  const st=Math.max(s.eff||0,s.eff?1:5);s.plan={};s.skip={};
  const rowInfo=r=>{const t=r.innerText.replace(/\s+/g,' ');const nums=t.replace(/Rp[\d.]+/g,'|');return {kode:t.match(/Kode: (\d+)/)[1],stok:+((nums.match(/(?:Tidak Terbatas|Atur Batas)[^|\d]*(\d+) \|/)||[])[1]??NaN),rec:(__state().rows.find(x=>x.kode===t.match(/Kode: (\d+)/)[1])||{harga:[]}).harga[2]}};
  const pend=k=>__O.reduce((a,o,j)=>a+(j!==i&&o.res&&o.res[k]&&!/Disetujui|Ditolak/.test(o.res[k][4])?o.res[k][2]:0),0);
  const vr=()=>[...document.querySelectorAll('tr')].filter(r=>/^\s*Kode: /.test(r.innerText)&&!r.querySelector('table'));
  for(const x of vr().map(rowInfo)){x.stok-=pend(x.kode);const p=own[x.kode];const why=!p?'stok':(x.rec<__NP[p][0]?'net':!(x.stok>15)?'stok':([9,11].includes(i)&&p!=='49712362403')?'syarat':'');
    if(why)s.skip[x.kode]=[why,x.rec,x.stok];else s.plan[x.kode]=[x.rec>__NP[p][2]?Math.min(x.rec,__NP[p][1]):x.rec,st,x.rec,x.stok];}
  const keep=[...new Set(Object.keys(s.plan).map(k=>own[k]))];
  if(!keep.length){sessionStorage.setItem('__O',JSON.stringify(__O));return i+' tidak ada yang lolos '+JSON.stringify(s.skip)}
  await __keep(keep);
  for(const r of __state().rows)if(!s.plan[r.kode])await __dropVar(r.kode);
  await __stok(st);
  const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
  for(const k of Object.keys(s.plan)){for(let t=0;t<3;t++){const r=vr().find(r=>r.innerText.includes(k));const inp=[...r.querySelectorAll('input')].filter(e=>e.type!=='checkbox')[0];if(+inp.value===s.plan[k][0])break;inp.focus();set.call(inp,String(s.plan[k][0]));inp.dispatchEvent(new Event('input',{bubbles:true}));await __z(200);inp.blur();await __z(1300)}}
  sessionStorage.setItem('__O',JSON.stringify(__O));
  return i+' siap '+__state().rows.map(r=>r.varian+':'+r.input[0]+'x'+r.input[2]).join(' ');
};
window.__go=async()=>{
  const i=__cur(),s=__O[i];if(!s.plan||!Object.keys(s.plan).length)return i+' lewat';
  const ex={};for(const [k,v] of Object.entries(s.plan))ex[k]=[v[0],v[1]];
  const r=await __submit(ex);if(r.batal){s.res={batal:1};sessionStorage.setItem('__O',JSON.stringify(__O));return i+' BATAL '+JSON.stringify(r.bad).slice(0,400)}
  [...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='Lihat Nominasi')?.click();await __z(4500);
  document.querySelectorAll('.eds-react-table-row-expand-icon-collapsed').forEach(x=>x.click());await __z(1500);
  s.res={};for(const r of document.querySelectorAll('tr')){const t=r.innerText.replace(/\s+/g,' ').trim();if(!/^Kode: /.test(t)||r.querySelector('table'))continue;const m=t.match(/^Kode: (\d+) (.*?) Rp([\d.]+) .*?DISKON (\d+) (\d+) (.*?) Rp/);if(m)s.res[m[1]]=[m[2],+m[3].replace(/\./g,''),+m[4],+m[5],m[6]]}
  sessionStorage.setItem('__O',JSON.stringify(__O));
  const er=[...document.querySelectorAll('.eds-react-modal')].filter(m=>m.getClientRects().length).map(m=>m.innerText.replace(/\s+/g,' ').slice(0,200)).join();
  return i+' '+r.pesan+' | '+Object.values(s.res).map(v=>v[0].replace('EU ','')+':'+v[1]+'x'+v[2]+' sisa'+v[3]+' '+v[4]).join(', ')+' '+er+' '+(document.body.innerText.match(/(Menunggu Didaftarkan|Dinominasikan|Ditolak) \(\d+\)/g)||[]).join(' ');
};
window.__nav=i=>{location.href='/portal/marketing/cmt-product/campaign/'+__O[i].c+'/session/'+__O[i].i};

window.__auto=()=>{window.__pr='jalan';(async()=>{try{const a=await __prep();window.__pr=/siap/.test(a)?await __go():a}catch(e){window.__pr='ERR '+e.message}})();return 'mulai '+__cur()};
