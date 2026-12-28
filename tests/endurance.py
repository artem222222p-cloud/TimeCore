"""Measure live JS heap in headless Chromium, not Windows process RAM."""

import http.server, threading, functools, os, time, sys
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
    page = browser.new_page(viewport=dict(width=1320, height=900), locale="ru")
    cdp = page.context.new_cdp_session(page)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script(
        """window.records=[];
 window.chrome.webview={
 addEventListener:(type,fn)=>window.notify=msg=>fn({data:msg}),
 postMessage:({cmd,value:v})=>{
  if(cmd==='read') {
   const rows=records.filter(x=>x[3]>v.a&&x[2]<v.b);
   const payload={...v,rows,cfg:{},ram:0,dbSize:12354};
   notify(payload)
  }
 }
 }"""
    )
    page.goto(f"http://127.0.0.1:{server.server_port}/index.html")
    page.wait_for_selector("h1")
    page.evaluate(
        """()=>{
 const now=day()/1000;
 for(let d=0;d<365;d++){
 const base=now-d*86400;
 for(let i=0;i<500;i++){
 const a=base+6*3600+90*i;
 records.push(['focus',['chrome','code','steam','cs2','discord','spotify','msedge','explorer','photoshop','figma','brave'][i%11],a,a+89]);
 }}
 records.reverse();
 records.sort((a,b)=>a[2]-b[2]);
 }"""
    )

    def measure():
        cdp.send("HeapProfiler.collectGarbage")
        js = cdp.send("Runtime.getHeapUsage")
        return (
            round(js["usedSize"] / 1048576, 2),
            cdp.send("Memory.getDOMCounters")["nodes"],
        )

    for i in [0, 1, 2, 3, 5, 6]:
        t = time.monotonic()
        page.evaluate("i=>{period=5;go(i)}", i)
        print(
            "View",
            i,
            "seconds",
            round(time.monotonic() - t, 3),
            "JS heap MiB, nodes",
            measure(),
            flush=True,
        )
    page.evaluate("()=>{period=0;go(0)}")
    start = time.monotonic()
    for i in range(int(sys.argv[1]) if len(sys.argv) > 1 else 30):
        t = time.monotonic()
        page.evaluate("i=>{period=i%2?0:3;go([0,1,2,4,6,0][i%6])}", i)
        assert not errors, errors
        if i % 6 == 0:
            print(
                "elapsed",
                round(t - start, 2),
                "cycle",
                i // 6,
                "JS heap MiB, nodes",
                measure(),
                flush=True,
            )
        page.wait_for_timeout(5000)
    print("END", round(time.monotonic() - start, 2), errors, flush=True)
    browser.close()
server.shutdown()
