"""Run from the root of the source tree. No connection to Windows is required."""

import http.server, threading, functools, os
from playwright.sync_api import sync_playwright


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


server = http.server.ThreadingHTTPServer(
    ("127.0.0.1", 0), functools.partial(Handler, directory="ui")
)
threading.Thread(target=server.serve_forever, daemon=True).start()
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
    page = browser.new_page(
        viewport=dict(width=1420, height=985), locale="ru", timezone_id="Europe/Berlin"
    )
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.set_default_timeout(8000)
    page.add_init_script(
        """window.prefs={};window.sourceRows=[];window.requests=[];
 window.chrome ||= {}; window.chrome.webview={
  addEventListener:(type,fn)=>window.notify=msg=>fn({data:msg}),
  postMessage:({cmd,value:v})=>{
   requests.push([cmd,v]);
   if(cmd==='read') setTimeout(()=>notify({...v,rows:sourceRows.filter(x=>x[3]>v.a&&x[2]<v.b),cfg:prefs,ram:118,backgroundRam:32,dbSize:12354}),1);
   if(cmd==='set'){prefs[v.key]=v.value;notify({message:'Saved',reload:true})}
  }
 }"""
    )
    page.goto(f"http://127.0.0.1:{server.server_port}/index.html")
    page.wait_for_selector("h1")

    def click(a):
        page.locator('[data-action="' + a + '"]').first.click()
        page.wait_for_timeout(55)

    def check():
        assert not errors, errors
        assert "NaN" not in page.inner_text("body")
        assert "undefined" not in page.inner_text("body")

    for i in range(8):
        click("page:" + str(i))
        check()
    print("Empty pages OK")
    page.evaluate(
        """()=>{
 let t=day()/1000;
 sourceRows=[['focus','chrome',t-7200,t+300],['site','example.org',t,t+180],['launch','discord',t+500,t+501],['pc','',t-5000,t+8000],['focus','discord',t+600,t+1800],['idle','',t+1800,t+2100],['bg','steam',t,t+3200],['focus','a&b <test>',t+3800,t+4000]];
 go(0)
 }"""
    )
    page.wait_for_timeout(100)
    assert page.evaluate("sum(focus)") == 1700
    assert page.evaluate("sum(last)") == 7200
    assert page.evaluate("sum(buckets(focus))") == 1700
    assert page.locator("test").count() == 0
    page.locator(".bar").first.click()
    assert page.locator("dialog").is_visible()
    click("dismiss")
    page.locator(".legend>div").first.click()
    page.wait_for_timeout(100)
    assert page.evaluate("page===1&&filter===2")
    click("page:0")
    click("app:chrome")
    page.select_option("#changeCat", "1")
    page.wait_for_timeout(60)
    assert page.evaluate("cat('chrome')") == 1
    click("exclude")
    assert page.evaluate("excluded().includes('chrome')")
    click("back")
    click("page:1")
    page.select_option("#sort", "name")
    assert page.evaluate("order==='name'")
    page.fill("#query", "dis")
    assert page.locator("#apps button").count() == 1
    page.fill("#query", "")
    click("mode:bg")
    click("app:steam")
    check()
    click("page:7")
    for key in ["motion", "background", "startup", "widget"]:
        click("toggle:" + key)
    assert page.evaluate("cfg.motion") == "0"
    click("edit")
    page.fill("#skip", " Discord.exe , new, new")
    page.click("button[type=submit]")
    page.wait_for_timeout(100)
    assert page.evaluate("cfg.exclude") == "discord,new"
    page.select_option("select[data-key=theme]", "light")
    page.wait_for_timeout(100)
    assert page.evaluate("document.body.dataset.theme") == "light"
    click("page:0")
    for i in range(5):
        click("period:" + str(i))
        check()
    click("date")
    click("period:5")
    assert page.evaluate("sum(focus)") == 8900
    click("date")
    click("month")
    page.click("button[type=submit]")
    page.wait_for_timeout(60)
    assert page.evaluate("period") == 6
    click("period:0")
    click("page:3")
    click("day:" + page.evaluate("iso(day())"))
    assert page.evaluate("page") == 0
    click("page:4")
    click("toggle:sites")
    assert page.evaluate("cfg.sites") == "1"
    assert "example.org" in page.inner_text("body")
    click("site:example.org")
    assert "3 мин" in page.inner_text("body")
    page.keyboard.press("Escape")
    assert page.evaluate("!site")
    page.keyboard.press("Alt+8")
    page.wait_for_timeout(120)
    assert page.evaluate("page===7")
    click("shortcut")
    assert page.locator("dialog").is_visible()
    click("dismiss")
    assert "@Normals_people" not in page.inner_text("aside")
    click("feedback")
    assert (
        page.locator("dialog a").get_attribute("href") == "https://t.me/Normals_people"
    )
    for cmd in ["idea", "bug", "contact"]:
        page.locator("dialog button[data-action=" + cmd + "]").click()
        assert page.evaluate("requests.at(-1)") == [cmd, ""]
    click("dismiss")
    print("Actions, feedback and ranges OK")
    for w in [1500, 1280, 1080, 984, 820, 760, 640]:
        page.set_viewport_size(dict(width=w, height=760))
        for i in range(8):
            page.evaluate("p=>go(p)", i)
            page.wait_for_timeout(40)
            check()
            overflow = page.evaluate(
                """()=>['main','section','aside','.card','.row','.cats','.stats','.setting','.nav','.value'].flatMap(s=>Array.from(document.querySelectorAll(s)).filter(e=>e.scrollWidth>e.clientWidth+3).map(e=>[s,e.scrollWidth-e.clientWidth]))"""
            )
            assert not overflow, (w, i, overflow[:5])

    print("Viewport sweep done")
    assert page.evaluate(
        """()=>{
   period=6;
   for(const [month,d,h] of [[2,29,23],[9,25,25]]){
    start=new Date(2026,month,d);end=add(start,1);
    const xs=buckets([{a:start/1000,b:end/1000,n:'chrome'}]);
    if(xs.length!==h||sum(xs)!==3600*h)return false
   }return true
 }"""
    )
    print("DST checks OK")
    assert page.evaluate(
        """()=>{
    year=2025;page=5;
    let a=new Date(2025,0,1)/1000,b=new Date(2026,0,1)/1000;
    receive({rows:[['focus','a',a-100,a+100],['focus','b',b-200,b+200]]});
    return sum(focus)===300
 }"""
    )
    print("Year crossing OK")
    check()
    browser.close()
server.shutdown()
