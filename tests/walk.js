/* Screenshot walk-through at 390x844 (iPhone size): about 70 screens over three states, mock data only. It serves this
   folder on a local port with /api/* answering 404 (the app's local mode), so nothing reaches the real database or
   leaves the machine. It is a look-at-the-pictures check, not a test: all.js does not run it (it isn't *.test.js).
     node tests/walk.js [out-folder] [rich|empty|fresh]
   Screenshots land in the out folder (default: a fresh earmark-walk folder in the system temp dir). It prints "ok"
   per screen and ends with PROBLEMS: a page error, a browser dialog, a console error, sideways scrolling, or a step
   that could not run. Exit code 1 when there are any.
   Needs Playwright with Chromium, found the same way tests/a11y.test.js finds it (node_modules, PLAYWRIGHT_DIR, siblings).

   History: first written Nov 18, 2026 for 0.18.2/0.18.3 (state/builder-tmp/nov18). That version listed 4 timed-out
   steps on every build; NOTES.md explains why they were the script's mistakes, not the app's. Fixed here Dec 10, 2026:
   - the stats screen opens from the Home week box (0.20.0 made the first box "days this week", with no stats link)
   - Previous is tried on the Day view, where there is earlier listening to show (on the Week view the 12-week range
     already starts before the mock data's first session, so the button is rightly disabled)
   - the calendar chart style is picked on the Day view, the only one it is offered on
   - first-run setup is four screens (name, hours so far, screenshots, done); the walk clicks through them once and then
     checks that setup has closed onto the welcome page, instead of clicking two more times at nothing */
const http=require("http"), fs=require("fs"), path=require("path"), os=require("os");
const root=path.join(__dirname,"..");
const PW=[path.join(root,"node_modules","playwright"),process.env.PLAYWRIGHT_DIR,
  path.join(os.homedir(),"agents","projects","strive","node_modules","playwright"),
  path.join(os.homedir(),"agents","projects","scout","node_modules","playwright")].filter(Boolean).find(p=>fs.existsSync(p));
if(!PW){ console.log("SKIP  walk: Playwright not found (set PLAYWRIGHT_DIR to a playwright package folder)"); process.exit(0); }
const { chromium }=require(PW);
const OUT=process.argv[2]||fs.mkdtempSync(path.join(os.tmpdir(),"earmark-walk-")); fs.mkdirSync(OUT,{recursive:true});
const only=process.argv[3]||"";
const types={".html":"text/html",".js":"text/javascript",".png":"image/png",".ico":"image/x-icon",".webmanifest":"application/manifest+json"};
const srv=http.createServer((q,r)=>{
  let u=q.url.split("?")[0]; if(u==="/") u="/index.html";
  const f=path.join(root,u);
  if(u.startsWith("/api/")){ r.writeHead(404); return r.end(); }
  if(!f.startsWith(root)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){ r.writeHead(404); return r.end(); }
  r.writeHead(200,{"content-type":types[path.extname(f)]||"application/octet-stream","cache-control":"no-store"}); r.end(fs.readFileSync(f));
});

