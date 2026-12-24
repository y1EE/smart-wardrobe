'use strict';
const DB_NAME='smart-wardrobe-v01', STORE='items';let db,items=[],page='home',filter='全部',showWishlist=false;
let orderDraft=[],orderOCRBusy=false,orderOCRStatus='';
let studioAvatar=null,studioLayers=[],studioCategory='上衣',studioActive=null;const studioCategories=['上衣','褲裝','裙裝','洋裝','外套','鞋子','帽子','襪子／褲襪','飾品','其他配件'];
const starter=[
['SW-D001','深色短袖針織洋裝','洋裝','深色','韓系簡約','all','合身上半身、微 A 字裙擺、短袖'],
['SW-T001','白色帽 T','上衣','白色','日系休閒','cool','寬鬆，較涼天氣'],
['SW-P001','淺藍色牛仔長褲','褲裝','淺藍','日系休閒','all','鬆緊腰、高腰、直筒微收窄'],
['SW-P002','深藍色牛仔長褲','褲裝','深藍','日系簡約','all','鬆緊腰、深藍水洗、偏直筒'],
['SW-P003','灰黑色水洗寬版牛仔褲','褲裝','灰黑','日系休閒','all','腰部偏鬆，必須搭配 SW-A001 米白色編織皮帶'],
['SW-P004','灰色棉褲','褲裝','灰色','休閒','all','寬鬆休閒'],
['SW-O001','黑色厚外套','外套','黑色','休閒','cool','寬鬆、保暖'],
['SW-S001','白色球鞋','鞋子','白色','百搭','all','休閒'],
['SW-H001','淺藍 BOSTON 棒球帽','帽子','淺藍','休閒','warm','淺藍色'],
['SW-H002','adidas 米白棒球帽','帽子','米白','休閒','warm','深色 Logo'],
['SW-H003','米白針織帽','帽子','米白','休閒','cool','保暖'],
['SW-H004','Nike 深灰針織帽','帽子','深灰','休閒','cool','白色 Logo'],
['SW-A001','米白色編織皮帶','其他配件','米白','百搭','all','SW-P003 必要配件']
].map(([id,name,category,color,style,season,notes])=>({id,name,category,color,style,season,notes,status:'owned'}));
// v0.2.2: 以 SVG 示意圖測試沒有照片的衣物，不代表實物版型。
function sampleArt(x){
 const colors={'白':'#eeeae1','米白':'#e9e2d5','淺藍':'#a8c8dd','深藍':'#526b91','灰黑':'#555963','深灰':'#686b75','灰':'#a4a6ae','黑':'#373b43'};
 const color=Object.entries(colors).find(([k])=>(x.color||'').includes(k))?.[1]||'#b7c7d4';
 const type=x.category;let shape='';
 if(type==='褲裝')shape='<path d="M34 15H86L92 107H65L60 51 55 107H28Z"/>';
 else if(type==='裙裝')shape='<path d="M41 16H79L99 105H21Z"/>';
 else if(type==='洋裝')shape='<path d="M40 12L25 31 38 48 40 57 21 107H99L80 57 82 48 95 31 80 12 67 18 53 18Z"/>';
 else if(type==='鞋子')shape='<path d="M12 68Q26 59 39 60L55 76 84 79Q103 82 106 97H12Z"/>';
 else if(type==='帽子')shape='<path d="M27 66Q25 22 60 22Q95 22 93 66Z M16 68Q60 54 106 68L103 79H17Z"/>';
 else if(type==='其他配件')shape='<path d="M10 52H110V68H10Z M51 44H70V77H51Z"/>';
 else shape='<path d="M39 13L16 32 29 58 40 51 39 108H81L80 51 91 58 104 32 81 13 69 20 51 20Z"/>';
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><path d="${shape.match(/d="([^"]+)/)?.[1]||''}" fill="${color}" stroke="#647586" stroke-width="2" stroke-linejoin="round"/><text x="60" y="117" text-anchor="middle" font-size="8" fill="#53677b">示意圖</text></svg>`;
 return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
}
const visual=x=>x?.photo||sampleArt(x);
// 本機去背：適合單純背景，提供容差與柔化邊緣；不是 AI 人像分割。
async function removePlainBackground(src,tolerance=38,feather=16){
 const im=new Image();im.src=src;await im.decode();const c=document.createElement('canvas');c.width=im.naturalWidth;c.height=im.naturalHeight;
 const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0);const frame=ctx.getImageData(0,0,c.width,c.height),a=frame.data,w=c.width,h=c.height;
 const points=[[0,0],[w-1,0],[0,h-1],[w-1,h-1],[Math.floor(w/2),0],[Math.floor(w/2),h-1],[0,Math.floor(h/2)],[w-1,Math.floor(h/2)]];
 const rgb=points.map(([x,y])=>{let i=(y*w+x)*4;return [a[i],a[i+1],a[i+2]]});
 // Use the most consistent corner/background cluster, avoiding one corner occupied by clothing.
 let best=rgb[0],bestScore=-1;for(const v of rgb){let score=rgb.filter(u=>Math.hypot(...u.map((z,k)=>z-v[k]))<35).length;if(score>bestScore){bestScore=score;best=v}}
 const bg=[0,1,2].map(k=>{let near=rgb.filter(v=>Math.hypot(...v.map((z,j)=>z-best[j]))<35);return near.reduce((sum,v)=>sum+v[k],0)/near.length});
 const dist=n=>{let i=n*4;return Math.hypot(a[i]-bg[0],a[i+1]-bg[1],a[i+2]-bg[2])/Math.sqrt(3)};
 const seen=new Uint8Array(w*h),stack=[];for(let x=0;x<w;x++){stack.push(x,(h-1)*w+x)}for(let y=0;y<h;y++){stack.push(y*w,y*w+w-1)}
 // Flood fill only from image edges, so enclosed clothing regions are preserved.
 while(stack.length){const n=stack.pop();if(seen[n])continue;seen[n]=1;const d=dist(n);if(d>tolerance+feather)continue;
  const i=n*4;a[i+3]=d<=tolerance?0:Math.round(255*(d-tolerance)/Math.max(1,feather));
  const x=n%w,y=(n/w)|0;if(x>0)stack.push(n-1);if(x<w-1)stack.push(n+1);if(y>0)stack.push(n-w);if(y<h-1)stack.push(n+w);
 }
 ctx.putImageData(frame,0,0);return c.toDataURL('image/png');
}
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=> 'SW-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,6);
function openDB(){return new Promise((res,rej)=>{let r=indexedDB.open(DB_NAME,2);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains(STORE))r.result.createObjectStore(STORE,{keyPath:'id'});if(!r.result.objectStoreNames.contains('history'))r.result.createObjectStore('history',{keyPath:'id'});if(!r.result.objectStoreNames.contains('studio'))r.result.createObjectStore('studio',{keyPath:'id'})};r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
function transaction(store,mode,fn){return new Promise((res,rej)=>{const t=db.transaction(store,mode),s=t.objectStore(store);let r=fn(s);t.oncomplete=()=>res(r?.result);t.onerror=()=>rej(t.error)})}
const all=store=>transaction(store,'readonly',s=>s.getAll());const put=(store,value)=>transaction(store,'readwrite',s=>s.put(value));const del=(store,id)=>transaction(store,'readwrite',s=>s.delete(id));
async function load(){items=await all(STORE);render()}
const owned=()=>items.filter(x=>x.status==='owned');const pick=(category,exclude=[])=>owned().filter(x=>x.category===category&&!exclude.includes(x.id));
function seasonMatch(x,season){return !x.season||x.season==='all'||x.season===season}
const outfitOccasions=['日常','上班','約會','外出'];
function currentOccasion(){return localStorage.getItem('sw-outfit-occasion')||'日常'}
function outfitWeather(){const w=weatherInfo;if(w&&Number.isFinite(Number(w.feels))&&Date.now()-w.fetched<24*3600000)return {temp:Number(w.feels),source:'體感氣溫'};return {temp:null,source:'季節設定'}}
function warmth(x){if(x.warmth!==undefined&&x.warmth!==null&&x.warmth!=='')return Math.max(1,Math.min(3,Number(x.warmth)||2));const text=(x.name||'')+' '+(x.notes||'');if(/羽絨|刷毛|厚|羊毛|毛呢|保暖/.test(text))return 3;if(/薄|透氣|短袖|無袖|涼感/.test(text))return 1;return 2}
function occasionFits(x,occasion){return !Array.isArray(x.occasions)||!x.occasions.length||x.occasions.includes(occasion)}
function outfits(){
 const occasion=currentOccasion(),wx=outfitWeather(),temp=wx.temp;
 const season=temp===null?(localStorage.getItem('sw-season')||'cool'):(temp>=25?'warm':'cool');
 const wantsOuter=temp!==null?temp<23:season==='cool';
 const history=JSON.parse(localStorage.getItem('sw-recent-outfit-ids')||'[]');
 const preferred=Array.isArray(profile?.styles)?profile.styles:[];
 const ranked=(category,style)=>pick(category).filter(x=>seasonMatch(x,season)&&occasionFits(x,occasion)).sort((a,b)=>score(b,style)-score(a,style));
 function score(x,style){let n=0;const w=warmth(x);if(temp!==null)n-=Math.abs(w-(temp<17?3:temp<25?2:1))*2;else n+=w===(season==='cool'?3:1)?2:0;
 if(style&&(x.style||'').includes(style))n+=4;if(preferred.some(v=>(x.style||'').includes(v)))n+=2;
 if(history.includes(x.id))n-=3;return n;}
 const shoes=ranked('鞋子'),outer=ranked('外套'),hats=ranked('帽子');let combos=[],used=new Set();
 const recipes=[['A｜舒適休閒','日系休閒','以舒適、方便活動為主'],['B｜清新質感','韓系簡約','以俐落、清新的配色為主'],['C｜風格變化','日系簡約','嘗試不同單品組合']];
 for(let i=0;i<recipes.length;i++){
  const [label,style,desc]=recipes[i],tops=ranked('上衣',style),bottoms=ranked('褲裝',style),dresses=ranked('洋裝',style);
  const variants=[];for(let t=0;t<Math.min(4,tops.length);t++)for(let b=0;b<Math.min(4,bottoms.length);b++)variants.push([tops[t],bottoms[b]]);
  for(let d=0;d<Math.min(3,dresses.length);d++)variants.push([dresses[d]]);
  variants.sort((a,b)=>b.reduce((n,x)=>n+score(x,style),0)-a.reduce((n,x)=>n+score(x,style),0));
  let best=null,bestScore=-Infinity;
  for(const variant of variants){let chosen=[...variant];if(shoes.length)chosen.push(shoes[i%shoes.length]);
   if(wantsOuter&&outer.length)chosen.push(outer[i%outer.length]);else if(!wantsOuter&&hats.length&&i===2)chosen.push(hats[0]);
   if(chosen.some(x=>x.id==='SW-P003')){const belt=items.find(x=>x.id==='SW-A001'&&x.status==='owned');if(!belt)continue;chosen.push(belt)}
   const ids=[...new Set(chosen.map(x=>x.id))];if(ids.length<2)continue;
   if(chosen.some(x=>/無袖|掛脖|露腋下/.test((x.notes||'')+' '+x.name))&&!chosen.some(x=>x.category==='外套'&&/遮腋下|短袖|長袖|開襟|外套/.test((x.notes||'')+' '+x.name)))continue;
   const key=ids.slice().sort().join('|');if(used.has(key))continue;
   const value=chosen.reduce((n,x)=>n+score(x,style),0)-chosen.filter(x=>history.includes(x.id)).length*2;
   if(value>bestScore){bestScore=value;best={label,ids,why:`${desc}；${temp===null?'依目前季節設定':`依${wx.source} ${Math.round(temp)}°C`}調整${wantsOuter?'保暖層次':'輕便搭配'}，適合「${occasion}」場合。`};}
  }
  if(best){used.add(best.ids.slice().sort().join('|'));combos.push(best)}
 }
 return combos;
}
// Weather preferences persist on this device. Geolocation is requested only after opt-in.
// 個人檔案存於既有 IndexedDB studio store，備份時與衣櫃一起匯出。
const PROFILE_DEFAULT={height:'161',weight:'47',waist:'25',topSize:'S–M',coatSize:'M–L',styles:['日系簡約','韓系清新','學院風'],restrictions:['不露腋下'],preferences:['偏好外套','寬鬆與修身皆可'],photo:null};
const PROFILE_STYLES=['日系簡約','韓系清新','學院風','舒適休閒','俐落修身','日系 City Boy','韓系街頭','極簡中性','復古文青','甜美溫柔','法式優雅','都會通勤','運動休閒','美式休閒','戶外機能'];
const PROFILE_RESTRICTIONS=['不露腋下','不穿無袖','不穿短裙','避免貼身上衣','不穿露肩','不穿低領','不穿短版上衣','不穿露背','避免過短褲裙','避免過透材質','不穿高跟鞋','避免過緊褲裝','避免厚重衣物','避免容易皺的材質'];
const PROFILE_PREFERENCES=['偏好外套','寬鬆與修身皆可','喜歡層次穿搭','偏好長褲','偏好高腰','偏好寬褲','偏好裙裝','喜歡針織','偏好素色','喜歡低飽和配色','偏好舒適好活動','重視顯高比例','偏好球鞋','喜歡靴子','偏好可重複搭配單品','喜歡帽子或配件'];
let profile={...PROFILE_DEFAULT},profileEditing=false;
function readProfile(record){const p=record&&typeof record==='object'?record:{};return {...PROFILE_DEFAULT,...p,styles:Array.isArray(p.styles)?p.styles:PROFILE_DEFAULT.styles,restrictions:Array.isArray(p.restrictions)?p.restrictions:PROFILE_DEFAULT.restrictions,preferences:Array.isArray(p.preferences)?p.preferences:PROFILE_DEFAULT.preferences};}
function profileChips(arr){return arr.length?arr.map(x=>`<span class="pill">${esc(x)}</span>`).join(''):'<span class="muted">尚未設定</span>'}
function profileOptions(name,options,chosen){
 const custom=chosen.filter(x=>!options.includes(x));
 return `<div class="profile-options">${options.map(v=>`<label class="profile-choice"><input type="checkbox" name="${name}" value="${esc(v)}" ${chosen.includes(v)?'checked':''}><span>${esc(v)}</span></label>`).join('')}</div>
 <div class="profile-other"><label class="profile-choice"><input type="checkbox" data-other-toggle="${name}" ${custom.length?'checked':''}><span>其他（自行輸入）</span></label><input class="profile-other-input" data-other-input="${name}" type="text" maxlength="180" placeholder="輸入自訂選項，多項可用逗號分隔" value="${esc(custom.join('、'))}" ${custom.length?'':'disabled'}></div>`;
}
function readProfileForm(form){const fd=new FormData(form),next={...profile};for(const k of ['height','weight','waist','topSize','coatSize'])next[k]=String(fd.get(k)||'').trim();for(const k of ['styles','restrictions','preferences']){
 const standard=fd.getAll(k).map(x=>String(x).trim());const toggle=form.querySelector(`[data-other-toggle="${k}"]`);const input=form.querySelector(`[data-other-input="${k}"]`);
 const custom=toggle?.checked?(input?.value||'').split(/[、,，;；\n]+/).map(x=>x.trim()).filter(Boolean):[];
 next[k]=[...new Set([...standard,...custom])];
 }return next;}
function profileGroup(title,name,options,chosen,editing){return `<div class="profile-group"><strong>${title}</strong>${editing?profileOptions(name,options,chosen):`<div class="profile-tags">${profileChips(chosen)}</div>`}</div>`;}
function profileHTML(){const p=profile;const photo=`<div class="profile-photo-area"><div class="profile-photo">${p.photo?`<img src="${p.photo}" alt="個人照片">`:'<span aria-hidden="true">♙</span>'}</div>${profileEditing?`<button type="button" class="small-btn secondary profile-edit-photo" id="profileAdjustPhoto">${p.photo?'編輯相片':'新增相片'}</button>`:'<span class="muted">個人照片</span>'}</div>`;
 const fields=profileEditing?`<div class="profile-fields"><label>身高（cm）<input name="height" type="number" min="80" max="230" step="0.1" value="${esc(p.height)}"></label><label>體重（kg）<input name="weight" type="number" min="10" max="300" step="0.1" value="${esc(p.weight)}"></label><label>腰圍（吋）<input name="waist" type="number" min="15" max="70" step="0.1" value="${esc(p.waist)}"></label><label>上衣尺寸<input name="topSize" maxlength="30" value="${esc(p.topSize)}"></label><label>外套尺寸<input name="coatSize" maxlength="30" value="${esc(p.coatSize)}"></label></div>`:`<div class="profile-summary"><div><span>身高</span><strong>${esc(p.height||'—')} cm</strong></div><div><span>體重</span><strong>${esc(p.weight||'—')} kg</strong></div><div><span>腰圍</span><strong>${esc(p.waist||'—')} 吋</strong></div><div><span>上衣</span><strong>${esc(p.topSize||'—')}</strong></div><div><span>外套</span><strong>${esc(p.coatSize||'—')}</strong></div></div>`;
 return `<div class="section-head"><h2>個人檔案</h2><button type="button" class="small-btn secondary" id="profileEditBtn">${profileEditing?'取消編輯':'編輯'}</button></div><section class="card profile-card">${profileEditing?'<form id="profileForm" class="profile-form">':''}<div class="profile-top">${photo}${fields}</div><div class="profile-lower">${profileGroup('喜好風格','styles',PROFILE_STYLES,p.styles,profileEditing)}${profileGroup('穿著限制','restrictions',PROFILE_RESTRICTIONS,p.restrictions,profileEditing)}${profileGroup('穿搭偏好','preferences',PROFILE_PREFERENCES,p.preferences,profileEditing)}</div>${profileEditing?'<button type="submit" class="profile-save">儲存個人設定</button><p class="notice">個人照片僅儲存在本機瀏覽器，不會上傳至 GitHub。</p></form>':''}</section>`;
}
async function saveProfile(){await put('studio',{id:'profile',...profile})}
// Profile photo: one shared square viewport for touch preview and saved output.
let portraitState=null;
const portraitCanvas=$('#portraitCanvas'),portraitDialog=$('#portraitDialog');
function openPortraitEditor(source){
 const im=new Image();im.onload=()=>{
  const size=portraitCanvas.width,base=Math.max(size/im.naturalWidth,size/im.naturalHeight);
  portraitState={im,base,zoom:1,x:0,y:0,pointers:new Map(),lastDistance:0};
  drawPortrait();portraitDialog.showModal();
 };im.onerror=()=>alert('無法讀取這張照片');im.src=source;
}
function drawPortrait(){const st=portraitState;if(!st)return;
 const c=portraitCanvas,ctx=c.getContext('2d'),size=c.width;
 const w=st.im.naturalWidth*st.base*st.zoom,h=st.im.naturalHeight*st.base*st.zoom;
 st.x=Math.max((size-w)/2,Math.min((w-size)/2,st.x));
 st.y=Math.max((size-h)/2,Math.min((h-size)/2,st.y));
 ctx.clearRect(0,0,size,size);ctx.drawImage(st.im,(size-w)/2+st.x,(size-h)/2+st.y,w,h);
}
function setPortraitZoom(v){if(!portraitState)return;portraitState.zoom=Math.max(1,Math.min(4,Number(v)));drawPortrait()}
async function profilePhotoFile(file){if(!file)return;try{
 const photo=await compressPhoto(file);if(profileEditing){const f=$('#profileForm');if(f)profile=readProfileForm(f)}
 // Keep original photo locally so later edits can recover content outside the crop.
 profile.photoOriginal=photo;openPortraitEditor(photo);
 }catch(err){alert('照片無法讀取：'+err.message)}}
$('#portraitReplace').addEventListener('click',()=>$('#portraitFileInput').click());
$('#portraitFileInput').addEventListener('change',e=>{const file=e.target.files?.[0];e.target.value='';if(file)profilePhotoFile(file)});
portraitCanvas.addEventListener('pointerdown',e=>{if(!portraitState)return;e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);portraitState.pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});portraitState.lastDistance=0});
portraitCanvas.addEventListener('pointermove',e=>{const st=portraitState;if(!st||!st.pointers.has(e.pointerId))return;e.preventDefault();const prev=st.pointers.get(e.pointerId);st.pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});const points=[...st.pointers.values()];if(points.length===1){const rect=e.currentTarget.getBoundingClientRect();st.x+=(e.clientX-prev.x)*360/rect.width;st.y+=(e.clientY-prev.y)*360/rect.height;drawPortrait()}else if(points.length===2){const d=Math.hypot(points[0].x-points[1].x,points[0].y-points[1].y);if(st.lastDistance)setPortraitZoom(st.zoom*d/st.lastDistance);st.lastDistance=d}});
for(const name of ['pointerup','pointercancel','lostpointercapture'])portraitCanvas.addEventListener(name,e=>{if(!portraitState)return;portraitState.pointers.delete(e.pointerId);portraitState.lastDistance=0});
portraitCanvas.addEventListener('wheel',e=>{e.preventDefault();if(portraitState)setPortraitZoom(portraitState.zoom*(e.deltaY>0?.94:1.06))},{passive:false});
$('#portraitCancel').addEventListener('click',()=>{portraitDialog.close();portraitState=null});
$('#portraitRemove').addEventListener('click',async()=>{if(!confirm('確定移除個人照片？'))return;try{if(profileEditing){const f=$('#profileForm');if(f)profile=readProfileForm(f)}profile.photo=null;profile.photoOriginal=null;await saveProfile();portraitDialog.close();portraitState=null;render()}catch(err){alert('移除失敗：'+err.message)}});
$('#portraitSave').addEventListener('click',async()=>{if(!portraitState)return;try{const photo=portraitCanvas.toDataURL('image/jpeg',.9);if(profileEditing){const f=$('#profileForm');if(f)profile=readProfileForm(f)}profile.photo=photo;await saveProfile();portraitDialog.close();portraitState=null;render()}catch(err){alert('照片儲存失敗：'+err.message)}});
const WX_PREF='sw-weather-preferences-v1';
const WX_CITIES={hsinchu:{lat:24.8138,lon:120.9675,name:'新竹市'},zhubei:{lat:24.8387,lon:121.0043,name:'竹北市'},taipei:{lat:25.033,lon:121.5654,name:'台北市'},taichung:{lat:24.1477,lon:120.6736,name:'台中市'}};
function readWeatherPrefs(){try{const p=JSON.parse(localStorage.getItem(WX_PREF)||'{}');return {gps:p.gps===true,city:WX_CITIES[p.city]?p.city:'hsinchu',minutes:[30,60,120].includes(Number(p.minutes))?Number(p.minutes):60}}catch{return {gps:false,city:'hsinchu',minutes:60}}}
let weatherPrefs=readWeatherPrefs(),weatherInfo=null,weatherBusy=false,weatherError='';
// Keep the last successful result across PWA restarts; stale data is shown while refreshing.
try{const saved=JSON.parse(localStorage.getItem('sw-weather-last')||'null');if(saved&&saved.prefKey===`${weatherPrefs.gps?'gps':'city'}:${weatherPrefs.city}`&&Date.now()-saved.fetched<24*3600000)weatherInfo=saved}catch{}
const weatherCodes={0:'晴朗',1:'大致晴朗',2:'局部多雲',3:'陰天',45:'有霧',48:'有霧',51:'毛毛雨',53:'毛毛雨',55:'毛毛雨',61:'小雨',63:'下雨',65:'大雨',80:'陣雨',81:'陣雨',82:'強陣雨',95:'雷雨'};
function weatherMarkup(){if(!weatherInfo)return `<div class="weather-card"><div><strong>今日天氣</strong><p class="muted">${weatherBusy?'正在查詢天氣…':'尚未取得天氣資訊'}</p></div></div>${weatherError?`<p class="notice">${esc(weatherError)}</p>`:''}`;
 const w=weatherInfo;return `<div class="weather-card"><div><span class="muted">${esc(w.place)} · ${esc(w.time)}</span><div class="weather-main"><strong>${Math.round(w.temp)}°C</strong><span>${esc(weatherCodes[w.code]||'天氣資訊')} · 體感 ${Math.round(w.feels)}°C</span></div><p class="muted">今日 ${Math.round(w.low)}–${Math.round(w.high)}°C · 降雨機率最高 ${Math.round(w.rain)}%</p></div></div>${weatherError?`<p class="notice">${esc(weatherError)}</p>`:''}`}
function weatherSettingsHTML(){return `<div class="section-head"><h2>天氣與定位</h2></div><div class="card stack"><label class="weather-toggle-row"><span><strong>使用目前位置</strong><small class="muted">開啟後自動查詢所在地天氣</small></span><input type="checkbox" id="weatherGpsToggle" role="switch" ${weatherPrefs.gps?'checked':''}></label><label>固定天氣地點<select id="weatherCity" ${weatherPrefs.gps?'disabled':''}>${Object.entries(WX_CITIES).map(([key,v])=>`<option value="${key}" ${weatherPrefs.city===key?'selected':''}>${v.name}</option>`).join('')}</select></label><label>自動更新間隔<select id="weatherInterval">${[30,60,120].map(n=>`<option value="${n}" ${weatherPrefs.minutes===n?'selected':''}>每 ${n===60?'1 小時':n===120?'2 小時':n+' 分鐘'}</option>`).join('')}</select></label><p class="notice">開啟 App、返回前景或持續使用時，會在資料過期後自動更新。iPhone 不保證背景持續更新；定位權限由系統管理。定位失敗時使用固定城市。</p></div>`}
function weatherFresh(){return weatherInfo&&weatherInfo.prefKey===`${weatherPrefs.gps?'gps':'city'}:${weatherPrefs.city}`&&Date.now()-weatherInfo.fetched<weatherPrefs.minutes*60000}
async function getWeather(force=false){if(weatherBusy||(!force&&weatherFresh()))return;weatherBusy=true;weatherError='';try{
 let city=WX_CITIES[weatherPrefs.city],lat=city.lat,lon=city.lon,place=city.name;
 if(weatherPrefs.gps){try{const last=JSON.parse(localStorage.getItem('sw-last-location')||'null');if(last&&Date.now()-last.at<24*3600000&&Number.isFinite(last.lat)&&Number.isFinite(last.lon)){lat=last.lat;lon=last.lon;place='目前位置（上次定位）'}else{if(!navigator.geolocation)throw Error('瀏覽器不支援定位');const pos=await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{timeout:4500,maximumAge:900000,enableHighAccuracy:false}));lat=pos.coords.latitude;lon=pos.coords.longitude;place='目前位置';localStorage.setItem('sw-last-location',JSON.stringify({lat,lon,at:Date.now()}))}}catch(err){place=city.name+'（定位未成功）';weatherError='無法取得目前位置，已改用'+city.name+'天氣。可在 iPhone 設定中檢查定位權限。'}}
 const url=`https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&current=temperature_2m,apparent_temperature,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=1`;
 const controller=new AbortController();const timeoutId=setTimeout(()=>controller.abort(),7000);let response;try{response=await fetch(url,{cache:'no-store',signal:controller.signal})}finally{clearTimeout(timeoutId)}if(!response.ok)throw Error('天氣服務暫時無法使用');const j=await response.json();if(!j.current||!j.daily)throw Error('天氣資料不完整');
 weatherInfo={place,temp:j.current.temperature_2m,feels:j.current.apparent_temperature,code:j.current.weather_code,high:j.daily.temperature_2m_max[0],low:j.daily.temperature_2m_min[0],rain:j.daily.precipitation_probability_max[0]??0,time:j.current.time.replace('T',' '),fetched:Date.now(),prefKey:`${weatherPrefs.gps?'gps':'city'}:${weatherPrefs.city}`};
 sessionStorage.setItem('sw-weather',JSON.stringify(weatherInfo));try{localStorage.setItem('sw-weather-last',JSON.stringify(weatherInfo))}catch{}
 }catch(err){weatherError=weatherInfo?'目前顯示上次天氣資料，暫時無法更新。':'無法更新天氣：'+(err.name==='AbortError'?'連線逾時':err.message)}finally{weatherBusy=false;if(page==='home'){const panel=document.querySelector('#weatherPanel');if(panel)panel.innerHTML=weatherMarkup()}else if(page==='outfits')render()}}
function saveWeatherPrefs(){if(!weatherPrefs.gps)localStorage.removeItem('sw-last-location');localStorage.setItem(WX_PREF,JSON.stringify(weatherPrefs));weatherInfo=null;weatherError='';try{const saved=JSON.parse(localStorage.getItem('sw-weather-last')||'null');if(saved&&saved.prefKey===`${weatherPrefs.gps?'gps':'city'}:${weatherPrefs.city}`&&Date.now()-saved.fetched<24*3600000)weatherInfo=saved}catch{}getWeather(true)}
setInterval(()=>{if(!document.hidden)getWeather()},60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)getWeather()});
window.addEventListener('focus',()=>getWeather());
function outfitVisual(o){const chosen=o.ids.map(id=>items.find(x=>x.id===id)).filter(Boolean);
 // Outfit board: actual uploaded photos where available, otherwise clearly labelled sketches. Not virtual try-on.
 const order={'上衣':1,'洋裝':1,'外套':2,'褲裝':3,'裙裝':3,'襪子／褲襪':4,'鞋子':5,'帽子':6,'其他配件':7,'飾品':7};chosen.sort((a,b)=>(order[a.category]||9)-(order[b.category]||9));
 return `<div class="outfit-board" aria-label="搭配單品視覺預覽">${chosen.map(x=>`<div class="outfit-piece"><img src="${visual(x)}" alt="${esc(x.name)}"><span>${esc(x.name)}</span>${!x.photo?'<small>示意圖</small>':''}</div>`).join('')}</div>`;
}
function outfitHTML(o){return `<article class="card outfit"><span class="pill">${esc(o.label)}</span>${outfitVisual(o)}<ul>${o.ids.map(id=>`<li>${esc(items.find(x=>x.id===id)?.name||id)}</li>`).join('')}</ul><p class="muted">${esc(o.why)}</p><button class="small-btn" data-record="${esc(o.ids.join(','))}">記錄今天穿這套</button></article>`}
function itemCard(x){return `<article class="card item-card" data-open-item="${esc(x.id)}" role="button" tabindex="0" aria-label="編輯 ${esc(x.name)}"><div class="item-img ${x.photo?'':'placeholder'}${x.photoCutout?' is-cutout':''}"><img class="item-img" src="${visual(x)}" alt="${esc(x.name)}${x.photo?'':'（示意圖）'}"></div><h3>${esc(x.name)}</h3><div class="row"><span class="pill">${esc(x.category)}</span>${x.status==='wishlist'?'<span class="pill">考慮購買</span>':''}</div><p class="muted">${esc(x.color||'未分類')} · ${esc(x.style||'未設定')}</p></article>`}
function render(){document.querySelectorAll('.bottom button').forEach(b=>b.classList.toggle('active',b.dataset.page===page));const app=$('#app');const today=new Date().toLocaleDateString('zh-TW',{year:'numeric',month:'long',day:'numeric',weekday:'long'});const count=owned().length;let html='';
if(page==='home'){html=`<div class="hero"><div class="muted">${esc(today)}</div><h2>今天想穿什麼？</h2><p>從你已擁有的衣物，挑出適合自己的日常穿搭。</p><div id="weatherPanel">${weatherMarkup()}</div><p class="weather-help">天氣會自動更新，可至「設定」調整位置與更新頻率。</p><button data-page="outfits">看看今日推薦</button> <button class="secondary" data-page="studio">自由搭配工作室</button></div><div class="stats"><div class="card stat"><strong>${count}</strong><span class="muted">已擁有</span></div><div class="card stat"><strong>${items.length-count}</strong><span class="muted">購物候選</span></div><div class="card stat"><strong>${outfits().length}</strong><span class="muted">搭配提案</span></div></div><div class="section-head"><h2>今日穿搭靈感</h2></div><p class="muted">使用衣櫃照片排列成搭配預覽；無照片的衣物以示意圖呈現，尚非 AI 真人試穿效果。</p><div class="stack">${outfits().slice(0,1).map(outfitHTML).join('')||'<p class="empty">衣櫃單品不足，請先新增衣物。</p>'}</div>`}
if(page==='closet'){let cats=['全部',...new Set(items.map(x=>x.category))];let shown=items.filter(x=>(filter==='全部'||x.category===filter)&&(showWishlist||x.status==='owned'));html=`<div class="section-head"><h2 class="closet-title">我的衣櫃 <span class="closet-total">· ${shown.length} 件</span></h2><div class="closet-actions"><button class="secondary" data-batch-open>匯入</button><button data-add>＋ 新增</button></div></div><div class="row"><label class="wishlist-toggle"><input type="checkbox" id="wishlistToggle" ${showWishlist?'checked':''}><span>顯示購物候選</span></label></div><div class="chips">${cats.map(c=>`<button class="chip ${filter===c?'active':''}" data-filter="${esc(c)}">${esc(c)}</button>`).join('')}</div><div class="grid">${shown.map(itemCard).join('')}</div>${shown.length?'':'<p class="empty">此分類目前沒有單品</p>'}`}
if(page==='outfits'){html=`<div class="section-head"><h2>三種穿搭提案</h2><button data-page="studio">自由搭配工作室</button></div><p class="muted">規則式推薦：只使用已擁有的衣物，並考慮必要配件。</p><label>穿著場合<select id="occasionSelect">${outfitOccasions.map(o=>`<option value="${o}" ${currentOccasion()===o?'selected':''}>${o}</option>`).join('')}</select></label><label>季節備援（未取得天氣時使用）<select id="seasonSelect"><option value="warm" ${localStorage.getItem('sw-season')==='warm'?'selected':''}>溫暖季節</option><option value="cool" ${localStorage.getItem('sw-season')!=='warm'?'selected':''}>涼爽季節</option></select></label><div class="stack">${outfits().map(outfitHTML).join('')||'<p class="empty">可用衣物不足，無法產生搭配。</p>'}</div><p class="notice">v0.1 為初步規則，並非 AI 分析；不會判斷照片中的衣服是否真正遮住腋下，請在新增單品時於備註標示。</p>`}
if(page==='studio'){html=studioHTML()}
if(page==='history'){html=`<div class="section-head"><h2>穿搭紀錄</h2></div><div id="historyList" class="stack"><p class="muted">正在讀取紀錄…</p></div>`}
if(page==='settings'){html=`${profileHTML()}<div class="section-head"><h2>應用程式設定</h2></div>${weatherSettingsHTML()}<div class="section-head"><h2>資料管理與備份</h2></div><div class="card stack"><button id="exportBtn">匯出完整 JSON 備份（含照片與個人設定）</button><button class="secondary" id="importBtn">匯入 JSON 備份</button><p class="notice">匯入會覆蓋目前所有衣物及穿搭紀錄，請先匯出備份。資料只儲存在此瀏覽器，清除網站資料可能造成遺失；不同裝置不會自動同步。</p></div>`}

app.innerHTML=html;if(page==='history')renderHistory();if(page==='studio')setupStudioCanvas()}
async function renderHistory(){let rows=(await all('history')).sort((a,b)=>b.date.localeCompare(a.date));const el=$('#historyList');if(!el)return;el.innerHTML=rows.length?rows.map(x=>`<div class="card"><strong>${esc(x.date)}</strong><ul>${x.names.map(n=>`<li>${esc(n)}</li>`).join('')}</ul><button class="small-btn danger" data-delrecord="${esc(x.id)}">刪除紀錄</button></div>`).join(''):'<p class="empty">還沒有穿搭紀錄。從「推薦」頁面選擇一套開始吧！</p>'}
function editor(id){let x=items.find(v=>v.id===id),f=$('#itemForm');f.reset();for(let key of ['id','name','category','color','style','season','status','notes'])if(x&&f.elements[key])f.elements[key].value=x[key]||'';f.elements.warmth.value=String(x?.warmth||2);for(const el of f.querySelectorAll('[name=occasions]'))el.checked=!x?.occasions?.length||x.occasions.includes(el.value);$('#editorTitle').textContent=x?'編輯單品':'新增單品';$('#photoPreview').hidden=!x?.photo;$('#photoPreview').src=x?.photo||'';renderEditorPhotoTools(x);$('#editorDelete').hidden=!x;$('#editor').showModal()}
async function compressPhoto(file){if(!file)return null;if(!file.type.startsWith('image/'))throw Error('請選擇圖片檔');if(file.size>15*1024*1024)throw Error('圖片請小於 15MB');let bitmap=await createImageBitmap(file);let scale=Math.min(1,1000/Math.max(bitmap.width,bitmap.height));let c=document.createElement('canvas');c.width=Math.max(1,Math.round(bitmap.width*scale));c.height=Math.max(1,Math.round(bitmap.height*scale));c.getContext('2d').drawImage(bitmap,0,0,c.width,c.height);bitmap.close();return c.toDataURL('image/jpeg',.78)}
$('#itemForm').addEventListener('submit',async e=>{e.preventDefault();const f=e.currentTarget,fd=new FormData(f),id=String(fd.get('id')||uid()),old=items.find(x=>x.id===id);let data={...old,id};for(let k of ['name','category','color','style','season','status','notes'])data[k]=String(fd.get(k)||'').trim();data.warmth=Number(fd.get('warmth')||2);data.occasions=fd.getAll('occasions').map(String);if(!data.name)return;try{let file=$('#photoInput').files[0];if(file){data.photo=await compressPhoto(file);data.photoOriginal=data.photo;data.photoCutout=false;}await put(STORE,data);$('#editor').close();await load()}catch(err){alert('儲存失敗：'+err.message+'。可能是瀏覽器儲存空間不足。')}});
$('#cancelEditor').onclick=()=>$('#editor').close();$('#photoInput').onchange=async e=>{let f=e.target.files[0];if(!f)return;try{$('#photoPreview').src=await compressPhoto(f);$('#photoPreview').hidden=false}catch(err){alert(err.message)}};
$('#app').addEventListener('click',async e=>{let b=e.target.closest('button');if(!b){const card=e.target.closest('[data-open-item]');if(card)editor(card.dataset.openItem);return}if(b.dataset.page){page=b.dataset.page;render()}if('add'in b.dataset)editor();if('orderOpen'in b.dataset)openOrderImporter();if('batchOpen'in b.dataset)openBatchImporter();if(b.dataset.edit)editor(b.dataset.edit);if(b.dataset.filter){filter=b.dataset.filter;render()}if(b.dataset.delete&&confirm('確定刪除這件衣物？')){await del(STORE,b.dataset.delete);await load()}if(b.dataset.record){let ids=b.dataset.record.split(',');let date=new Date().toLocaleDateString('sv-SE');await put('history',{id:uid(),date,ids,names:ids.map(id=>items.find(x=>x.id===id)?.name||id)});localStorage.setItem('sw-recent-outfit-ids',JSON.stringify(ids));alert('已記錄今天的穿搭！')}if(b.dataset.delrecord&&confirm('刪除這筆紀錄？')){await del('history',b.dataset.delrecord);renderHistory()}if(b.dataset.aiCutout){await aiCutoutItem(b.dataset.aiCutout)}if(b.dataset.cutout){await cutoutItem(b.dataset.cutout)}if(b.dataset.restore){await restoreItem(b.dataset.restore)}if(b.dataset.studioAdd){studioAdd(b.dataset.studioAdd)}if(b.dataset.studioSelect){studioActive=b.dataset.studioSelect;render()}if(b.dataset.studioRemove){studioRemove(b.dataset.studioRemove)}if(b.id==='studioSave')await saveStudioOutfit();if(b.id==='studioClear'&&confirm('清空目前疊加的衣物？')){studioLayers=[];studioActive=null;saveStudioDraft();render()}if(b.id==='studioAvatarClear'&&confirm('移除本機全身照片？')){studioAvatar=null;await del('studio','avatar');render()}if(b.id==='profileEditBtn'){profileEditing=!profileEditing;render()}if(b.id==='profileAdjustPhoto'){if(profile.photo)openPortraitEditor(profile.photoOriginal||profile.photo);else $('#portraitFileInput').click()}if(b.id==='exportBtn')await exportData();if(b.id==='importBtn')$('#importFile').click()});
$('#app').addEventListener('change',e=>{if(e.target.dataset.otherToggle){const input=$('#profileForm')?.querySelector(`[data-other-input="${e.target.dataset.otherToggle}"]`);if(input){input.disabled=!e.target.checked;if(e.target.checked)input.focus()}return}if(e.target.id==='profilePhotoInput'){profilePhotoFile(e.target.files[0]);return}if(e.target.id==='wishlistToggle'){showWishlist=e.target.checked;render()}if(e.target.id==='studioCategory'){studioCategory=e.target.value;render()}if(e.target.id==='studioAvatarFile'){setStudioAvatar(e.target.files[0])}if(e.target.id==='seasonSelect'){localStorage.setItem('sw-season',e.target.value);render()}if(e.target.id==='occasionSelect'){localStorage.setItem('sw-outfit-occasion',e.target.value);render()}if(e.target.id==='weatherGpsToggle'){weatherPrefs.gps=e.target.checked;saveWeatherPrefs();render()}if(e.target.id==='weatherCity'){weatherPrefs.city=e.target.value;saveWeatherPrefs()}if(e.target.id==='weatherInterval'){weatherPrefs.minutes=Number(e.target.value);saveWeatherPrefs()}});document.querySelector('.bottom').addEventListener('click',e=>{let b=e.target.closest('[data-page]');if(b){page=b.dataset.page;render()}});
async function exportData(){let data={format:'smart-wardrobe-v0.1',exportedAt:new Date().toISOString(),items:await all(STORE),history:await all('history'),studio:await all('studio')};let blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='smart-wardrobe-backup-'+new Date().toLocaleDateString('sv-SE')+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)}
$('#app').addEventListener('submit',async e=>{if(e.target.id!=='profileForm')return;e.preventDefault();const form=e.target,next=readProfileForm(form);for(const k of ['height','weight','waist']){if(next[k]&&(!Number.isFinite(Number(next[k]))||Number(next[k])<=0)){alert('請輸入正確的身高、體重與腰圍');return}}for(const k of ['styles','restrictions','preferences']){if(next[k].some(x=>x.length>60)){alert('自訂選項請勿超過 60 字');return}}try{profile=next;await saveProfile();profileEditing=false;render()}catch(err){alert('儲存失敗：'+err.message)}});
$('#importFile').addEventListener('change',async e=>{let file=e.target.files[0];if(!file)return;try{let data=JSON.parse(await file.text());if(data.format!=='smart-wardrobe-v0.1'||!Array.isArray(data.items)||!Array.isArray(data.history)||data.items.some(x=>!x||typeof x.id!=='string'||typeof x.name!=='string')||data.history.some(x=>!x||typeof x.id!=='string'))throw Error('備份格式不正確');if(!confirm('匯入將覆蓋現有衣櫃與紀錄，確定繼續？'))return;await new Promise((res,rej)=>{let t=db.transaction([STORE,'history'],'readwrite');t.objectStore(STORE).clear();t.objectStore('history').clear();data.items.forEach(x=>t.objectStore(STORE).put(x));data.history.forEach(x=>t.objectStore('history').put(x));t.oncomplete=res;t.onerror=()=>rej(t.error)});if(Array.isArray(data.studio)){await new Promise((res,rej)=>{const t=db.transaction('studio','readwrite'),st=t.objectStore('studio');st.clear();data.studio.forEach(x=>{if(x&&typeof x.id==='string')st.put(x)});t.oncomplete=res;t.onerror=()=>rej(t.error)});studioAvatar=(await all('studio')).find(x=>x.id==='avatar')?.photo||null;profile=readProfile((await all('studio')).find(x=>x.id==='profile'));}await load();alert('匯入完成')}catch(err){alert('匯入失敗：'+err.message)}finally{e.target.value=''}});
(async()=>{try{db=await openDB();let seeded=localStorage.getItem('sw-seeded');if(!seeded){if(!(await all(STORE)).length){for(let x of starter)await put(STORE,x)}localStorage.setItem('sw-seeded','1')}const studioRecords=await all('studio');studioAvatar=studioRecords.find(x=>x.id==='avatar')?.photo||null;profile=readProfile(studioRecords.find(x=>x.id==='profile'));try{studioLayers=JSON.parse(localStorage.getItem('sw-studio-layers')||'[]')}catch{studioLayers=[]}try{const old=JSON.parse(sessionStorage.getItem('sw-weather')||'null');if(old&&Date.now()-old.fetched<24*3600000&&old.prefKey===`${weatherPrefs.gps?'gps':'city'}:${weatherPrefs.city}`)weatherInfo=old}catch{}await load();getWeather();if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{})}catch(err){$('#app').innerHTML='<div class="card">無法啟動本機資料庫。請使用一般瀏覽模式，並確認瀏覽器允許網站儲存資料。</div>';console.error(err)}})();


// v0.2.1: 本機真人照片 + 可移動、縮放的衣物照片圖層。
function saveStudioDraft(){localStorage.setItem('sw-studio-layers',JSON.stringify(studioLayers))}
function studioHTML(){
 const choices=owned().filter(x=>x.category===studioCategory);
 const current=studioLayers.find(x=>x.key===studioActive);
 return `<div class="section-head"><h2>我的穿搭工作室</h2><span class="pill">v0.2.2</span></div>
 <p class="muted">以你的全身照作為底圖，手動移動衣物圖層。沒有照片的單品會顯示分類示意圖，並非實際試穿。</p>
 <div class="studio-layout"><section class="card"><div class="section-head"><h2>我的全身照</h2></div>
 <label class="studio-upload">上傳／更換照片<input type="file" id="studioAvatarFile" accept="image/*"></label>
 <div id="studioStage" class="studio-stage">${studioAvatar?`<img class="studio-avatar" src="${studioAvatar}" alt="我的全身照片" draggable="false">`:'<div class="studio-empty">請先上傳正面全身照<br><small>照片只保存在這個瀏覽器</small></div>'}
 ${studioLayers.map((l,i)=>{let it=items.find(x=>x.id===l.id);return it?`<img class="studio-layer ${studioActive===l.key?'selected':''}" data-layer="${esc(l.key)}" src="${visual(it)}" alt="${esc(it.name)}" draggable="false" style="left:${l.x}%;top:${l.y}%;width:${l.w}%;z-index:${i+2}">`:''}).join('')}</div>
 <p class="notice">點選衣物圖層後拖曳移動；下方滑桿調整大小。無照片單品以示意圖顯示；純色去背可在衣櫃單品卡片操作。</p>
 ${current?`<div class="studio-controls"><strong>正在調整：${esc(items.find(x=>x.id===current.id)?.name||'衣物')}</strong><label>圖片寬度 <input id="studioSize" type="range" min="12" max="115" value="${current.w}"></label><button class="secondary small-btn" data-studio-remove="${esc(current.key)}">移除此圖層</button></div>`:''}
 <div class="row"><button id="studioSave">儲存這套穿搭</button><button class="secondary" id="studioClear">清空衣物</button><button class="secondary" id="studioAvatarClear">移除照片</button></div></section>
 <section class="card"><h2>點選衣櫃搭配</h2><label>衣物分類<select id="studioCategory">${studioCategories.map(c=>`<option ${c===studioCategory?'selected':''}>${esc(c)}</option>`).join('')}</select></label>
 <div class="studio-items">${choices.map(x=>`<button class="studio-item" data-studio-add="${esc(x.id)}"><span><img src="${visual(x)}" alt=""></span><small>${esc(x.name)}</small></button>`).join('')||'<p class="muted">此分類尚無已擁有衣物。</p>'}</div>
 <p class="notice">只顯示「已擁有」單品；考慮購買的衣服不會混入。</p>
 <h3>目前搭配（可單件移除）</h3><div class="stack">${studioLayers.map(l=>`<div class="studio-selected-row"><button class="secondary" data-studio-select="${esc(l.key)}">${esc(items.find(x=>x.id===l.id)?.name||'已移除的衣物')} · 調整</button><button class="danger small-btn" data-studio-remove="${esc(l.key)}" aria-label="移除此件衣物">✕ 移除</button></div>`).join('')||'<p class="muted">還沒有選擇衣物。</p>'}</div>
 ${studioLayers.some(l=>l.id==='SW-P003')&&!studioLayers.some(l=>l.id==='SW-A001')?'<p class="notice">提醒：灰黑寬版牛仔褲需要搭配米白色編織皮帶。</p>':''}
 <p class="notice">提醒：無袖、掛脖或大挖袖單品，請自行搭配能遮住腋下的內搭或外套。此版本無法從照片自動判斷遮蔽效果。</p></section></div>`
}
function studioRemove(key){studioLayers=studioLayers.filter(x=>x.key!==key);studioActive=studioLayers.at(-1)?.key||null;saveStudioDraft();render()}
function studioAdd(id){const it=items.find(x=>x.id===id&&x.status==='owned');if(!it)return;const key=uid();studioLayers.push({key,id,x:30,y:25,w:42});studioActive=key;saveStudioDraft();render()}
async function setStudioAvatar(file){if(!file)return;try{const photo=await compressPhoto(file);await put('studio',{id:'avatar',photo});studioAvatar=photo;render()}catch(err){alert('照片儲存失敗：'+err.message)}}
function setupStudioCanvas(){const stage=$('#studioStage');if(!stage)return;const slider=$('#studioSize');if(slider)slider.oninput=e=>{let l=studioLayers.find(x=>x.key===studioActive);if(l){l.w=Number(e.target.value);saveStudioDraft();const el=Array.from(stage.querySelectorAll('[data-layer]')).find(n=>n.dataset.layer===l.key);if(el)el.style.width=l.w+'%'}};
 let dragging=null;stage.addEventListener('pointerdown',e=>{const el=e.target.closest('[data-layer]');if(!el)return;const l=studioLayers.find(x=>x.key===el.dataset.layer);if(!l)return;studioActive=l.key;dragging={key:l.key,px:e.clientX,py:e.clientY,x:l.x,y:l.y};el.classList.add('selected');stage.querySelectorAll('[data-layer]').forEach(n=>{if(n!==el)n.classList.remove('selected')});stage.setPointerCapture(e.pointerId);const c=$('.studio-controls');if(c){c.querySelector('strong').textContent='正在調整：'+(items.find(x=>x.id===l.id)?.name||'衣物');c.querySelector('#studioSize').value=l.w;c.querySelector('[data-studio-remove]').dataset.studioRemove=l.key}else{dragging=null;render()}});
 stage.addEventListener('pointermove',e=>{if(!dragging)return;const l=studioLayers.find(x=>x.key===dragging.key);if(!l)return;const r=stage.getBoundingClientRect();l.x=Math.max(-40,Math.min(100,dragging.x+(e.clientX-dragging.px)/r.width*100));l.y=Math.max(-40,Math.min(100,dragging.y+(e.clientY-dragging.py)/r.height*100));const el=Array.from(stage.querySelectorAll('[data-layer]')).find(n=>n.dataset.layer===l.key);if(el){el.style.left=l.x+'%';el.style.top=l.y+'%'}});
 const stop=()=>{if(dragging){dragging=null;saveStudioDraft()}};stage.addEventListener('pointerup',stop);stage.addEventListener('pointercancel',stop)
}
async function saveStudioOutfit(){const ids=[...new Set(studioLayers.map(x=>x.id).filter(id=>items.some(x=>x.id===id&&x.status==='owned')))];if(!ids.length){alert('請先選擇衣物。');return}const date=new Date().toLocaleDateString('sv-SE');try{await put('history',{id:uid(),date,ids,names:ids.map(id=>items.find(x=>x.id===id)?.name||id),source:'studio'});alert('已將這套穿搭儲存至穿搭紀錄！')}catch(err){alert('儲存失敗：'+err.message)}}

async function cutoutItem(id){
 const x=items.find(v=>v.id===id);if(!x?.photo)return;
 const toleranceRaw=prompt('去背容差（0–100）：數值越高，移除背景越多；建議先試 30。若衣服也被去除，請調低數值。',String(x.cutoutTolerance??30));
 if(toleranceRaw===null)return;const tolerance=Number(toleranceRaw);if(!Number.isFinite(tolerance)||tolerance<0||tolerance>100){alert('請輸入 0 到 100 的數值。');return}
 const featherRaw=prompt('邊緣柔化（0–40）：建議 12；數值越高，邊緣越柔和。',String(x.cutoutFeather??12));
 if(featherRaw===null)return;const feather=Number(featherRaw);if(!Number.isFinite(feather)||feather<0||feather>40){alert('請輸入 0 到 40 的數值。');return}
 try{const original=x.photoOriginal||x.photo;const photo=await removePlainBackground(original,tolerance,feather);await put(STORE,{...x,photo,photoOriginal:original,photoCutout:true,cutoutTolerance:tolerance,cutoutFeather:feather});await load();alert('去背已套用。請檢查衣服邊緣；如果有缺損，可點「調整去背」降低容差，或還原原圖。')}catch(e){alert('去背失敗：'+e.message)}
}
async function restoreItem(id){const x=items.find(v=>v.id===id);if(!x?.photoOriginal)return;await put(STORE,{...x,photo:x.photoOriginal,photoCutout:false});await load()}

// v0.2.4: Experimental client-side semantic background removal. No photos are
// uploaded to our own server. The first use downloads third-party model files.
// The preview is never committed until the user explicitly confirms.
async function aiCutoutItem(id){
 const item=items.find(x=>x.id===id);if(!item?.photo)return;
 const original=item.photoOriginal||item.photo;
 const dlg=document.createElement('dialog');dlg.className='ai-preview-dialog';
 dlg.innerHTML=`<div class="ai-preview-inner"><h2>AI 智慧去背（測試版）</h2><p class="muted">首次執行需下載模型，可能花費一些時間。照片在此瀏覽器處理；模型檔案由第三方提供。複雜背景或多件衣服重疊時仍可能失敗。</p><p id="aiStatus" role="status">正在準備模型…</p><div class="ai-compare"><figure><img src="${original}" alt="原始照片"><figcaption>原始照片</figcaption></figure><figure><div class="ai-checker"><img id="aiResult" alt="AI 去背預覽" hidden></div><figcaption>去背預覽</figcaption></figure></div><div class="actions"><button type="button" id="aiCancel" class="secondary">取消</button><button type="button" id="aiApply" disabled>確認套用</button></div></div>`;
 document.body.append(dlg);dlg.showModal();
 let alive=true,result=null;
 const cancel=()=>{alive=false;dlg.close();dlg.remove()};
 dlg.querySelector('#aiCancel').onclick=cancel;
 dlg.addEventListener('cancel',e=>{e.preventDefault();cancel()});
 dlg.querySelector('#aiApply').onclick=async()=>{
  if(!result||!alive)return;
  try{await put(STORE,{...item,photo:result,photoOriginal:original,photoCutout:true,cutoutMethod:'ai'});cancel();await load()}
  catch(err){dlg.querySelector('#aiStatus').textContent='儲存失敗：'+err.message}
 };
 try{
  // Lazy-load only on demand to keep the wardrobe lightweight.
  const module=await import('https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.7.0/+esm');
  if(!alive)return;
  const removeBackground=module.removeBackground||module.default;
  if(typeof removeBackground!=='function')throw Error('模型程式載入不完整');
  dlg.querySelector('#aiStatus').textContent='正在辨識衣物，請保持此頁開啟…';
  const blob=await removeBackground(original,{progress:(key,current,total)=>{
   if(alive&&total>0)dlg.querySelector('#aiStatus').textContent=`模型載入中：${Math.round(current/total*100)}%`;
  }});
  if(!alive)return;
  if(!(blob instanceof Blob))throw Error('AI 模型未產生有效圖片');
  result=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('圖片轉換失敗'));reader.readAsDataURL(blob)});
  if(!alive)return;
  dlg.querySelector('#aiResult').src=result;dlg.querySelector('#aiResult').hidden=false;
  dlg.querySelector('#aiApply').disabled=false;
  dlg.querySelector('#aiStatus').textContent='完成。請確認主要衣物與邊緣是否完整，再決定是否套用。';
 }catch(err){if(alive)dlg.querySelector('#aiStatus').textContent='AI 去背無法完成：'+err.message+'。可取消並使用原本的去背設定，或換素色背景拍攝。'}
}


// v0.3.4 訂單截圖匯入：OCR 只在使用者操作時下載至瀏覽器執行；不連接購物帳號。
const orderBrands=['UNIQLO','GU','其他'];
function orderCategory(name){if(/購物袋|Shopping Bag|洗沐|洗髮|贈品|試用品/.test(name))return '排除';if(/內褲|內衣|胸罩|BRA|AIRism.*內褲/.test(name))return '排除';if(/襪|褲襪/.test(name))return '襪子／褲襪';if(/腰帶|皮帶/.test(name))return '其他配件';if(/外套|夾克|大衣|罩衫/.test(name))return '外套';if(/連身裙|洋裝/.test(name))return '洋裝';if(/裙/.test(name))return '裙裝';if(/褲|牛仔/.test(name))return '褲裝';if(/鞋/.test(name))return '鞋子';if(/帽/.test(name))return '帽子';return '上衣'}
function normalizeOrderText(text){return String(text||'').replace(/\r/g,'').replace(/[：﹕]/g,':').replace(/[（]/g,'(').replace(/[）]/g,')').replace(/\u00a0/g,' ')}
function orderClean(line){return line.replace(/(?<=[\p{Script=Han}])\s+(?=[\p{Script=Han}])/gu,'').replace(/\s+/g,' ').trim()}
function orderNameCandidate(line){
 let t=orderClean(line).replace(/^[^\p{Script=Han}A-Za-z]+/u,'').replace(/^(?:女裝|男裝|童裝)\s*/,'').trim();
 t=t.replace(/(?:\s*(?:MN|UL|CL\+E)\s*)?\b\d{6}\b.*$/i,'').replace(/\s*[\[【][^\]】]*$/,'').replace(/\s+(?:UL|CL\+E|MN)$/i,'').trim();
 if(/^(?:商品|訂單|顏色|尺寸|購物|總金額|新竹|台南|新光|遠東|南紡|訂單編號|商品詳情|贈品|NT\$|NTS|時間|商品圖片)/.test(t))return '';
 const hasGarment=/(?:上衣|外套|連帽|拉鍊|腰帶|皮帶|襪|牛仔|襯衫|連身裙|洋裝|短裙|長裙|褲|T恤|針織|內褲|內衣|背心|帽|鞋|罩衫|大衣|夾克|毛衣|開襟|AIRism|Fine gauge|Shopping Bag|洗沐組|洗髮)/i.test(t);
 if(!hasGarment||t.length<3||t.length>90)return '';
 return t.replace(/[\s|=—]+$/,'').trim();
}
function parseOrderText(text,brand='GU'){
 const lines=normalizeOrderText(text).split('\n').map(orderClean).filter(Boolean),found=[];
 let current=null,orderId='',date='';
 const commit=()=>{if(current&&current.name){current.category=orderCategory(current.name);current.include=current.category!=='排除';found.push(current)}current=null};
 const setSku=(x,str)=>{let m=str.match(/\b(\d{6})\b/);if(m)x.sku=m[1]};
 const setColorSize=(x,str)=>{let t=str.replace(/^.*?(?:顏色|色)\s*:/,'').replace(/^[\s\/=\-]+/,'').trim();let size=t.match(/\b(ONE\s*SIZE|XXS|XXL|XS|XL|S|M|L)\b/i);if(size){x.size=size[1].toUpperCase().replace(/\s+/g,' ');t=t.replace(size[0],'').trim()}let color=t.match(/(?:\b\d{2}\s*)?\b(NATURAL|NAVY|BLUE|BLACK|WHITE|DARK\s*GRAY|GRAY|GREY|BEIGE|PINK|GREEN|BROWN|OTHER|RED|YELLOW|OLIVE|PURPLE)\b/i);if(color)x.color=color[0].trim().toUpperCase()};
 for(let i=0;i<lines.length;i++){
  const line=lines[i];if(/^商品詳情$/.test(line)){commit();orderId='';date='';continue}let m=line.match(/訂單\s*編號\s*:?\s*(\d{7,15})/);if(m){commit();orderId=m[1];date='';continue}
  m=line.match(/(20\d\d)[-/.](\d\d)[-/.](\d\d)/);if(m){date=`${m[1]}-${m[2]}-${m[3]}`;if(current)current.date=date}
  const name=orderNameCandidate(line);
  if(name){commit();current={name,brand,orderId,date,color:'',size:'',sku:'',price:null,quantity:1,category:'上衣',photo:null,include:true};setSku(current,line);continue}
  if(!current)continue;
  if(/(?:訂單總金額|訂單\s*總\s*金額)/.test(line)){commit();continue}
  if(/(?:^|\s)顏色\s*:/.test(line)){setColorSize(current,line);continue}
  if(/(?:^|\s)尺寸\s*:/.test(line)){let v=line.split(':').slice(1).join(':').match(/\b(ONE\s*SIZE|XXS|XXL|XS|XL|S|M|L)\b/i);if(v)current.size=v[1].toUpperCase();continue}
  if(/^NT\s*\$\s*[\d,]+/i.test(line)){current.price=Number(line.replace(/[^\d]/g,''))||null;continue}
  if(/^[xX×]\s*\d+/.test(line)){current.quantity=Number(line.match(/\d+/)?.[0]||1);continue}
  if(/\b\d{6}\b/.test(line)){setSku(current,line);setColorSize(current,line);continue}
  if(/\b(?:NATURAL|NAVY|BLUE|BLACK|WHITE|GRAY|GREY|BEIGE|PINK|GREEN|BROWN|OTHER)\b/i.test(line)){setColorSize(current,line);continue}
  if(!current.sku&&/^(?:MN|UL|CL\+E)?\s*\d{6}$/.test(line))setSku(current,line);
 }
 commit();return found;
}
const SMART_WARDROBE_WORKER="https://smart-wardrobe-ai.lily0828x98.workers.dev";
// v0.3.6.4: Parse official app share messages locally; never send share text to AI.
function parseProductShareText(raw, fallbackBrand=''){
 const text=String(raw||'').trim();
 const urlMatch=text.match(/https:\/\/[^\s<>「」【】]+/i);
 let url=null,brand='';
 if(urlMatch){
  try{url=new URL(urlMatch[0].replace(/[，。；、）)]+$/g,''))}catch{return {error:'分享文字中的網址格式不正確'}}
  const host=url.hostname.toLowerCase();
  brand=host==='gu-global.com'||host.endsWith('.gu-global.com')?'GU':host==='uniqlo.com'||host.endsWith('.uniqlo.com')?'UNIQLO':'';
  if(!brand||url.protocol!=='https:')return {error:'目前只支援 GU／UNIQLO 官方 HTTPS 商品連結'};
 }else{
  // No link from iOS share sheet: use the explicit brand selector or brand in the message.
  brand=/\bUNIQLO\b|優衣庫/i.test(text)?'UNIQLO':/\bGU\b|gu台灣|gu網路商店/i.test(text)?'GU':(['GU','UNIQLO'].includes(fallbackBrand)?fallbackBrand:'');
  if(!brand)return {error:'缺少網址，請先選擇 GU 或 UNIQLO 購物品牌'};
 }
 const bracket=text.match(/【([^】]{2,180})】/);
 let title=(bracket?.[1]||(urlMatch?text.slice(0,text.indexOf(urlMatch[0])):text.split(/[。\n]/)[0])).replace(/^快來看看\s*/,'').replace(/[。！!，,\s]+$/,'').trim();
 const sku=title.match(/(?:^|\D)(\d{6})(?!\d)/)?.[1]||text.match(/(?:商品編號|貨號)\s*[:：]?\s*(\d{6})/)?.[1]||'';
 title=title.replace(/\s*\b\d{6}\b\s*$/,'').trim();
 if(!title||title.length>110)return {error:'找不到明確的商品名稱，請使用手動新增'};
 const name=title.replace(/^(女裝|男裝|童裝)\s*/,'').trim();
 const item={name,brand,orderId:'',date:'',color:'',size:'',sku,price:null,quantity:1,category:orderCategory(name),photo:null,include:true,officialUrl:url?url.toString():'',photoStatus:url?'已取得官方商品網址，可嘗試依分享網址讀取照片。':'分享內容沒有網址；已保留商品資訊，可使用「搜尋官方照片」或「開啟官方搜尋」。'};
 item.include=item.category!=='排除';
 return {item};
}
// Accept multiple 【product】 share messages even when iOS drops all URLs.
function parseProductShareBatch(raw, fallbackBrand=''){
 const text=String(raw||'').trim();
 if(!text)return {items:[],errors:['請先貼上商品分享文字。']};
 const starts=[...text.matchAll(/(?:快來看看\s*)?【[^】]{2,180}】/g)].map(m=>m.index);
 let segments=[];
 if(starts.length){
  if(text.slice(0,starts[0]).trim())segments.push(text.slice(0,starts[0]).trim());
  for(let i=0;i<starts.length;i++)segments.push(text.slice(starts[i],starts[i+1]??text.length).trim());
 }else{
  // URLs can delimit plain-text messages; otherwise treat text as one product.
  const urls=[...text.matchAll(/https:\/\/[^\s<>「」【】]+/gi)];
  if(urls.length>1){let pos=0;for(const m of urls){let end=m.index+m[0].length;segments.push(text.slice(pos,end).trim());pos=end;}if(text.slice(pos).trim())segments.push(text.slice(pos).trim());}
  else segments=[text];
 }
 const items=[],errors=[];
 for(let i=0;i<segments.length;i++){
  const result=parseProductShareText(segments[i],fallbackBrand);
  if(result.item)items.push(result.item);else errors.push(`第 ${i+1} 項：${result.error}`);
 }
 return {items,errors};
}
function orderKey(x){return [x.brand||'',x.orderId||'',x.sku||'',x.name.trim().toLowerCase(),x.color.trim().toLowerCase(),x.size.trim().toLowerCase()].join('|')}
function orderMerge(incoming){for(const x of incoming){let old=orderDraft.find(y=>orderKey(y)===orderKey(x));if(old){old.quantity=Math.max(old.quantity,x.quantity||1);continue}orderDraft.push(x)}renderOrderDraft()}
async function openOrderImporter(){orderOCRStatus='';orderFilterMissing=false;$('#orderImages').value='';$('#orderAutoCutout').checked=autoCutoutOn();const dlg=$('#orderDialog');dlg.showModal();$('#geminiStatus').textContent='';$('#productShareStatus').textContent='';$('#productShareText').value='';
 orderDraft=[];try{const saved=await transaction('studio','readonly',st=>st.get('orderDraft'));if(saved?.items?.length){orderDraft=saved.items;$('#geminiStatus').textContent=`已恢復上次未完成的 ${orderDraft.length} 件商品。`}}catch{}
 renderOrderDraft()}
function officialSearchUrl(x){
 const brand=x.brand==='GU'?'GU':x.brand==='UNIQLO'?'UNIQLO':'';
 const q=[brand,x.sku,x.color].filter(Boolean).join(' ')||[brand,x.name].filter(Boolean).join(' ');
 return 'https://www.google.com/search?tbm=isch&q='+encodeURIComponent(q);
}
async function officialPhotoLookup(x,providedUrl=''){
 const base=SMART_WARDROBE_WORKER;
 if(!/^https:\/\/[a-z0-9.-]+/i.test(base))throw Error('請先設定 Worker 網址');
 const r=await fetch(base+'/official-photo',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({brand:x.brand,sku:x.sku,color:x.color,name:x.name,productUrl:providedUrl})});
 const data=await r.json().catch(()=>({error:'搜尋服務回傳格式錯誤'}));
 if(!r.ok)throw Error(data.error||'搜尋失敗');return data;
}
// v0.3.7.4 精簡訂單匯入：三步驟（上傳截圖 → 確認商品與照片 → 加入衣櫃），每件商品一張精簡卡，細節收在「編輯」。
function orderActiveItems(){return orderDraft.filter(x=>x.include&&x.category!=='排除')}
function orderMetaText(x){return [x.brand&&x.brand!=='其他'?x.brand:'',x.sku,x.color,x.size,x.price!=null&&x.price!==''?'NT$'+x.price:'',x.category].filter(Boolean).join(' · ')}
function orderUpdateCount(){
 const active=orderActiveItems(),n=active.length,noPhoto=active.filter(x=>!x.photo).length,btn=$('#orderSaveBtn');
 if(btn){btn.textContent=n?`加入衣櫃（${n} 件）`:'請勾選要加入的商品';btn.disabled=!n}
 const step=!orderDraft.length?1:noPhoto?2:3;
 document.querySelectorAll('#orderSteps li').forEach(li=>{const s=Number(li.dataset.step);li.classList.toggle('is-active',s===step);li.classList.toggle('is-done',s<step)});
 const head=$('#orderListHead');if(head)head.innerHTML=`<span>${orderDraft.length} 件商品</span><span class="muted">${n?(noPhoto?`${noPhoto} 件還沒有照片`:'照片都齊了 ✓'):'未勾選任何商品'}</span>`;
}
function orderCardHTML(x,i){
 const photo=x.photo?`<img src="${esc(x.photo)}" alt="">`:`<span>${x.photoBusy?'處理中…':'＋<br>照片'}</span>`;
 const toggle=x.photoCutoutData&&x.photoOriginal?`<button type="button" class="chip" data-photo-toggle="${i}">${x.photoCutout?'看原圖':'用去背'}</button>`:'';
 const actions=x.photo?`<button type="button" class="chip" data-photo-paste="${i}">📋 換照片</button>${toggle}`:`<button type="button" class="chip chip-primary" data-photo-paste="${i}">📋 貼上照片</button><a class="chip" href="${esc(officialSearchUrl(x))}" target="_blank" rel="noopener noreferrer">找圖 ↗</a>`;
 const edit=x._editing?`<div class="oc-edit">
  <label>名稱<input data-order-field="name" value="${esc(x.name)}"></label>
  <div class="order-two"><label>分類<select data-order-field="category">${[...studioCategories,'排除'].map(c=>`<option ${c===x.category?'selected':''}>${c}</option>`).join('')}</select></label><label>品牌<select data-order-field="brand">${orderBrands.map(b=>`<option ${b===x.brand?'selected':''}>${b}</option>`).join('')}</select></label></div>
  <div class="order-two"><label>商品編號<input data-order-field="sku" value="${esc(x.sku)}" inputmode="numeric"></label><label>顏色<input data-order-field="color" value="${esc(x.color)}"></label></div>
  <div class="order-two"><label>尺寸<input data-order-field="size" value="${esc(x.size)}"></label><label>單價 NT$<input type="number" min="0" data-order-field="price" value="${x.price??''}"></label></div>
  <div class="oc-edit-photo"><span class="muted">照片其他來源</span><div class="order-url-row"><input type="url" placeholder="貼上圖片網址 https://…" data-photo-url-input="${i}"><button type="button" class="chip" data-photo-url="${i}">讀取</button></div>
  <div class="row"><button type="button" class="chip" data-official-search="${i}">自動找官方圖</button>${x.officialUrl?`<button type="button" class="chip" data-official-verify="${i}">依分享網址讀取</button>`:''}${x.photoOriginal?`<button type="button" class="chip" data-photo-recut="${i}">重新去背</button>`:''}</div></div>
  ${x.photoDiag?.length?`<details class="oc-diag"><summary>找圖診斷（回報問題時可複製）</summary><pre>${esc(x.photoDiag.join('\n'))}</pre></details>`:''}
  <div class="oc-edit-foot"><button type="button" class="text-btn danger-text" data-order-remove="${i}">移除這件</button><button type="button" class="chip chip-primary" data-order-edit="${i}">完成</button></div>
 </div>`:'';
 return `<article class="oc${x.include?'':' is-off'}${x._editing?' is-editing':''}${orderFilterMissing&&x.photo&&!x._editing?' is-hidden':''}" data-order-index="${i}">
 <div class="oc-main"><label class="oc-photo${x.photoCutout?' is-cutout':''}" aria-label="從相簿選照片">${photo}<input type="file" accept="image/*" data-order-photo hidden></label>
 <div class="oc-body"><div class="oc-title"><input type="checkbox" class="oc-check" data-order-field="include" aria-label="加入這件" ${x.include?'checked':''}><strong class="oc-name">${esc(x.name||'未命名商品')}</strong>${x._editing?'':`<button type="button" class="oc-edit-btn" data-order-edit="${i}">編輯</button>`}</div>
 <p class="oc-meta">${esc(orderMetaText(x))}</p><div class="oc-actions">${actions}</div>${x.photoStatus?`<small class="oc-status">${esc(x.photoStatus)}</small>`:''}${x.pasteFallback&&!x.photoBusy?`<div class="oc-pastebox" contenteditable="true" data-paste-box="${i}" aria-label="長按這裡貼上照片"></div>`:''}</div></div>${edit}</article>`;
}
function renderOrderDraft(){
 const area=$('#orderResults');if(!area)return;const st=$('#orderOCRStatus');if(st)st.textContent=orderOCRStatus;
 const has=orderDraft.length>0;
 area.innerHTML=has?`<div class="order-list-head" id="orderListHead"></div>`+orderBulkBarHTML()+orderDraft.map(orderCardHTML).join('')+`<p class="order-tip muted">還沒有照片的商品：按「找圖」→ 在 Google 長按正確照片選「拷貝」→ 回來按「📋 貼上照片」。</p>`:'';
 const drop=$('#orderDrop');if(drop){drop.classList.toggle('is-compact',has);$('#orderDropTitle').textContent=has?'再加入截圖':'選擇訂單截圖';$('#orderDropHint').hidden=has}
 const actions=$('#orderActions');if(actions)actions.hidden=!has;
 orderUpdateCount();saveOrderDraftSoon();
}
function orderScript(){return new Promise((res,rej)=>{if(window.Tesseract)return res();let script=document.createElement('script');script.src='https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';script.onload=res;script.onerror=()=>rej(Error('無法下載 OCR 程式，請檢查網路連線'));document.head.appendChild(script)})}
async function orderOCR(files){if(orderOCRBusy)return;orderOCRBusy=true;$('#orderOCRBtn').disabled=true;try{await orderScript();orderOCRStatus='載入繁體中文辨識模型中，首次使用可能需要一些時間…';renderOrderDraft();const worker=await Tesseract.createWorker('chi_tra+eng',1,{logger:m=>{if(m.status){orderOCRStatus=`辨識中：${m.status} ${m.progress?Math.round(m.progress*100)+'%':''}`;$('#orderOCRStatus').textContent=orderOCRStatus}}});try{for(let i=0;i<files.length;i++){orderOCRStatus=`正在辨識第 ${i+1} / ${files.length} 張截圖…`;renderOrderDraft();let result=await worker.recognize(files[i]);let raw=result.data.text;$('#orderText').value+=($('#orderText').value?'\n':'')+raw;orderMerge(parseOrderText(raw,$('#orderBrand').value))}}finally{await worker.terminate()}orderOCRStatus='辨識完成。請逐項確認資料，漏辨識時可直接修改文字或手動新增。'}catch(err){orderOCRStatus='辨識未完成：'+err.message+'。可改用「貼上文字分析」或手動新增。'}finally{orderOCRBusy=false;$('#orderOCRBtn').disabled=false;renderOrderDraft()}}
$('#orderOCRBtn').addEventListener('click',()=>{let f=$('#orderImages').files;if(!f.length)return alert('請先選擇訂單截圖');orderOCR([...f])});
$('#orderParseBtn').addEventListener('click',()=>{let text=$('#orderText').value.trim();if(!text)return alert('請先貼上訂單文字');let parsed=parseOrderText(text,$('#orderBrand').value);if(!parsed.length)return alert('未辨識到商品名稱。請確認文字內容，或使用手動新增。');orderMerge(parsed)});
// iOS share-sheet copies can provide HTML links separately from plain text.
// Clipboard reading must be triggered by the user's click; never read automatically.
function shareHtmlToText(html){
 const doc=new DOMParser().parseFromString(String(html||''),'text/html');
 for(const a of doc.querySelectorAll('a[href]')){
  const href=a.getAttribute('href')||'';
  if(/^https:\/\//i.test(href)&&/gu-global\.com|uniqlo\.com/i.test(href))a.replaceWith(document.createTextNode((a.textContent||'').trim()+' '+href));
 }
 return (doc.body?.innerText||doc.body?.textContent||'').trim();
}
function combineShareClipboard(plain,html){
 const a=String(plain||'').trim(),b=shareHtmlToText(html);
 if(!a)return b;
 if(/https:\/\/(?:[^\s]*\.)?(?:gu-global|uniqlo)\.com/i.test(a))return a;
 const urls=[...b.matchAll(/https:\/\/[^\s<>「」【】]+/gi)].map(m=>m[0].replace(/[，。；、）)]+$/g,''));
 return urls.length?a+'\n'+urls.join('\n'):a;
}
$('#productClipboardBtn').addEventListener('click',async()=>{
 const status=$('#productShareStatus'),field=$('#productShareText');
 status.textContent='正在讀取剪貼簿…';
 try{
  let plain='',html='';
  if(navigator.clipboard?.read){
   const items=await navigator.clipboard.read();
   for(const item of items){
    if(item.types.includes('text/plain'))plain+=await (await item.getType('text/plain')).text();
    if(item.types.includes('text/html'))html+=await (await item.getType('text/html')).text();
   }
  }else if(navigator.clipboard?.readText){plain=await navigator.clipboard.readText()}
  else throw Error('此瀏覽器不支援直接讀取剪貼簿');
  const result=combineShareClipboard(plain,html);
  if(!result){status.textContent='剪貼簿沒有可讀取的文字或網址，請長按輸入框貼上。';return}
  field.value+=(field.value.trim()?'\n\n':'')+result;
  const count=[...result.matchAll(/https:\/\/[^\s<>「」【】]+/gi)].length;
  status.textContent=count?`已讀取剪貼簿，找到 ${count} 個網址。請確認內容後按「解析多項商品」。`:'已讀取文字，但沒有取得商品網址。可先貼到 LINE 再複製完整文字。';
 }catch(e){status.textContent='無法直接讀取剪貼簿（可能受 iOS 權限限制）。請長按輸入框貼上；若缺網址，先貼到 LINE 再複製。'}
});
$('#productShareText').addEventListener('paste',e=>{
 const clip=e.clipboardData;
 if(!clip)return;
 const plain=clip.getData('text/plain'),html=clip.getData('text/html');
 const merged=combineShareClipboard(plain,html);
 if(merged&&merged!==plain){
  e.preventDefault();const el=e.currentTarget,start=el.selectionStart,end=el.selectionEnd;
  el.setRangeText(merged,start,end,'end');
  $('#productShareStatus').textContent='已從分享內容補入商品網址，請確認後解析。';
 }
});
$('#productShareImportBtn').addEventListener('click',()=>{
 const result=parseProductShareBatch($('#productShareText').value,$('#orderBrand').value);
 const status=$('#productShareStatus');
 let matched=0,added=0;const unmatched=[];
 for(const item of result.items){
  const existing=orderDraft.find(x=>x.brand===item.brand&&item.sku&&x.sku===item.sku);
  if(existing){
   if(item.officialUrl)existing.officialUrl=item.officialUrl;
   existing.photoStatus=item.officialUrl?'已配對商品編號與官方網址，可依分享網址讀取照片。':'已依商品編號配對（分享內容無網址），可使用「搜尋官方照片」。';
   matched++;
  }else{
   // Preserve separate products when a SKU is absent; do not overwrite unrelated items.
   orderDraft.push(item);added++;unmatched.push(item.name);
  }
 }
 renderOrderDraft();
 status.textContent=`解析 ${result.items.length} 項（含無網址商品）：配對 ${matched} 項、新增 ${added} 項。`+(result.errors.length?' 未成功：'+result.errors.join('；'):'')+(unmatched.length?' 新增商品請確認顏色及尺寸。':'');
});
$('#orderAddBtn').addEventListener('click',()=>{orderDraft.push({name:'',brand:$('#orderBrand').value,orderId:'',date:'',color:'',size:'',sku:'',price:null,quantity:1,category:'上衣',photo:null,include:true,_editing:true});$('#orderAddBtn').closest('details').open=false;renderOrderDraft();$('#orderResults .oc:last-of-type')?.scrollIntoView({behavior:'smooth',block:'center'})});
function orderSetField(e){
 const card=e.target.closest('[data-order-index]');if(!card)return;const x=orderDraft[Number(card.dataset.orderIndex)],field=e.target.dataset.orderField;if(!x||!field)return;
 x[field]=field==='include'?e.target.checked:field==='price'?(e.target.value===''?null:Number(e.target.value)):e.target.value;
 // 更新卡片上的摘要，不重繪整張卡，避免輸入時跳掉焦點。
 card.querySelector('.oc-name').textContent=x.name||'未命名商品';card.querySelector('.oc-meta').textContent=orderMetaText(x);card.classList.toggle('is-off',!x.include);orderUpdateCount();saveOrderDraftSoon();
}
$('#orderResults').addEventListener('input',orderSetField);
$('#orderResults').addEventListener('change',async e=>{
 if(e.target.matches('[data-order-photo]')){const card=e.target.closest('[data-order-index]'),x=orderDraft[Number(card?.dataset.orderIndex)],file=e.target.files[0];if(x&&file)await setDraftPhoto(x,file,'manual');return}
 if(e.target.dataset.orderField)orderSetField(e);
});
$('#orderResults').addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.orderEdit!==undefined){const x=orderDraft[Number(b.dataset.orderEdit)];x._editing=!x._editing;renderOrderDraft();return}
 if(b.dataset.orderRemove!==undefined){orderDraft.splice(Number(b.dataset.orderRemove),1);renderOrderDraft();return}
 const search=b.dataset.officialSearch,verify=b.dataset.officialVerify;
 if(search!==undefined||verify!==undefined){const x=orderDraft[Number(search??verify)];if(!x)return;await orderFindOfficial(x,verify!==undefined);return}
});
async function orderFindOfficial(x,useShareUrl){
 x.photoBusy=true;x.photoStatus='正在找官方照片…';renderOrderDraft();
 try{const data=await officialPhotoLookup(x,useShareUrl||x.officialUrl?(x.officialUrl||''):'');
  x.photoDiag=data.tried||null;if(data.imageUrl){if(data.productUrl)x.officialUrl=data.productUrl;x.photoBusy=false;await setDraftPhoto(x,data.imageUrl,'official');if(data.colorMatched===false&&x.photo)x.photoStatus='找到商品但沒對到顏色，請確認照片顏色';renderOrderDraft();return true}
  x._discontinued=!!data.discontinued;
  x.photoStatus=data.discontinued?'官網已下架，請按「找圖」用 Google 找':'找不到官方照片，請按「找圖」';
 }catch(err){x.photoStatus='找不到官方照片，請按「找圖」'}
 x.photoBusy=false;renderOrderDraft();return false;
}
// 辨識完成後，背景自動幫還沒照片的商品試一次官方圖；找不到就保持安靜，只顯示「找圖」。
async function orderAutoPhotos(force){
 const targets=orderActiveItems().filter(x=>!x.photo&&x.sku&&(force||!x._autoTried));if(!targets.length)return;
 const status=$('#geminiStatus');let done=0,found=0,next=0;orderAutoBusy=true;renderOrderDraft();
 const work=async()=>{while(next<targets.length){const x=targets[next++];x._autoTried=true;const ok=await orderFindOfficial(x,false);if(ok&&x.photo)found++;else if(!force&&!x._discontinued)x.photoStatus='';done++;status.textContent=`正在找官方照片 ${done}/${targets.length}…`}};
 try{await Promise.all([work(),work()])}finally{orderAutoBusy=false}
 const left=orderActiveItems().filter(x=>!x.photo).length;
 const gone=targets.filter(x=>x._discontinued&&!x.photo).length;status.textContent=`自動找到 ${found} 件官方照片`+(left?`，${left} 件還沒有照片`+(gone?`（其中 ${gone} 件官網已下架）`:'')+'，可按「找圖」或批次上傳。':'，照片都齊了。');renderOrderDraft();
}
$('#orderSaveBtn').addEventListener('click',async()=>{
 const selected=orderDraft.filter(x=>x.include&&x.category!=='排除'&&x.name.trim());if(!selected.length)return;
 const btn=$('#orderSaveBtn');btn.disabled=true;let added=0,duplicate=0;
 try{for(const x of selected){const key=orderKey(x);if(geminiIsDuplicate(x)){duplicate++;continue} // 同品牌＋編號＋顏色＋尺寸也算重複（含從匯入清單加入的）
  // 直接加入時先套用免費規則推測場合／風格／季節／厚薄，之後可在衣櫃修改。
  const attr=batchRule(x);
  const item={id:uid(),name:x.name.trim(),category:x.category,color:x.color,style:attr.style,season:attr.season,warmth:attr.warmth,occasions:attr.occasions,attributeSource:'rule',attributeConfidence:attr.confidence,status:'owned',notes:[x.brand,x.sku?'商品編號 '+x.sku:'',x.size?'尺寸 '+x.size:'',x.price!=null?'購入價 NT$'+x.price:'',x.date?'購入日期 '+x.date:''].filter(Boolean).join(' · '),brand:x.brand,sku:x.sku,size:x.size,price:x.price,orderDate:x.date,importKey:key};
  if(x.officialUrl)item.officialUrl=x.officialUrl;
  if(x.photo){item.photo=x.photo;item.photoOriginal=x.photoOriginal||x.photo;item.photoCutout=!!x.photoCutout;if(x.photoCutout)item.cutoutMethod='auto';item.photoSource=x.photoSource||'manual'}
  await put(STORE,item);items.push(item);added++}
  orderDraft=orderDraft.filter(x=>!selected.includes(x));saveOrderDraftNow();$('#orderDialog').close();await load();alert(`已加入 ${added} 件`+(duplicate?`，${duplicate} 件已在衣櫃中而略過`:'')+'。');
 }catch(err){await load();alert('部分匯入失敗：'+err.message)}finally{btn.disabled=false}
});
// 選好截圖就自動辨識，不需要再按一次按鈕。
$('#orderImages').addEventListener('change',e=>{if(!e.target.files.length)return;$('#geminiImportBtn').click();setTimeout(()=>{e.target.value=''},0)});


// v0.3.5.1: Gemini vision via private Cloudflare Worker; never place API key in the frontend.
function geminiNormalize(x,brand){
 const name=String(x.name||'').trim().slice(0,100),category=studioCategories.includes(x.category)?x.category:orderCategory(name);
 return {name,brand:orderBrands.includes(x.brand)?x.brand:brand,orderId:String(x.orderId||'').replace(/\D/g,'').slice(0,20),date:String(x.date||'').slice(0,10),color:String(x.color||'').slice(0,60),size:String(x.size||'').slice(0,30),sku:String(x.sku||'').replace(/[^\dA-Za-z-]/g,'').slice(0,30),price:Number.isFinite(Number(x.price))&&x.price!==null&&x.price!==''?Number(x.price):null,quantity:Math.min(10,Math.max(1,Number(x.quantity)||1)),category,photo:null,include:true,confidence:Number(x.confidence)||0,exclude:!!x.exclude};
}
function geminiIsDuplicate(x){
 const key=orderKey(x);return items.some(it=>it.importKey===key || (x.sku&&it.sku===x.sku&&it.brand===x.brand&&String(it.color||'').toUpperCase()===x.color.toUpperCase()&&String(it.size||'').toUpperCase()===x.size.toUpperCase()));
}
// v0.3.5.1: AI results are previews only. Never save until the user confirms.
async function geminiImage(file){
 if(!file.type.startsWith('image/'))throw Error('只接受圖片檔案');
 const bitmap=await createImageBitmap(file);const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));const canvas=document.createElement('canvas');canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();return canvas.toDataURL('image/jpeg',0.82).split(',')[1];
}
function geminiDiagnosticText(payload, response){
 const d=payload?.diagnostic;
 if(!d)return `\n診斷：HTTP ${response.status}；Worker 未回傳診斷欄位，請確認已部署新版 worker.js。`;
 return '\n診斷資訊：'+JSON.stringify(d,null,2);
}
$('#geminiImportBtn').addEventListener('click',async()=>{
 const btn=$('#geminiImportBtn'),status=$('#geminiStatus'),files=[...$('#orderImages').files],url=SMART_WARDROBE_WORKER;
 if(!/^https:\/\/[a-z0-9.-]+(?:\:[0-9]+)?(?:\/[^?#]*)?$/i.test(url))return alert('請輸入 Cloudflare Worker 的 HTTPS 網址');
 if(!files.length)return;if(files.length>20)return alert('一次最多 20 張截圖，請分批選擇（已辨識的商品會保留）');
 btn.disabled=true;let pending=0,skipped=0;
 try{
  for(let i=0;i<files.length;i++){
   status.textContent=`AI 辨識中（${i+1}/${files.length} 張），約 10–20 秒…`;$('#orderDrop').classList.add('is-busy');const base64=await geminiImage(files[i]);
   const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),45000);let response;
   try{response=await fetch(url+'/analyze',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({image:base64,mimeType:'image/jpeg',brand:$('#orderBrand').value}),signal:ctrl.signal})}finally{clearTimeout(timer)}
   const payload=await response.json().catch(()=>({error:'Worker 回傳格式錯誤'}));
   if(!response.ok)throw Error((payload.error||`HTTP ${response.status}`)+geminiDiagnosticText(payload,response));
   if(!Array.isArray(payload.items))throw Error('AI 未回傳商品陣列');
   for(const raw of payload.items.slice(0,40)){
    const x=geminiNormalize(raw,$('#orderBrand').value);
    if(!x.name||x.exclude||x.category==='排除'){skipped++;continue}
    if(geminiIsDuplicate(x)||orderDraft.some(y=>orderKey(y)===orderKey(x))){skipped++;continue}
    x.include=true;orderDraft.push(x);pending++;
   }
   renderOrderDraft(); // Keep already-recognized results if a later image fails.
  }
  status.textContent=`辨識完成：待確認 ${pending} 件，略過 ${skipped} 件。請確認商品與照片。`;
  orderAutoPhotos();
 }catch(err){renderOrderDraft();status.textContent='AI 匯入中斷：'+err.message+`\n已保留 ${pending} 件待確認商品，尚未新增衣物。`;}
 finally{btn.disabled=false;$('#orderDrop').classList.remove('is-busy')}
});
$('#geminiUndoBtn').addEventListener('click',async()=>{
 const ids=JSON.parse(localStorage.getItem('sw-gemini-last-import')||'[]');if(!ids.length)return alert('沒有可復原的 AI 匯入紀錄');
 if(!confirm(`確定移除上一次 AI 自動新增的 ${ids.length} 件衣物？`))return;
 for(const id of ids)await del(STORE,id);localStorage.removeItem('sw-gemini-last-import');await load();$('#geminiStatus').textContent=`已復原 ${ids.length} 件衣物。`;
});


// v0.3.7.1 — Shared staging list for photo and order items. Nothing is persisted until confirmed.
let batchDraft=[],batchBusy=false,batchCancelled=false;
const batchCategories=['上衣','褲裝','裙裝','洋裝','外套','鞋子','帽子','襪子／褲襪','飾品','其他配件'];
function batchId(){return 'batch-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)}
function batchStatus(s){const el=$('#batchStatus');if(el)el.textContent=s}
function openBatchImporter(){const d=$('#batchDialog');d.showModal();renderBatchDraft()}
function batchRecord(x){return {key:batchId(),name:x.name||'',category:batchCategories.includes(x.category)?x.category:'上衣',color:x.color||'',photo:x.photo||null,photoOriginal:x.photoOriginal||x.photo||null,photoCutout:!!x.photoCutout,include:x.include!==false,brand:x.brand||'',sku:x.sku||'',size:x.size||'',price:x.price??null,occasions:[],style:'休閒',season:'all',warmth:2,attributeSource:'',attributeConfidence:null,orderDate:x.date||'',officialUrl:x.officialUrl||'',source:x.source||'photo',error:'',status:x.photo?'原圖已就緒':'無照片'}}
const batchOccasions=['日常','上班','約會','外出','正式','運動'];
const batchStyles=['日系簡約','韓系清新','學院風','韓系修身','City Boy','休閒','正式'];
function batchRule(x){
 const t=[x.name,x.category,x.brand].filter(Boolean).join(' ');
 let occasions=['日常','外出'],style='休閒',season='all',warmth=2,confidence=.35;
 if(/西裝|襯衫|套裝|領帶|皮鞋/.test(t)){occasions=['上班','正式','外出'];style='韓系修身';confidence=.7}
 else if(/洋裝|裙|針織|開襟/.test(t)){occasions=['日常','約會','外出'];style='韓系清新';confidence=.5}
 else if(/運動|瑜珈|慢跑/.test(t)){occasions=['運動','日常'];style='休閒';confidence=.8}
 if(/羽絨|刷毛|羊毛|毛呢|厚/.test(t)){warmth=3;season='cool';confidence=Math.max(confidence,.7)}
 else if(/短袖|背心|無袖|涼感|薄款/.test(t)){warmth=1;season='warm';confidence=Math.max(confidence,.65)}
 else if(/針織|衛衣/.test(t)){season='cool';confidence=Math.max(confidence,.55)}
 return {occasions,style,season,warmth,confidence};
}
function batchApplyAttributes(x,result,source){
 x.occasions=(Array.isArray(result.occasions)?result.occasions:[]).filter(o=>batchOccasions.includes(o));
 x.style=batchStyles.includes(result.style)?result.style:'休閒';
 x.season=['warm','cool','all'].includes(result.season)?result.season:'all';
 x.warmth=[1,2,3].includes(Number(result.warmth))?Number(result.warmth):2;
 x.attributeSource=source;x.attributeConfidence=Number(result.confidence)||0;
 x.status=source==='ai'?'AI 已建議屬性，請確認':'規則已建議屬性，請確認';
}
function renderBatchDraft(){const list=$('#batchList');if(!list)return;list.innerHTML=batchDraft.map((x,i)=>`<article class="batch-entry" data-batch-index="${i}"><div class="batch-entry-main"><div class="batch-image">${x.photo?`<img src="${x.photo}" alt="照片預覽">`:'<span>無照片</span>'}</div><div class="batch-fields"><label class="batch-check"><input type="checkbox" data-batch-field="include" ${x.include?'checked':''}> 匯入</label><label>名稱<input data-batch-field="name" maxlength="80" value="${esc(x.name)}"></label><div class="batch-field-row"><label>分類<select data-batch-field="category">${batchCategories.map(c=>`<option ${x.category===c?'selected':''}>${c}</option>`).join('')}</select></label><label>顏色<input data-batch-field="color" value="${esc(x.color)}"></label></div><small class="muted">${esc(x.status)}${x.error?' · '+esc(x.error):''}${x.source==='order'?' · 訂單商品':''}</small></div></div><div class="batch-attributes"><strong>適用場合（可複選）</strong><div class="batch-occasion-grid">${batchOccasions.map(o=>`<label><input type="checkbox" data-batch-occasion="${o}" ${x.occasions?.includes(o)?'checked':''}>${o}</label>`).join('')}</div><div class="batch-field-row"><label>風格<select data-batch-field="style">${batchStyles.map(v=>`<option ${x.style===v?'selected':''}>${v}</option>`).join('')}</select></label><label>季節<select data-batch-field="season">${[['all','四季'],['warm','溫暖季節'],['cool','涼爽季節']].map(([v,t])=>`<option value="${v}" ${x.season===v?'selected':''}>${t}</option>`).join('')}</select></label><label>厚薄<select data-batch-field="warmth">${[[1,'薄'],[2,'中'],[3,'厚']].map(([v,t])=>`<option value="${v}" ${Number(x.warmth)===v?'selected':''}>${t}</option>`).join('')}</select></label></div><small class="muted">${x.attributeSource?`${x.attributeSource==='ai'?'AI':'規則'} 建議 · 信心 ${Math.round((x.attributeConfidence||0)*100)}% · 可手動修改`:'尚未分析屬性'}</small></div><div class="row"><button type="button" class="small-btn secondary" data-batch-rule="${i}">規則分析</button><button type="button" class="small-btn secondary" data-batch-ai="${i}">✨ AI 補充</button><button type="button" class="small-btn secondary" data-batch-replace="${i}">換照片</button>${x.photoOriginal&&x.photoCutout?`<button type="button" class="small-btn secondary" data-batch-restore="${i}">還原原圖</button>`:''}<button type="button" class="small-btn danger" data-batch-remove="${i}">移除</button></div></article>`).join('')||'<p class="muted">尚無待匯入項目。可一次選取多張衣物照片，或從訂單匯入頁面轉入商品。</p>';$('#batchCount').textContent=`${batchDraft.filter(x=>x.include).length} 件待確認`}
async function batchRules(){if(batchBusy)return;let count=0,uncertain=0;for(const x of batchDraft.filter(x=>x.include&&!x.attributeSource)){const r=batchRule(x);batchApplyAttributes(x,r,'rule');count++;if(r.confidence<.65)uncertain++}renderBatchDraft();batchStatus(`免費規則分析 ${count} 件，其中 ${uncertain} 件資訊較不足。可按「AI 分析未確定項目」，或直接修改標籤。`)}
async function batchAiOne(x){
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),45000);
 try{const img=x.photoOriginal||x.photo;const payload={name:x.name,category:x.category,color:x.color,brand:x.brand,sku:x.sku};
 if(img&&/^data:image\/(jpeg|png|webp);base64,/.test(img)){const blob=await (await fetch(img)).blob();const bitmap=await createImageBitmap(blob);const canvas=document.createElement('canvas');const scale=Math.min(1,640/Math.max(bitmap.width,bitmap.height));canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();payload.image=canvas.toDataURL('image/jpeg',.72).split(',')[1];payload.mimeType='image/jpeg'}
 const res=await fetch(SMART_WARDROBE_WORKER+'/analyze-clothing',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:ctrl.signal});const json=await res.json();if(!res.ok)throw Error(json.error||`HTTP ${res.status}`);batchApplyAttributes(x,json.attributes,'ai');return true;
 }finally{clearTimeout(timer)}
}
async function batchAiSelected(one){if(batchBusy)return;const targets=one?[one]:batchDraft.filter(x=>x.include&&(!x.attributeSource||(x.attributeSource==='rule'&&x.attributeConfidence<.65)));if(!targets.length)return batchStatus('沒有需要補充 AI 分析的項目。');if(!confirm(`將 ${targets.length} 件衣物的照片（如有）與基本資料傳送給 AI 分析，會使用 API 額度。要繼續嗎？`))return;batchBusy=true;$('#batchSaveBtn').disabled=true;let ok=0,fail=0;try{for(let i=0;i<targets.length;i++){const x=targets[i];batchStatus(`AI 分析 ${i+1}/${targets.length}：${x.name||'未命名衣物'}`);try{await batchAiOne(x);ok++}catch(e){x.error='AI 分析失敗：'+e.message;fail++}renderBatchDraft()}}finally{batchBusy=false;$('#batchSaveBtn').disabled=false}batchStatus(`AI 分析完成：${ok} 件成功、${fail} 件失敗。請確認後再加入衣櫃。`)}

async function batchAddFiles(files){if(!files.length)return;batchStatus(`正在準備 ${files.length} 張照片…`);let ok=0,fail=0;for(let i=0;i<files.length;i++){try{const file=files[i];const photo=await compressPhoto(file);const name=file.name.replace(/\.[^.]+$/,'').replace(/[_-]+/g,' ').slice(0,80);batchDraft.push(batchRecord({name,photo,source:'photo'}));ok++}catch(err){fail++}batchStatus(`已處理 ${i+1}/${files.length} 張`);renderBatchDraft()}batchStatus(`新增 ${ok} 張照片${fail?`，${fail} 張失敗（請確認格式與大小）`:''}。請確認分類與名稱。`)}
async function batchCutout(){if(batchBusy)return;const targets=batchDraft.filter(x=>x.include&&x.photoOriginal&&!x.photoCutout);if(!targets.length)return batchStatus('沒有需要去背的照片');batchBusy=true;batchCancelled=false;$('#batchCutoutBtn').disabled=true;$('#batchSaveBtn').disabled=true;let ok=0,fail=0;try{batchStatus('載入本機 AI 去背模型，首次使用可能需要下載…');const mod=await import('https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.7.0/+esm');const remove=mod.removeBackground||mod.default;if(typeof remove!=='function')throw Error('去背模型載入失敗');for(let i=0;i<targets.length;i++){if(batchCancelled)break;const x=targets[i];batchStatus(`正在去背 ${i+1}/${targets.length}：${x.name||'未命名衣物'}（請保持頁面開啟）`);try{const blob=await remove(x.photoOriginal);if(!(blob instanceof Blob))throw Error('沒有產生圖片');x.photo=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('圖片讀取失敗'));r.readAsDataURL(blob)});x.photoCutout=true;x.status='已去背（請確認邊緣）';x.error='';ok++}catch(err){x.status='去背失敗，保留原圖';x.error=err.message;fail++}renderBatchDraft()}}catch(err){batchStatus('無法啟動去背：'+err.message);return}finally{batchBusy=false;$('#batchCutoutBtn').disabled=false;$('#batchSaveBtn').disabled=false}batchStatus(`去背完成：成功 ${ok} 件、失敗 ${fail} 件。請確認照片邊緣後再儲存。`)}
async function batchSave(){if(batchBusy)return;const chosen=batchDraft.filter(x=>x.include&&x.name.trim());if(!chosen.length)return batchStatus('請至少勾選一件有名稱的衣物');$('#batchSaveBtn').disabled=true;let added=0,skipped=0;try{for(const x of chosen){const duplicate=x.source==='order'&&x.sku&&items.some(it=>it.brand===x.brand&&it.sku===x.sku&&String(it.color||'')===String(x.color||'')&&String(it.size||'')===String(x.size||''));if(duplicate){skipped++;continue}const data={id:uid(),name:x.name.trim(),category:x.category,color:x.color,style:x.style||'',season:x.season||'all',warmth:Number(x.warmth)||2,occasions:x.occasions||[],attributeSource:x.attributeSource||'',attributeConfidence:x.attributeConfidence??null,status:'owned',notes:x.source==='order'?[x.brand,x.sku?'商品編號 '+x.sku:'',x.size?'尺寸 '+x.size:''].filter(Boolean).join(' · '):'',photo:x.photo,photoOriginal:x.photoOriginal,photoCutout:x.photoCutout,brand:x.brand,sku:x.sku,size:x.size,price:x.price,orderDate:x.orderDate,officialUrl:x.officialUrl,importKey:x.source==='order'?[x.brand||'', '',x.sku||'',x.name.trim().toLowerCase(),x.color.trim().toLowerCase(),x.size.trim().toLowerCase()].join('|'):undefined};await put(STORE,data);items.push(data);x._batchSaved=true;added++}batchDraft=batchDraft.filter(x=>!x.include&&!x._batchSaved);renderBatchDraft();await load();batchStatus(`成功新增 ${added} 件，略過重複 ${skipped} 件。`);if(!batchDraft.length)$('#batchDialog').close()}catch(err){batchDraft=batchDraft.filter(x=>!x._batchSaved);renderBatchDraft();await load();batchStatus(`已新增 ${added} 件，但後續儲存失敗：${err.message}。請檢查儲存空間與已匯入項目。`)}finally{$('#batchSaveBtn').disabled=false}}
$('#batchPhotoFiles').addEventListener('change',async e=>{const files=[...e.target.files];e.target.value='';await batchAddFiles(files)});
$('#batchList').addEventListener('input',e=>{const row=e.target.closest('[data-batch-index]');if(!row)return;const x=batchDraft[Number(row.dataset.batchIndex)],key=e.target.dataset.batchField;if(!key)return;x[key]=key==='include'?e.target.checked:key==='warmth'?Number(e.target.value):e.target.value;if(key!=='include'&&key!=='name'&&key!=='color'&&key!=='category'){x.attributeSource='manual';x.attributeConfidence=1;}$('#batchCount').textContent=`${batchDraft.filter(x=>x.include).length} 件待確認`});
$('#batchList').addEventListener('change',e=>{if(!e.target.dataset.batchOccasion)return;const row=e.target.closest('[data-batch-index]');if(!row)return;const x=batchDraft[Number(row.dataset.batchIndex)],o=e.target.dataset.batchOccasion;x.occasions=x.occasions||[];x.occasions=e.target.checked?[...new Set([...x.occasions,o])]:x.occasions.filter(v=>v!==o);x.attributeSource='manual';x.attributeConfidence=1});
$('#batchList').addEventListener('click',e=>{const btn=e.target.closest('button');if(!btn)return;const row=btn.closest('[data-batch-index]');if(!row)return;const i=Number(row.dataset.batchIndex),x=batchDraft[i];if('batchRule'in btn.dataset){if(x.attributeSource==='manual'&&!confirm('覆蓋你手動調整的屬性嗎？'))return;batchApplyAttributes(x,batchRule(x),'rule');renderBatchDraft()}else if('batchAi'in btn.dataset){batchAiSelected(x)}else if('batchRemove'in btn.dataset){batchDraft.splice(i,1);renderBatchDraft()}else if('batchRestore'in btn.dataset){x.photo=x.photoOriginal;x.photoCutout=false;x.status='已還原原圖';renderBatchDraft()}else if('batchReplace'in btn.dataset){$('#batchReplaceFile').dataset.index=i;$('#batchReplaceFile').click()}});
$('#batchReplaceFile').addEventListener('change',async e=>{const file=e.target.files?.[0],i=Number(e.target.dataset.index);e.target.value='';if(!file||!batchDraft[i])return;try{const photo=await compressPhoto(file);Object.assign(batchDraft[i],{photo,photoOriginal:photo,photoCutout:false,status:'已更換原圖',error:''});renderBatchDraft()}catch(err){batchStatus('更換失敗：'+err.message)}});
$('#batchRuleBtn').onclick=batchRules;$('#batchAiBtn').onclick=()=>batchAiSelected();$('#batchCutoutBtn').onclick=batchCutout;$('#batchSaveBtn').onclick=batchSave;
$('#batchCloseBtn').onclick=()=>{if(batchBusy){batchStatus('正在處理去背，請等待完成後再關閉。');return}$('#batchDialog').close()};
$('#batchDialog').addEventListener('cancel',e=>{if(batchBusy)e.preventDefault()});
$('#batchOpenOrderBtn').onclick=()=>{if(batchBusy)return;$('#batchDialog').close();openOrderImporter()};
$('#orderToBatchBtn').onclick=()=>{const selected=orderDraft.filter(x=>x.include&&x.category!=='排除'&&x.name.trim());if(!selected.length)return alert('請先勾選要加入批次清單的商品');let count=0;for(const x of selected){const exists=batchDraft.some(b=>b.source==='order'&&b.brand===x.brand&&b.sku&&b.sku===x.sku&&b.color===x.color&&b.size===x.size);if(exists)continue;batchDraft.push(batchRecord({...x,source:'order'}));count++}orderDraft=orderDraft.filter(x=>!selected.includes(x));saveOrderDraftNow();$('#orderDialog').close();openBatchImporter();batchStatus(`已從訂單加入 ${count} 件商品。可再補充照片，或批次去背後確認加入衣櫃。`)};


// v0.3.7.4 照片管線：貼上／相簿／官方圖都轉成本機圖片後自動去背（本機演算法，適合官方白底照，不需下載模型）。
// 外部圖片網址需經 Worker /image-proxy 下載才能去背與離線顯示；Worker 未更新時退回保存外部連結。
const AUTO_CUTOUT_KEY='sw-auto-cutout';
function autoCutoutOn(){return localStorage.getItem(AUTO_CUTOUT_KEY)!=='off'}
async function proxyImage(url){
 const r=await fetch(SMART_WARDROBE_WORKER+'/image-proxy',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url})});
 const type=r.headers.get('content-type')||'';
 if(!r.ok||!type.startsWith('image/')){const data=await r.json().catch(()=>({}));const err=Error(data.error||`圖片下載失敗（HTTP ${r.status}）`);err.status=r.status;throw err}
 return await r.blob();
}
async function photoToDataUrl(src){
 let blob=src;
 if(typeof src==='string'){if(src.startsWith('data:'))blob=await (await fetch(src)).blob();else if(/^https:\/\//i.test(src))blob=await proxyImage(src);else throw Error('不支援的圖片來源')}
 if(!(blob instanceof Blob))throw Error('沒有可用的圖片');
 return await compressPhoto(blob.type?blob:new Blob([blob],{type:'image/jpeg'}));
}
async function analyzeCutout(dataUrl){
 const im=new Image();im.src=dataUrl;await im.decode();const w=im.naturalWidth,h=im.naturalHeight;
 const c=document.createElement('canvas');c.width=w;c.height=h;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0);
 const a=ctx.getImageData(0,0,w,h).data;let clear=0,minX=w,minY=h,maxX=-1,maxY=-1;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){if(a[(y*w+x)*4+3]<20){clear++;continue}if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;if(y>maxY)maxY=y}
 const ratio=clear/(w*h);if(maxX<0)return {ratio:1,dataUrl};
 const pad=Math.round(Math.max(w,h)*0.03);minX=Math.max(0,minX-pad);minY=Math.max(0,minY-pad);maxX=Math.min(w-1,maxX+pad);maxY=Math.min(h-1,maxY+pad);
 const t=document.createElement('canvas');t.width=maxX-minX+1;t.height=maxY-minY+1;t.getContext('2d').drawImage(c,minX,minY,t.width,t.height,0,0,t.width,t.height);
 return {ratio,dataUrl:t.toDataURL('image/png')};
}
async function autoCutout(original,tolerance=30,feather=12){
 const {ratio,dataUrl}=await analyzeCutout(await removePlainBackground(original,tolerance,feather));
 return {dataUrl,ratio,ok:ratio>=0.08&&ratio<=0.9}; // 透明太少＝背景沒去掉；太多＝衣服被吃掉
}
async function setDraftPhoto(x,src,source){
 x.photoBusy=true;x.photoStatus='';renderOrderDraft();
 try{
  let original;
  try{original=await photoToDataUrl(src)}
  catch(err){if(typeof src==='string'&&/^https:\/\//i.test(src)&&(err.status===404||err.status===403||err instanceof TypeError)){Object.assign(x,{photo:src,photoOriginal:src,photoCutoutData:null,photoCutout:false,photoSource:source,photoStatus:'已取得照片連結（Worker 未更新，無法去背）'});return}throw err}
  Object.assign(x,{photoOriginal:original,photo:original,photoSource:source,photoCutoutData:null,photoCutout:false,photoStatus:''});
  if(autoCutoutOn()){const cut=await autoCutout(original);x.photoCutoutData=cut.dataUrl;if(cut.ok){x.photo=cut.dataUrl;x.photoCutout=true}else x.photoStatus='背景較複雜，先用原圖'}
 }catch(err){x.photoStatus='照片讀取失敗：'+err.message}
 finally{x.photoBusy=false;renderOrderDraft()}
}
async function readClipboardImage(){
 if(!navigator.clipboard?.read){if(navigator.clipboard?.readText){const t=(await navigator.clipboard.readText()).trim();if(/^https:\/\//i.test(t))return t}throw Error('這個瀏覽器不能讀取剪貼簿圖片，請點左邊方框從相簿選')}
 const list=await navigator.clipboard.read();
 for(const item of list){const type=item.types.find(t=>t.startsWith('image/'));if(type)return await item.getType(type)}
 for(const item of list){if(item.types.includes('text/plain')){const m=(await (await item.getType('text/plain')).text()).match(/https:\/\/\S+/i);if(m)return m[0]}}
 throw Error('剪貼簿沒有圖片：請在 Google 長按照片選「拷貝」');
}
$('#orderResults').addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.photoPaste!==undefined){const x=orderDraft[Number(b.dataset.photoPaste)];try{const src=await readClipboardImage();x.pasteFallback=false;await setDraftPhoto(x,src,typeof src==='string'?'url':'clipboard')}catch(err){
  // iPhone 會跳出「貼上」泡泡，沒點到就會被拒絕；改提供「長按框框 → 貼上」，不需要剪貼簿權限。
  const denied=err.name==='NotAllowedError'||err.name==='SecurityError';x.pasteFallback=true;
  x.photoStatus=denied?'沒有取得貼上權限：請再按一次並點跳出的「貼上」，或長按下方框框選「貼上」':err.message;renderOrderDraft();
  setTimeout(()=>document.querySelector(`[data-paste-box="${b.dataset.photoPaste}"]`)?.scrollIntoView({block:'nearest'}),50)}}
 if(b.dataset.photoUrl!==undefined){const i=Number(b.dataset.photoUrl),x=orderDraft[i],v=($(`[data-photo-url-input="${i}"]`)?.value||'').trim();if(!/^https:\/\//i.test(v)){x.photoStatus='請貼上 https:// 開頭的圖片網址';renderOrderDraft();return}await setDraftPhoto(x,v,'url')}
 if(b.dataset.photoToggle!==undefined){const x=orderDraft[Number(b.dataset.photoToggle)];if(x.photoCutout){x.photo=x.photoOriginal;x.photoCutout=false}else if(x.photoCutoutData){x.photo=x.photoCutoutData;x.photoCutout=true}renderOrderDraft()}
 if(b.dataset.photoRecut!==undefined){const x=orderDraft[Number(b.dataset.photoRecut)];if(!x?.photoOriginal?.startsWith('data:'))return;
  const raw=prompt('去背容差（0–100）：衣服被去掉請調低；背景沒去乾淨請調高。',String(x.cutoutTolerance??30));if(raw===null)return;const tol=Number(raw);if(!Number.isFinite(tol)||tol<0||tol>100)return alert('請輸入 0 到 100 的數值');
  x.cutoutTolerance=tol;x.photoBusy=true;renderOrderDraft();try{const cut=await autoCutout(x.photoOriginal,tol,12);Object.assign(x,{photoCutoutData:cut.dataUrl,photo:cut.dataUrl,photoCutout:true,photoStatus:cut.ok?'':'去背結果可能不完整，可按「看原圖」比較'})}catch(err){x.photoStatus='去背失敗：'+err.message}finally{x.photoBusy=false;renderOrderDraft()}}
});
$('#orderAutoCutout').addEventListener('change',e=>localStorage.setItem(AUTO_CUTOUT_KEY,e.target.checked?'on':'off'));


// v0.3.7.5 大量匯入：草稿自動保存（關掉視窗或重新整理都不會遺失）、批次工具列、只看缺照片、批次上傳依貨號配對。
let orderFilterMissing=false,orderAutoBusy=false,orderSaveTimer=null;
function orderDraftForStorage(){return orderDraft.map(({_editing,photoBusy,...x})=>x)}
function saveOrderDraftNow(){clearTimeout(orderSaveTimer);const data=orderDraftForStorage();(data.length?put('studio',{id:'orderDraft',items:data,savedAt:Date.now()}):del('studio','orderDraft')).catch(()=>{})}
function saveOrderDraftSoon(){clearTimeout(orderSaveTimer);orderSaveTimer=setTimeout(saveOrderDraftNow,800)}
// 少量商品維持精簡畫面；4 件以上才顯示批次工具列。
function orderBulkBarHTML(){
 if(orderDraft.length<4)return '';
 const active=orderActiveItems(),missing=active.filter(x=>!x.photo).length,allOn=orderDraft.every(x=>x.include);
 return `<div class="order-bulk"><button type="button" class="chip" data-bulk="select">${allOn?'全部取消':'全選'}</button><button type="button" class="chip${orderFilterMissing?' chip-primary':''}" data-bulk="missing">只看缺照片${missing?`（${missing}）`:''}</button><button type="button" class="chip" data-bulk="auto" ${orderAutoBusy||!missing?'disabled':''}>⚡ 全部自動找照片</button><label class="chip">批次上傳照片<input type="file" accept="image/*" multiple hidden id="orderBatchPhotos"></label><button type="button" class="chip" data-bulk="clear">清空清單</button></div>`;
}
$('#orderResults').addEventListener('click',async e=>{
 const b=e.target.closest('[data-bulk]');if(!b)return;const act=b.dataset.bulk;
 if(act==='select'){const on=!orderDraft.every(x=>x.include);orderDraft.forEach(x=>x.include=on);renderOrderDraft()}
 if(act==='missing'){orderFilterMissing=!orderFilterMissing;renderOrderDraft()}
 if(act==='auto')await orderAutoPhotos(true);
 if(act==='clear'&&confirm(`清空待匯入的 ${orderDraft.length} 件商品？（不會影響衣櫃）`)){orderDraft=[];saveOrderDraftNow();$('#geminiStatus').textContent='';renderOrderDraft()}
});
// 批次上傳：檔名含貨號（361204.jpg、GU_361204_69.png）自動配對；其餘依序補給還沒照片的商品。
$('#orderResults').addEventListener('change',async e=>{
 if(e.target.id!=='orderBatchPhotos')return;const files=[...e.target.files];if(!files.length)return;
 const status=$('#geminiStatus'),used=new Set(),plan=[];
 for(const f of files){const nums=f.name.match(/\d{6}/g)||[];const color=(f.name.replace(/\d{6}/g,'').match(/(?:^|[^\d])(\d{2})(?:[^\d]|$)/)||[])[1];
  const cand=orderDraft.filter(d=>!used.has(d)&&d.sku&&nums.includes(String(d.sku).replace(/\D/g,'').slice(0,6)));
  const x=cand.find(d=>color&&String(d.color).startsWith(color))||cand[0];if(x){used.add(x);plan.push([x,f,true])}else plan.push([null,f,false])}
 for(const p of plan){if(p[0])continue;const x=orderDraft.find(d=>d.include&&!d.photo&&!used.has(d));if(x){used.add(x);p[0]=x}}
 let n=0;for(const [x,f] of plan){if(!x)continue;n++;status.textContent=`處理照片 ${n}/${plan.filter(p=>p[0]).length}…`;await setDraftPhoto(x,f,'manual')}
 const bySku=plan.filter(p=>p[0]&&p[2]).length,left=plan.filter(p=>!p[0]).length;
 status.textContent=`已放入 ${n} 張照片（依貨號配對 ${bySku} 張）`+(left?`，${left} 張沒有對應商品`:'')+'。請檢查照片是否正確。';
});


// 長按框框 →「貼上」：用原生貼上事件讀圖片，不需要剪貼簿權限（iPhone 最穩定的方式）。
$('#orderResults').addEventListener('paste',async e=>{
 const box=e.target.closest('[data-paste-box]');if(!box)return;e.preventDefault();const x=orderDraft[Number(box.dataset.pasteBox)];if(!x)return;
 const items=[...(e.clipboardData?.items||[])];const imgItem=items.find(it=>it.type.startsWith('image/'));
 let src=imgItem?.getAsFile()||null;
 if(!src){const m=(e.clipboardData?.getData('text/plain')||'').match(/https:\/\/\S+/i);if(m)src=m[0]}
 if(!src){x.photoStatus='剪貼簿沒有圖片：請在 Google 長按照片選「拷貝」';renderOrderDraft();return}
 x.pasteFallback=false;await setDraftPhoto(x,src,typeof src==='string'?'url':'clipboard');
});
$('#orderResults').addEventListener('beforeinput',e=>{if(e.target.closest('[data-paste-box]')&&e.inputType!=='insertFromPaste')e.preventDefault()});


// v0.3.8.0 衣櫃卡片精簡：卡片本身點了就開編輯，去背／還原／刪除都移到編輯視窗。
function renderEditorPhotoTools(x){
 const box=$('#editorPhotoTools'),prev=$('#photoPreview');prev.classList.toggle('is-cutout',!!x?.photoCutout);
 if(!x?.photo){box.hidden=true;box.innerHTML='';return}
 box.hidden=false;box.dataset.id=x.id;
 box.innerHTML=`<button type="button" class="small-btn" data-ed="cut">${x.photoCutout?'重新去背':'去背'}</button><button type="button" class="small-btn secondary" data-ed="ai">AI 去背（複雜背景）</button>${x.photoCutout&&x.photoOriginal?'<button type="button" class="small-btn secondary" data-ed="restore">還原原圖</button>':''}<small class="muted" id="editorPhotoStatus"></small>`;
}
$('#editor').addEventListener('click',async e=>{
 const b=e.target.closest('[data-ed]');if(!b)return;const id=$('#editorPhotoTools').dataset.id,x=items.find(v=>v.id===id);if(!x)return;const st=$('#editorPhotoStatus');
 if(b.dataset.ed==='ai'){$('#editor').close();await aiCutoutItem(id);return}
 if(b.dataset.ed==='restore'){await restoreItem(id)}
 if(b.dataset.ed==='cut'){b.disabled=true;st.textContent='去背中…';
  try{const original=x.photoOriginal||x.photo;const cut=await autoCutout(original,x.cutoutTolerance??30,x.cutoutFeather??12);
   await put(STORE,{...x,photo:cut.dataUrl,photoOriginal:original,photoCutout:true,cutoutMethod:'auto'});await load();
   if(!cut.ok)alert('背景比較複雜，去背結果可能不完整。不滿意可以按「還原原圖」或改用「AI 去背」。')}
  catch(err){alert('去背失敗：'+err.message)}}
 const nx=items.find(v=>v.id===id);if(nx){$('#photoPreview').src=nx.photo;renderEditorPhotoTools(nx)}
});
$('#editorDelete').addEventListener('click',async()=>{const id=$('#itemForm').elements.id.value;if(!id||!confirm('確定刪除這件衣物？'))return;await del(STORE,id);$('#editor').close();await load()});
$('#app').addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches?.('[data-open-item]')){e.preventDefault();editor(e.target.dataset.openItem)}});
