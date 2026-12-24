const fs=require('fs');global.window={};window.__WH=JSON.parse(fs.readFileSync('wh0.json','utf8'));
eval(fs.readFileSync('D:/Claude/ballop-web/tools/daily/match.js','utf8'));
const BUNDLE=/bundle|complete set|match set|flex set|play & recover|recovery set|payday/i;
const rows=[];const wh=window.__WH;
const sp=JSON.parse(fs.readFileSync('shopee.json','utf8'));
for(const p of sp){const nm=p.name+' '+p.parent;for(const v of p.vars){const b=BUNDLE.test(nm);const k=b?null:window.__matchKey(nm,v.v);rows.push({ch:"Shopee",prod:p.name,pid:p.id,var:v.v,mp:v.stock,key:k,b});}}
const tt=JSON.parse(fs.readFileSync("tiktok.json","utf8")).data.products;const SK=JSON.parse(fs.readFileSync("ttskus.json","utf8"));for(const p of tt){if(SK[p.product_id])p.skus=SK[p.product_id].data;}let short=0;
for(const p of tt){if((p.skus||[]).length<p.total_sku_count)short++;for(const s of p.skus||[]){const v=(s.properties||[]).map(x=>x.value_name).join(' ');const q=(s.quantities||[]).reduce((a,x)=>a+(x.total_quantity||0),0);const b=BUNDLE.test(p.product_name);const k=b?null:window.__matchKey(p.product_name,v);rows.push({ch:"TikTok",prod:p.product_name,pid:p.product_id,sid:s.id,var:v,mp:q,key:k,b});}}
for(const r of rows){r.wh=r.key?(wh[r.key]??0):null;if(r.key==='__ZERO__')r.key='(ukuran tidak ada di gudang)';}
fs.writeFileSync('rows.json',JSON.stringify(rows));
console.log(rows.length,'short',short,'unmatched',rows.filter(r=>r.wh===null&&!r.b).length,'bundle',rows.filter(r=>r.b).length,'diff',rows.filter(r=>r.wh!==null&&r.wh!==r.mp).length);