const pad=n=>String(n).padStart(2,"0"), dk=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const now=new Date(2026,10,18,12,0,0), y=2026;   // the clock the page sees: Nov 18, 2026, noon
function rich(){
  const sess=[]; for(let i=0;i<60;i++){ const d=new Date(now); d.setDate(d.getDate()-i); d.setHours(i%5===0?23:19,0,0,0); if(i%9!==8) sess.push({id:"s"+i,at:d.toISOString(),d:dk(d),m:20+(i*7)%90,book:i%2?"l1":"b0",...(i===0?{note:"Lunch walk"}:{})}); }
  const T=["Dune","Project Hail Mary","The Hobbit","Educated","Atomic Habits","Circe","The Martian","Piranesi","Babel","The Unbearable Lightness of Being and Other Very Long Titles: A Novel in Many Parts","Pachinko","Beloved"], A=["Frank Herbert","Andy Weir","J.R.R. Tolkien","Tara Westover","James Clear","Madeline Miller","Andy Weir","Susanna Clarke","R.F. Kuang","Milan Kundera with a Very Long Translator Credit Attached","Min Jin Lee","Toni Morrison"];
  const books=T.map((t,i)=>({id:"b"+i,t,author:A[i],h:8+i,finished:i<10?`${y}-${pad(1+i)}-15`:i===10?`${y}-11-05`:null,ph:true,series:i===0?"Dune Chronicles":null,num:i===0?1:null,genre:["scifi","scifi","fantasy","biography","selfhelp","fantasy","scifi","fantasy","fantasy","fiction","fiction","fiction"][i],added:new Date(Date.UTC(y,Math.min(i,10),15)).toISOString()}));
  books.push({id:"l1",t:"The Way of Kings",author:"Brandon Sanderson",h:45,ph:true,status:"listening",added:now.toISOString()},{id:"w1",t:"Middlemarch",author:"George Eliot",h:35,ph:true,status:"want",added:now.toISOString()});
  const created=new Date(now); created.setDate(created.getDate()-70);
  return {v:1,onboarded:true,welcomeSeen:true,user:{name:"Tester"},books,sessions:sess,past:[{id:"p1",h:120,src:"Audible"}],notes:[{t:"Lunch walk",h:.33}],keys:{day:dk(now),week:"",month:"",year:""},createdAt:created.toISOString(),firstUseAt:created.toISOString(),migratedSessions:true,totalBase:0,medalsV:2,medals:{},settings:{}};
}
function empty(){ const created=new Date(now); created.setDate(created.getDate()-3); return {v:1,onboarded:true,welcomeSeen:true,user:{name:"Tester"},books:[],sessions:[],past:[],notes:[],keys:{day:dk(now),week:"",month:"",year:""},createdAt:created.toISOString(),firstUseAt:created.toISOString(),migratedSessions:true,totalBase:0,medalsV:2,medals:{},settings:{}}; }
const problems=[];
async function open(browser,URL,state,name){
  const ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,serviceWorkers:"block",timezoneId:"America/Denver",locale:"en-US",hasTouch:true,isMobile:true});
  await ctx.route(u=>!/^http:\/\/127\.0\.0\.1/.test(u.href),r=>r.abort());
  const page=await ctx.newPage();
  page.on("pageerror",e=>problems.push(`[${name}] pageerror: ${e}`)); page.on("dialog",d=>{ problems.push(`[${name}] browser dialog: ${d.type()} ${d.message()}`); d.dismiss().catch(()=>{}); }); page.on("console",m=>{ if(m.type()==="error"&&!/ERR_FAILED|Failed to load resource/.test(m.text())) problems.push(`[${name}] console: ${m.text()}`); });
  await page.clock.install({time:now});
  if(state) await page.addInitScript(s=>{ if(!localStorage.getItem("earmark.state.v1")) localStorage.setItem("earmark.state.v1",s); },JSON.stringify(state));
  await page.goto(URL); await page.clock.runFor(3000);
  let n=0;
  const snap=async(label,full)=>{ await page.clock.runFor(700); await page.waitForTimeout(550);
    const wide=await page.evaluate(()=>{ const w=innerWidth; const bad=[...document.querySelectorAll(".screen.active *, .sheet.open *")].filter(e=>{ const r=e.getBoundingClientRect(); return r.width>0&&(r.right>w+1||r.left<-1)&&getComputedStyle(e).position!=="fixed"; }).slice(0,3).map(e=>e.tagName+"."+e.className+"#"+e.id+" "+Math.round(e.getBoundingClientRect().left)+".."+Math.round(e.getBoundingClientRect().right)); return {w,sw:document.documentElement.scrollWidth,bad}; });
    if(wide.sw>wide.w) problems.push(`[${name}] ${label}: page scrolls sideways (${wide.sw} > ${wide.w}) ${wide.bad.join("; ")}`); else if(wide.bad.length) console.log(`  note ${name}/${label}: past the edge: ${wide.bad.join("; ")}`);
    ++n; if(!full){ await page.screenshot({path:`${OUT}/${name}-${pad(n)}-${label}.png`}); }
    else { const H=await page.evaluate(()=>document.documentElement.scrollHeight); let k=0; for(let yy=0; yy<H-120 && k<6; yy+=700){ await page.evaluate(v=>scrollTo(0,v),yy); await page.clock.runFor(300); await page.screenshot({path:`${OUT}/${name}-${pad(n)}-${label}-${String.fromCharCode(97+k++)}.png`}); } await page.evaluate(()=>scrollTo(0,0)); }
    console.log("ok",name,label); };
  const step=async(label,f,full)=>{ try{ await f(); await snap(label,full); }catch(e){ problems.push(`[${name}] ${label}: ${String(e).split("\n")[0]}`); } };
  return {ctx,page,snap,step};
}
srv.listen(0,"127.0.0.1",async()=>{
  const URL=`http://127.0.0.1:${srv.address().port}/`;
  const browser=await chromium.launch();
  if(!only||only==="rich"){
    const {ctx,page,snap,step}=await open(browser,URL,rich(),"rich"); page.setDefaultTimeout(4000);
    const homeTab=()=>page.click('.nav button[data-go="s-home"]');
    await snap("home",true);
    // Stats opens from the week box (the first box has been "days this week" since 0.20.0); the Day view is a tab inside
    for(const t of ["day","week","month","year"]) await step("stats-"+t,async()=>{ if(t==="day"){ await page.click('.boxes [data-stats="week"]'); await page.waitForSelector("#s-stats.active"); } await page.click(`#stTabs [data-tab="${t}"]`); },true);
    // Previous on the Day view: the two weeks before. (On Week, Month and Year the range already reaches the first listening day, so Previous is disabled.)
    await step("stats-prev",async()=>{ await page.click('#stTabs [data-tab="day"]'); await page.click("#stPrev"); },false);
    await step("stats-prev-disabled-elsewhere",async()=>{ await page.click("#stNext"); await page.click('#stTabs [data-tab="week"]'); if(!await page.locator("#stPrev").isDisabled()) throw new Error("Previous should be disabled on the Week view with no listening before it"); },false);
    await step("stats-style-menu",async()=>{ await page.click("#stStyleBtn"); },false);
    // the calendar style is offered on the Day view only (the menu shows it greyed out with "Day view only" elsewhere)
    await step("stats-heat-disabled-on-week",async()=>{ if(!await page.locator('#stStyleMenu [data-style="heat"]').isDisabled()) throw new Error("the calendar style should be disabled off the Day view"); await page.mouse.click(195,840); },false);
    await step("stats-heat",async()=>{ await page.click('#stTabs [data-tab="day"]'); await page.click("#stStyleBtn"); await page.click('#stStyleMenu [data-style="heat"]'); },false);
    await step("stats-bars-again",async()=>{ await page.click("#stStyleBtn"); await page.click('#stStyleMenu [data-style="bars"]'); },false);
    await step("badges",async()=>{ await homeTab(); await page.click('#seeAllMedals'); await page.waitForSelector("#s-badges.active"); },false);
    await step("medal-detail",async()=>{ await page.locator("#walls .medal").first().click(); },false);
    await step("medal-closed",async()=>{ await page.click("#eClose"); },false);
    await step("shelf-grid-all",async()=>{ await page.click('.nav button[data-go="s-shelf"]'); await page.waitForSelector("#s-shelf.active"); await page.click('#shelfFilter [data-f="all"]'); },true);
    await step("shelf-list",async()=>{ await page.click('#viewSeg [data-view="list"]'); },true);
    await step("shelf-search-none",async()=>{ await page.fill("#shelfQ","zzzz"); },false);
    await step("shelf-listening",async()=>{ await page.fill("#shelfQ",""); await page.click('#shelfTabs [data-tab="listening"]'); },false);
    await step("shelf-want",async()=>{ await page.click('#shelfTabs [data-tab="want"]'); },false);
    await step("book-edit",async()=>{ await page.click('#shelfTabs [data-tab="done"]'); await page.click('#shelfAll [data-book="b9"]'); },false);
    await step("book-edit-scrolled",async()=>{ await page.evaluate(()=>{ const s=document.querySelector("#bookSheet .inner"); s.scrollTop=s.scrollHeight; const b=document.querySelector("#bookSheet"); b.scrollTop=b.scrollHeight; }); },false);
    await step("book-edit-closed",async()=>{ await page.keyboard.press("Escape"); await page.clock.runFor(500); if(await page.locator(".sheet.open").count()) await page.mouse.click(195,20); },false);
    await step("add-sheet",async()=>{ await homeTab(); await page.click("#n-plus"); },false);
    await step("log-form",async()=>{ await page.click('#menu [data-form="f-live"]'); },false);
    await step("log-filled",async()=>{ const ins=page.locator("#f-live .field input[type=number]"); await ins.nth(0).fill("1"); await ins.nth(1).fill("30"); },false);
    await step("log-saved",async()=>{ await page.locator("#f-live .cta").first().click(); await page.clock.runFor(1500); },false);
    await step("home-after-log",async()=>{ if(await page.locator(".earned.show, .earned.open").count()) await page.click("#eClose").catch(()=>{}); await page.clock.runFor(800); },true);
    await step("finished-form",async()=>{ if(await page.locator(".earned.show, .earned.open").count()) await page.click("#eClose").catch(()=>{}); await page.click("#n-plus"); await page.click('#menu [data-form="f-book"]'); },false);
    await step("finished-typed",async()=>{ await page.locator("#sheetSearch input").first().fill("Hamnet"); await page.clock.runFor(2500); },false);
    await step("sheet-closed",async()=>{ await page.mouse.click(195,20); await page.clock.runFor(500); },false);
    await step("settings",async()=>{ await homeTab(); await page.click('#s-home [data-go="s-settings"]'); await page.waitForSelector("#s-settings.active"); },true);
    for(const s of ["s-help","s-privacy","s-welcome","s-import"]) await step(s,async()=>{ await homeTab(); await page.click('#s-home [data-go="s-settings"]'); await page.click(`#s-settings [data-go="${s}"]`); await page.waitForSelector(`#${s}.active`); },true);
    await step("add-book",async()=>{ await page.click('.nav button[data-go="s-shelf"]'); await page.click("#shelfAddBooks"); },false);
    await ctx.close();
  }
  if(!only||only==="empty"){
    const {ctx,page,snap,step}=await open(browser,URL,empty(),"empty"); page.setDefaultTimeout(4000);
    await snap("home",true);
    await step("stats-week",async()=>{ await page.click('.boxes [data-stats="week"]'); await page.waitForSelector("#s-stats.active"); },true);
    await step("shelf",async()=>{ await page.click('.nav button[data-go="s-shelf"]'); await page.waitForSelector("#s-shelf.active"); },false);
    await step("shelf-listening",async()=>{ await page.click('#shelfTabs [data-tab="listening"]'); },false);
    await step("shelf-want",async()=>{ await page.click('#shelfTabs [data-tab="want"]'); },false);
    await step("badges",async()=>{ await page.click('.nav button[data-go="s-home"]'); await page.click('#seeAllMedals'); },false);
    await ctx.close();
  }
  if(!only||only==="fresh"){
    const {ctx,page,snap,step}=await open(browser,URL,null,"fresh"); page.setDefaultTimeout(4000);
    await snap("first-open",false);
    // four screens: your name, hours so far, screenshots, you're set
    for(let i=0;i<4;i++) await step("ob-"+i,async()=>{ const inp=page.locator(".ob-step.on input:visible").first(); if(await inp.count()&&!(await inp.inputValue())&&(await inp.getAttribute("type"))!=="date") await inp.fill(i===0?"Tester":"3").catch(()=>{}); await page.locator(".ob-step.on .cta:visible").last().click(); },false);
    await step("ob-done",async()=>{ await page.clock.runFor(800); if(await page.locator(".ob.open").count()) throw new Error("setup is still open after its four screens"); await page.waitForSelector("#s-welcome.active"); },true);   // setup ends on the welcome page, once
    await ctx.close();
  }
  await browser.close(); srv.close();
  console.log(`\nScreenshots: ${OUT}`);
  console.log("PROBLEMS:",problems.length); problems.forEach(p=>console.log(" -",p));
  process.exit(problems.length?1:0);
});
